// Отрисовка пуль, лучей и частиц через SVG-спрайты.
// Сами спрайты растрируются тем же способом, что и танки: SVG -> tint по
// currentColor -> offscreen canvas -> drawImage. Динамика (позиция, поворот,
// размер, прозрачность) остаётся в JS.
import { G } from '../state.js';
import { clamp } from '../utils.js';
import { isInCameraView } from '../core/camera.js';
import { GUNS } from '../config.js';
import { loadImage, getTintedSprite, preloadTintedSprite } from './assets.js';
import { spawnGlow } from '../systems/combat/particles.js';

const EFFECT_RASTER_SCALE = 2;

const EFFECT_FILES = [
    ['bullet_smokey', 'bullet_smokey.svg'],
    ['bullet_twins', 'bullet_twins.svg'],
    ['bullet_ricochet', 'bullet_ricochet.svg'],
    ['bullet_thunder', 'bullet_thunder.svg'],
    ['bullet_firebird', 'bullet_firebird.svg'],
    ['bullet_freeze', 'bullet_freeze.svg'],
    ['bullet_hammer', 'bullet_hammer.svg'],
    ['particle_smoke', 'particle_smoke.svg'],
    ['particle_glow', 'particle_glow.svg'],
    ['particle_spark', 'particle_spark.svg'],
    ['particle_dot', 'particle_dot.svg'],
    ['particle_plus', 'particle_plus.svg'],
    ['effect_beam', 'effect_beam.svg'],
    ['particle_rail_charge', 'particle_rail_charge.svg']
];

const FALLBACK_GUN_COLORS = {
    firebird: '#ff7a1a',
    freeze: '#7fd4ff'
};

const BULLET_VISUALS = {
    smokey: { key: 'bullet_smokey', w: 18, h: 9, refR: 4 },
    twins: { key: 'bullet_twins', w: 22, h: 22, refR: 10 },
    ricochet: { key: 'bullet_ricochet', w: 22, h: 14, refR: 9 },
    thunder: { key: 'bullet_thunder', w: 24, h: 12, refR: 8 },
    firebird: { key: 'bullet_firebird', w: 26, h: 18, refR: 6, blend: 'lighter' },
    freeze: { key: 'bullet_freeze', w: 26, h: 18, refR: 6, blend: 'screen' },
    hammer: { key: 'bullet_hammer', w: 7, h: 7, refR: 2 }
};

// Дополнительные цвета эффектов из боевой логики (взрывы, горение, лёд, лечение).
const EXTRA_PARTICLE_COLORS = [
    '#ff9a3c', '#ffe08a', '#c99a52', '#ffb03a',
    '#ff5500', '#ffcc00', '#aaddff', '#7cf59b',
    '#ffffff', '#09ff00', '#0fff1b', '#ff1111'
];

const PARTICLE_VISUALS = {
    solidCircle: { key: 'particle_smoke', scale: 2.0 },
    fadeCircle: { key: 'particle_glow', scale: 2.1 },
    glow: { key: 'particle_glow', scale: 2.1 },
    flame: { key: 'particle_glow', scale: 4.0, blend: 'lighter' },
    spark: { key: 'particle_spark', widthFactor: 4.0, heightFactor: 1.5, rotate: true },
    plus: { key: 'particle_plus', scale: 2.0 },
    dot: { key: 'particle_dot', scale: 2.2 }
};

// Ледяные частицы статуса заморозки (fadeCircle цвета #aaddff) рисуем мягким
// свечением, как и раньше — радиальным градиентом в режиме lighter.
const FREEZE_CLOUD_VISUAL = { key: 'particle_glow', scale: 4.0, blend: 'lighter' };

function getGunColor(gunId) {
    return (GUNS[gunId] && GUNS[gunId].color) || FALLBACK_GUN_COLORS[gunId] || '#ffffff';
}

