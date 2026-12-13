import { G } from '../state.js';
import { W, H } from './viewport.js';

export const MIN_ZOOM = 0.45;
export const MAX_ZOOM = 1.65;

// Попадает ли точка мира в видимую область камеры (с запасом pad).
export function isInCameraView(x, y, pad = 120) {
    const z = G.cam.zoom || 1;
    const left = G.cam.x - pad;
    const top = G.cam.y - pad;
    const right = G.cam.x + W / z + pad;
    const bottom = G.cam.y + H / z + pad;
    return x >= left && x <= right && y >= top && y <= bottom;
}

// Экранные координаты → мировые.
export function screenToWorld(sx, sy) {
    const z = G.cam.zoom || 1;
    return {
        x: G.cam.x + sx / z,
        y: G.cam.y + sy / z
    };
}
