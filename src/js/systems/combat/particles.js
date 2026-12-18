// Частицы: вспышки, искры, взрывы, плюсы лечения.
import { G } from '../../state.js';
import { clamp, TAU } from '../../utils.js';

export function spawnSolidCircle(x, y, color, startR = 4, endR = 18, life = 0.16) {
    G.particles.push({
        kind: 'solidCircle',
        x,
        y,
        vx: 0,
        vy: 0,
        startR,
        endR,
        size: startR,
        life,
        maxLife: life,
        color,
        alphaScale: 0.72
    });
}

export function spawnFadeCircle(x, y, color, radius = 6, life = 0.16) {
    G.particles.push({
        kind: 'fadeCircle',
        x,
        y,
        vx: 0,
        vy: 0,
        size: radius,
        life,
        maxLife: life,
        color
    });
}

export function spawnGlow(x, y, color, startR = 5, endR = 18, life = 0.12, opts = {}) {
    G.particles.push({
        kind: 'glow',
        x,
        y,
        vx: 0,
        vy: 0,
        startR,
        endR,
        size: startR,
        life,
        maxLife: life,
        color,
        alphaScale: opts.alphaScale ?? 0.65,
        blend: opts.blend || 'lighter'
    });
}

export function spawnPenetrationSparks(x, y, color, dirX, dirY, count = 10) {
    const baseAngle = Math.atan2(dirY, dirX);
    for (let i = 0; i < count; i++) {
        const spreadAngle = baseAngle + (Math.random() - 0.5) * 0.65;
        const speed = 160 + Math.random() * 240;
        const life = 0.16 + Math.random() * 0.14;
        G.particles.push({
            kind: 'spark',
            x: x + dirX * (2 + Math.random() * 6),
            y: y + dirY * (2 + Math.random() * 6),
            vx: Math.cos(spreadAngle) * speed,
            vy: Math.sin(spreadAngle) * speed,
            life,
            maxLife: life,
            color,
            size: 2 + Math.random() * 2
        });
    }
}

export function spawnHealPlus(t) {
    if (!t) return;
    const life = .7;
    G.particles.push({
        kind: 'plus',
        x: t.x + (Math.random() - 0.5) * (t.r || 20) * 1.1,
        y: t.y + (Math.random() - 0.5) * (t.r || 20) * 0.7,
        vx: (Math.random() - 0.5) * 14,
        vy: -32 - Math.random() * 14,
        life,
        maxLife: life,
        color: '#09ff00',
        size: 1.5 + Math.random() * 7.0
    });
}

export function spawnTurretHitParticles(b, target, hitX, hitY, opts = {}) {
    const gunId = (b.owner && b.owner.gunId) ? b.owner.gunId : null;
    const color = b.color || '#ffffff';
    const scale = opts.isProp ? 0.85 : 1;

    if (b.isFlame || b.isFreeze) {
        for (let k = 0; k < 4; k++) {
            const a = Math.random() * TAU;
            const sp = Math.random() * 80 * scale;
            G.particles.push({
                kind: 'dot',
                x: hitX,
                y: hitY,
                vx: Math.cos(a) * sp,
                vy: Math.sin(a) * sp,
                life: 0.18 + Math.random() * 0.15,
                maxLife: 0.35,
                color,
                size: 2 + Math.random() * 2.5,
                alphaScale: 0.35
            });
        }
        return;
    }

    switch (gunId) {
        case 'smokey':
            spawnSolidCircle(hitX, hitY, color, 15 * scale, 25 * scale, 0.3);
            break;
        case 'twins':
            spawnFadeCircle(hitX, hitY, color, Math.max(4.5, (b.r || 5.5) * 1.1) * scale, 0.15);
            break;
        case 'ricochet':
            //explode(hitX, hitY, color, Math.max(4, Math.round(7 * scale)), 110 * scale, false);
            spawnFadeCircle(hitX, hitY, color, 10 * scale, 0.25);
            spawnSolidCircle(hitX, hitY, color, 20 * scale, 5 * scale, 0.4);
            break;
        case 'thunder':
            spawnSolidCircle(hitX, hitY, color, 50 * scale, 60 * scale, 0.3);
            explode(hitX, hitY, color, Math.max(5, Math.round(7 * scale)), 110 * scale, true);
            break;
        case 'hammer':
            //explode(hitX, hitY, color, 3, 60 * scale, false);
            break;
        case 'railgun': {
            const spd = Math.hypot(b.vx || 0, b.vy || 0) || 1;
            spawnPenetrationSparks(hitX, hitY, color, (b.vx || 0) / spd, (b.vy || 0) / spd, Math.max(6, Math.round(10 * scale)));
            break;
        }
        default:
            explode(hitX, hitY, color, Math.max(5, Math.round(8 * scale)), 120 * scale, false);
            break;
    }
}

export function spawnMuzzleFlash(t, mx, my, g) {
    // У потоковых (огонь/фриз) и так летят частицы — вспышку не спавним
    if (g.isFlame || g.isFreeze) return;

    const color = g.color || '#ffffff';
    const baseSize = 8 + (g.shellR || 4) * 1.8;

    // Основная вспышка — мягкое свечение в точке вылета
    G.particles.push({
        kind: 'glow',
        x: mx,
        y: my,
        vx: Math.cos(t.turretAngle) * 40,
        vy: Math.sin(t.turretAngle) * 40,
        life: 0.07,
        maxLife: 0.07,
        color,
        size: baseSize,
        alphaScale: 0.9,
        blend: 'lighter'
    });

    // Пара коротких искр вперёд
    for (let i = 0; i < 3; i++) {
        const a = t.turretAngle + (Math.random() - 0.5) * 0.8;
        const sp = 180 + Math.random() * 140;
        G.particles.push({
            kind: 'spark',
            x: mx,
            y: my,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            life: 0.10 + Math.random() * 0.06,
            maxLife: 0.16,
            color,
            size: 2.5 + Math.random() * 1.5,
            alphaScale: 0.9,
            blend: 'lighter'
        });
    }
}

export function explode(x, y, color, n, power, thunder) {
    const smokeColor = thunder ? color : '#000000';
    const size = thunder ? 20 + Math.random() * 4 : 3000;
    for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU;
        const sp = Math.random() * power;
        G.particles.push({
            kind: 'spark',
            x,
            y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            life: 0.25 + Math.random() * 0.5,
            maxLife: 0.75,
            color,
            size: 2 + Math.random() * 4
        });
    }
}

export function updateParticles(dt) {
    for (let i = G.particles.length - 1; i >= 0; i--) {
        const p = G.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt;

        if ((p.kind === 'solidCircle' || p.kind === 'glow') && p.maxLife > 0) {
            const progress = 1 - clamp(p.life / p.maxLife, 0, 1);
            const r0 = p.startR ?? 4;
            const r1 = p.endR ?? 18;
            p.size = r0 + (r1 - r0) * progress;
        } else if (p.kind === 'plus' && p.maxLife > 0) {
            p.vx *= (1 - 1 * dt);
            p.vy *= (1 - 0.5 * dt);
        } else {
            p.vx *= (1 - 3 * dt);
            p.vy *= (1 - 3 * dt);
        }

        if (p.life <= 0) G.particles.splice(i, 1);
    }
}
