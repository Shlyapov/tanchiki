import { G } from '../state.js';
import { ctx, W, H } from '../core/viewport.js';
import { isInCameraView, cameraCenter } from '../core/camera.js';
import { drawMapProp } from './renderProp.js';
import { drawTank } from '../tank.js';
import { getTintedImage } from './assets.js';
import { drawAimIndicator } from './aim.js';
import { drawBullets, drawBeams, drawParticles } from './effects.js';

// Кэш фона карты (земля + сетка + обрезка по границе).
let mapBgCanvas = null;

// Сбросить кэш фона (вызывается при старте новой игры).
export function resetMapBackground() {
    mapBgCanvas = null;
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

    // Пули, лучи (рельса/Изида) и частицы — SVG-спрайты.
    drawBullets(ctx);
    drawBeams(ctx);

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
    drawParticles(ctx);

    if (G.state === 'playing' && G.mouseAim) {
        drawAimIndicator(ctx, G._lastDt || 1 / 60);
    }

    ctx.restore();
}