export async function loadEffectAssets() {
    await Promise.all(EFFECT_FILES.map(([key, file]) => loadImage(key, `assets/effects/${file}`)));

    const jobs = [];

    // Цвета пуль для каждого орудия.
    for (const [gunId, visual] of Object.entries(BULLET_VISUALS)) {
        jobs.push(preloadTintedSprite(visual.key, getGunColor(gunId), EFFECT_RASTER_SCALE));
    }

    // Цвета частиц: все цвета орудий + служебные цвета лечения/урона/белый.
    const colors = new Set(EXTRA_PARTICLE_COLORS);
    for (const gun of Object.values(GUNS)) {
        if (gun && gun.color) colors.add(gun.color);
    }
    for (const gunId of Object.keys(FALLBACK_GUN_COLORS)) {
        colors.add(FALLBACK_GUN_COLORS[gunId]);
    }

    const particleKeys = ['particle_smoke', 'particle_glow', 'particle_spark', 'particle_dot', 'particle_plus'];
    for (const color of colors) {
        for (const key of particleKeys) {
            jobs.push(preloadTintedSprite(key, color, EFFECT_RASTER_SCALE));
        }
    }

    // Лучи: рельса + два цвета Изиды (лечение/урон).
    const beamColors = new Set([
        (GUNS.railgun && GUNS.railgun.color) || '#88fd9b',
        '#0fff1b',
        '#ff1111',
        '#ffffff'
    ]);
    for (const color of beamColors) {
        jobs.push(preloadTintedSprite('effect_beam', color, EFFECT_RASTER_SCALE));
    }

    await Promise.all(jobs);
}

function drawBulletSprite(c, b, color, visual) {
    const sprite = getTintedSprite(visual.key, color, EFFECT_RASTER_SCALE);
    const scale = (b.r || visual.refR) / visual.refR;
    const w = visual.w * scale;
    const h = visual.h * scale;

    c.save();
    c.imageSmoothingEnabled = true;
    if (visual.blend) c.globalCompositeOperation = visual.blend;
    c.translate(b.x, b.y);
    if (b.vx || b.vy) c.rotate(Math.atan2(b.vy || 0, b.vx || 0));
    if (sprite) {
        c.drawImage(sprite, -w * 0.5, -h * 0.5, w, h);
    } else {
        c.fillStyle = color;
        c.beginPath();
        c.arc(0, 0, b.r || 4, 0, Math.PI * 2);
        c.fill();
    }
    c.restore();
}

export function drawBullets(c) {
    for (const b of G.bullets) {
        if (!b || !isInCameraView(b.x, b.y, 100)) continue;

        const gunId = b.gunId || (b.isFlame ? 'firebird' : (b.isFreeze ? 'freeze' : null));
        const visual = (gunId && BULLET_VISUALS[gunId]) || BULLET_VISUALS.smokey;
        const color = b.color || getGunColor(gunId) || '#ffffff';

        if (b.isFlame || b.isFreeze) {
            if (b.isFlame) {
                const r = 10 * ((clamp(0.5 - b.life, 0, 35)) * 10);
                spawnGlow(b.x, b.y, color, r, r, 0.055, { blend: 'lighter', alphaScale: 0.32 });
            } else {
                const r0 = 5 * ((clamp(0.5 - b.life, 0, 35)) * 4);
                const r1 = 5 * ((clamp(1.2 - b.life, 0, 35)) * 2);
                spawnGlow(b.x, b.y, color, r0, r1, 0.055, { blend: 'screen', alphaScale: 0.38 });
            }
        }

        drawBulletSprite(c, b, color, visual);
    }
}

const BEAM_THICKNESS_RAILGUN = 12;
const BEAM_THICKNESS_ISIDA = 12;
const BEAM_THICKNESS_ISIDA_ACTIVE = 14;

