import { G } from '../state.js';
import { clamp, TAU } from '../utils.js';
import { ctx, W, H } from '../core/viewport.js';
import { isInCameraView, cameraCenter } from '../core/camera.js';
import { drawMapProp } from './renderProp.js';
import { drawTank } from '../tank.js';
import { getTintedImage } from './assets.js';
import { drawAimIndicator } from './aim.js';
import { spawnSolidCircle } from '../combat.js';

// Кэш фона карты (земля + сетка + обрезка по границе).
let mapBgCanvas = null;

// Сбросить кэш фона (вызывается при старте новой игры).
export function resetMapBackground() {
    mapBgCanvas = null;
}

function drawBeam(c, beam) {
    const ratio = beam.maxLife ? clamp(beam.life / beam.maxLife, 0, 1) : clamp(beam.life * 6, 0, 1);
    c.save();
    if (beam.isIsida) {
        c.globalAlpha = beam.life / (beam.maxLife || 0.04);
        c.strokeStyle = beam.color;
        c.lineWidth = beam.kind === 'idle' ? 4.5 : 5.0;
        c.beginPath();
        c.moveTo(beam.x1, beam.y1);
        c.lineTo(beam.x2, beam.y2);
        c.stroke();

        c.globalAlpha = beam.life / (beam.maxLife || 0.04);
        c.lineWidth = beam.kind === 'idle' ? 3.0 : 4.5;
        c.beginPath();
        c.moveTo(beam.x1, beam.y1);
        c.lineTo(beam.x2, beam.y2);
        c.stroke();
    } else {
        c.strokeStyle = beam.color;
        c.lineWidth = 4;
        c.globalAlpha = ratio;
        c.beginPath();
        c.moveTo(beam.x1, beam.y1);
        c.lineTo(beam.x2, beam.y2);
        c.stroke();
    }
    c.restore();
}

