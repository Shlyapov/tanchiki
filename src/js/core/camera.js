import { G } from '../state.js';
import { W, H } from './viewport.js';

export const MIN_ZOOM = 0.75;
export const MAX_ZOOM = 2.0;

// cos/sin угла вида кэшируются: isInCameraView вызывается тысячи раз за кадр.
let _angle = 0;
let _cosA = 1;
let _sinA = 0;

function syncAngle() {
    const a = G.cam.angle || 0;
    if (a !== _angle) {
        _angle = a;
        _cosA = Math.cos(a);
        _sinA = Math.sin(a);
    }
}

// Мировой центр вида. В обычном режиме это центр экрана, в режиме вращения
// поворот идёт вокруг него же, поэтому камера «крутится» вокруг танка.
export function cameraCenter() {
    const z = G.cam.zoom || 1;
    return {
        x: G.cam.x + (W / z) * 0.5,
        y: G.cam.y + (H / z) * 0.5
    };
}

// Попадает ли точка мира в видимую область камеры (с запасом pad).
export function isInCameraView(x, y, pad = 120) {
    const z = G.cam.zoom || 1;
    syncAngle();
    // Центр считаем на месте: функция вызывается тысячи раз за кадр,
    // лишний объект на каждый вызов заметен по GC.
    const cx = G.cam.x + (W / z) * 0.5;
    const cy = G.cam.y + (H / z) * 0.5;
    const dx = x - cx;
    const dy = y - cy;
    // Координаты вида: R(angle) * (точка - центр). Именно так рендерер
    // поворачивает мир, поэтому границы кадра проверяются в этих осях.
    const lx = dx * _cosA - dy * _sinA;
    const ly = dx * _sinA + dy * _cosA;
    const halfW = (W / z) * 0.5 + pad;
    const halfH = (H / z) * 0.5 + pad;
    return lx >= -halfW && lx <= halfW && ly >= -halfH && ly <= halfH;
}

export function getCameraShakeScale(x, y, maxDist = 800, minScale = 0) {
    const c = cameraCenter();
    const d = Math.hypot(x - c.x, y - c.y);
    if (d >= maxDist) return 0;
    const t = 1 - d / maxDist;
    return Math.max(minScale, t * t);
}

// Экранные координаты → мировые (с учётом поворота вида).
export function screenToWorld(sx, sy) {
    const z = G.cam.zoom || 1;
    syncAngle();
    const c = cameraCenter();
    const dx = (sx - W * 0.5) / z;
    const dy = (sy - H * 0.5) / z;
    return {
        x: c.x + dx * _cosA + dy * _sinA,
        y: c.y - dx * _sinA + dy * _cosA
    };
}