function drawFallbackBeam(c, beam, color) {
    c.strokeStyle = color;
    c.beginPath();
    c.moveTo(beam.x1, beam.y1);
    c.lineTo(beam.x2, beam.y2);
    if (beam.isIsida) {
        c.lineWidth = beam.kind === 'idle' ? 4.5 : 5.0;
        c.stroke();
        c.lineWidth = beam.kind === 'idle' ? 3.0 : 4.5;
        c.stroke();
    } else {
        c.lineWidth = 4;
        c.stroke();
    }
}

function drawBeam(c, beam) {
    if (!beam) return;
    const dx = (beam.x2 || 0) - (beam.x1 || 0);
    const dy = (beam.y2 || 0) - (beam.y1 || 0);
    const len = Math.hypot(dx, dy);
    if (len < 0.01) return;

    const color = beam.color || '#ffffff';
    const sprite = getTintedSprite('effect_beam', color, EFFECT_RASTER_SCALE);

    c.save();
    c.imageSmoothingEnabled = true;
    if (beam.isIsida) {
        c.globalAlpha = clamp((beam.life / (beam.maxLife || 0.04)) * 3.5, 0, 1);
        if (sprite) {
            const thickness = beam.kind === 'idle' ? BEAM_THICKNESS_ISIDA : BEAM_THICKNESS_ISIDA_ACTIVE;
            c.translate(beam.x1, beam.y1);
            c.rotate(Math.atan2(dy, dx));
            c.drawImage(sprite, 0, -thickness * 0.5, len, thickness);
        } else {
            drawFallbackBeam(c, beam, color);
        }
    } else {
        const ratio = beam.maxLife
            ? clamp(beam.life / beam.maxLife, 0, 1)
            : clamp(beam.life * 6, 0, 1);
        c.globalAlpha = ratio;
        if (sprite) {
            c.translate(beam.x1, beam.y1);
            c.rotate(Math.atan2(dy, dx));
            c.drawImage(sprite, 0, -BEAM_THICKNESS_RAILGUN * 0.5, len, BEAM_THICKNESS_RAILGUN);
        } else {
            drawFallbackBeam(c, beam, color);
        }
    }
    c.restore();
}

export function drawBeams(c) {
    for (const beam of G.beams) drawBeam(c, beam);
}

export function drawParticles(c) {
    const particles = G.particles || [];
    const len = Math.min(particles.length, 1500);
    for (let i = 0; i < len; i++) {
        const p = particles[i];
        if (!p || !isInCameraView(p.x, p.y, 100)) continue;

        const isFreezeCloud = p.kind === 'fadeCircle' && p.color === '#aaddff';
        const visual = isFreezeCloud
            ? FREEZE_CLOUD_VISUAL
            : (PARTICLE_VISUALS[p.kind] || PARTICLE_VISUALS.dot);
        const color = (typeof p.color === 'string' && p.color) ? p.color : '#ffffff';
        const maxLife = p.maxLife || p.life || 1;
        const alpha = clamp(p.life / maxLife, 0, 1) * (p.alphaScale ?? 1);
        if (alpha <= 0) continue;

        const size = Math.max(0, p.size || 0);
        if (size <= 0) continue;
        const w = visual.widthFactor ? size * visual.widthFactor : size * visual.scale;
        const h = visual.heightFactor ? size * visual.heightFactor : size * visual.scale;

        const sprite = getTintedSprite(visual.key, color, EFFECT_RASTER_SCALE);

        c.save();
        c.imageSmoothingEnabled = true;
        c.globalAlpha = alpha;
        const blend = p.blend || visual.blend;
        if (blend) c.globalCompositeOperation = blend;
        c.translate(p.x, p.y);
        if (visual.rotate) {
            const speed = Math.hypot(p.vx || 0, p.vy || 0);
            if (speed > 0.001) c.rotate(Math.atan2(p.vy || 0, p.vx || 0));
        }

        if (sprite) {
            c.drawImage(sprite, -w * 0.5, -h * 0.5, w, h);
        } else {
            c.fillStyle = color;
            c.beginPath();
            c.arc(0, 0, size, 0, Math.PI * 2);
            c.fill();
        }
        c.restore();
    }
}