export function render() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#070b09';
    ctx.fillRect(0, 0, W, H);
    if (G.state === 'menu' || !G.map) return;
    const a = G.player;
    const t = a.gun;
    const z = G.cam.zoom || 1;
    const camAngle = G.cam.angle || 0;
    const shakeX = G.shake > 0.05 ? (Math.random() - 0.5) * G.shake : 0;
    const shakeY = G.shake > 0.05 ? (Math.random() - 0.5) * G.shake : 0;

    const camCenter = cameraCenter();
    ctx.save();
    // Поворот вокруг центра экрана: в режиме «камера по башне» мир
    // доворачивается так, что башня смотрит вверх.
    ctx.translate(W * 0.5, H * 0.5);
    ctx.scale(z, z);
    if (camAngle) ctx.rotate(camAngle);
    ctx.translate(-camCenter.x + shakeX, -camCenter.y + shakeY);

    // --- КЭШ ФОНА КАРТЫ ---
    if (!mapBgCanvas) {
        mapBgCanvas = document.createElement('canvas');
        mapBgCanvas.width = G.map.w;
        mapBgCanvas.height = G.map.h;
        const bctx = mapBgCanvas.getContext('2d');

        // 1. Заливаем землю
        bctx.fillStyle = G.map.ground;
        bctx.fillRect(0, 0, G.map.w, G.map.h);

        // 2. Рисуем сетку
        bctx.strokeStyle = 'rgba(255,255,255,.035)';
        bctx.lineWidth = 1;
        bctx.beginPath();
        for (let x = 0; x <= G.map.w; x += 100) {
            bctx.moveTo(x, 0); bctx.lineTo(x, G.map.h);
        }
        for (let y = 0; y <= G.map.h; y += 100) {
            bctx.moveTo(0, y); bctx.lineTo(G.map.w, y);
        }
        bctx.stroke();

        // 3. Обрезаем карту по полигону (один раз)
        if (G.map.boundary && G.map.boundary.length >= 3) {
            bctx.globalCompositeOperation = 'destination-in';
            bctx.beginPath();
            bctx.moveTo(G.map.boundary[0].x, G.map.boundary[0].y);
            for (let i = 1; i < G.map.boundary.length; i++) {
                bctx.lineTo(G.map.boundary[i].x, G.map.boundary[i].y);
            }
            bctx.closePath();
            bctx.fill();
            bctx.globalCompositeOperation = 'source-over';
        }
    }

    // Выводим готовый кэш карты
    ctx.drawImage(mapBgCanvas, 0, 0);

    // Пропы (слой 0 и -1)
    for (const p of G.map.props) {
        if ((p.layer === 0 || p.layer === -1) && isInCameraView(p.x, p.y, 200)) {
            drawMapProp(ctx, p);
        }
    }

    // Пропы (слой 1 — стены и т.д.)
    for (const p of G.map.props) {
        if (p.layer === 1 && isInCameraView(p.x, p.y, 200)) {
            drawMapProp(ctx, p);
        }
    }

    // Танки
    for (const a of G.allies) {
        if (a.alive && isInCameraView(a.x, a.y, 150)) drawTank(ctx, a);
    }
    for (const b of G.bots) {
        if (b.alive && isInCameraView(b.x, b.y, 150)) drawTank(ctx, b);
    }
    if (G.player && G.player.alive) drawTank(ctx, G.player);

    // Пропы (слой 2 — кусты, трава)
    for (const p of G.map.props) {
        if (p.layer === 2 && isInCameraView(p.x, p.y, 200)) {
            drawMapProp(ctx, p);
        }
    }

    // Пули (без shadowBlur, используем фейковый глоу)
    for (const b of G.bullets) {
        if (!isInCameraView(b.x, b.y, 100)) continue;

        ctx.save();

        // Мягкие облака для огнемёта и фриза
        if (b.isFlame || b.isFreeze) {
            const size = 35.0;
            const grad = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, size);
            if (b.isFlame) {
                grad.addColorStop(0, 'rgba(255, 193, 21, 0.16)');
                grad.addColorStop(0.4, 'rgba(255, 80, 0, 0.8)');
                grad.addColorStop(1, 'rgba(0, 0, 0, 0.1)');
                ctx.globalCompositeOperation = 'lighter';
                spawnSolidCircle(b.x, b.y, grad, 10*((clamp(0.5-b.life, 0, 35))*10), 10*((clamp(0.5-b.life, 0, 35))*10), .055);
            } else {
                grad.addColorStop(0, 'rgba(200, 240, 255, 0.8)');
                grad.addColorStop(0.5, 'rgba(100, 200, 255, 0.4)');
                grad.addColorStop(1, 'rgba(0, 100, 255, 0)');
                ctx.globalCompositeOperation = 'screen';
                spawnSolidCircle(b.x, b.y, grad, 5*((clamp(0.5-b.life, 0, 35))*4), 5*((clamp(1.2-b.life, 0, 35))*2), .055);
            }
            /*if ( > 0)
            {
                grad.addColorStop(0, 'rgba(255, 193, 21, 0.16)');
                grad.addColorStop(0.4, 'rgba(255, 80, 0, 0.8)');
                grad.addColorStop(1, 'rgba(0, 0, 0, 0.1)');
                ctx.globalCompositeOperation = 'lighter'; 
                
                ctx.fillStyle = grad;
                ctx.beginPath();
                ctx.arc(b.x, b.y, b.r, 0, TAU);
                ctx.fill();
            }*/

            //ctx.fillStyle = grad;
            //ctx.beginPath();
            //ctx.arc(b.x, b.y, size, 0, TAU);
            //ctx.fill();

        } else {
            // Обычные пули (Смоки, Твинс и т.д.)
            ctx.fillStyle = b.color;
            ctx.beginPath();
            ctx.arc(b.x, b.y, b.r, 0, TAU);
            ctx.fill();
        }

        ctx.restore();
    }

    // Лучи (рельса, исида)
    for (const beam of G.beams) {
        drawBeam(ctx, beam);
    }

    // Шарики Изиды
    const allTanks = [G.player, ...(G.allies || []), ...(G.bots || [])].filter(t => t && t.alive && !t.dead);
    for (const t of allTanks) {
        if (t._isidaVisual && isInCameraView(t._isidaVisual.endX, t._isidaVisual.endY, 100)) {
            const v = t._isidaVisual;
            const orbImg = getTintedImage('gun_isida_orb', v.color, null);
            if (orbImg) {
                const time = performance.now() / 1000;
                const pulse = 1 + Math.sin(time * 15) * 0.15;
                const orbSize = 24 * pulse;

                ctx.save();
                ctx.drawImage(orbImg, v.endX - orbSize / 2, v.endY - orbSize / 2, orbSize, orbSize);
                ctx.restore();
            }
        }
    }

    // Частицы (с лимитом)
    const len = Math.min(G.particles.length, 1500);
    for (let i = 0; i < len; i++) {
        const p = G.particles[i];
        const alpha = clamp(p.life / p.maxLife, 0, 1) * (p.alphaScale ?? 1);

        if (!isInCameraView(p.x, p.y, 100)) continue;

        ctx.save();
        ctx.globalAlpha = alpha;

        

        // Частицы огня/льда рисуем как облако
        if (p.kind === 'flame' || p.kind === 'fadeCircle' && p.color === '#aaddff') {
            ctx.globalCompositeOperation = 'lighter';

            const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size * 2);
            grad.addColorStop(0, p.color);
            grad.addColorStop(1, 'rgba(0,0,0,0)');

            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * 2, 0, TAU);
            ctx.fill();
        } else if (p.kind === 'plus') {
            const arm = p.size * 1.0;
            const thick = Math.max(2, p.size * 0.55);

            ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
            ctx.fillStyle = p.color || '#0fff1b';

            ctx.fillRect(p.x - arm, p.y - thick * 0.5, arm * 2, thick);
            ctx.fillRect(p.x - thick * 0.5, p.y - arm, thick, arm * 2);
        } else {
            // Обычные частицы (искры, взрывы)
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, TAU);
            ctx.fill();
        }

        ctx.restore();
    }
    ctx.globalAlpha = 1;

    if (G.state === 'playing' && G.mouseAim) {
        drawAimIndicator(ctx, G._lastDt || 1 / 60);
    }

    ctx.restore();
}
