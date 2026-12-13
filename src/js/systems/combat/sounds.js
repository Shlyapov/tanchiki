// Мировые звуки боя: громкость от расстояния и подбор id.
import { clamp } from '../../utils.js';
import { G } from '../../state.js';
import { soundManager } from '../../audio/soundManager.js';

export function getWorldVolumeScale(x, y, maxDist = 2400, minScale = 0.003) {
    if (typeof x !== 'number' || typeof y !== 'number') return 0.25;

    let refX = null;
    let refY = null;

    if (G && G.player && G.player.alive) {
        refX = G.player.x;
        refY = G.player.y;
    } else if (G && G.cam) {
        refX = G.cam.x + (typeof innerWidth === 'number' ? innerWidth * 0.5 : 640);
        refY = G.cam.y + (typeof innerHeight === 'number' ? innerHeight * 0.5 : 360);
    }

    if (typeof refX !== 'number' || typeof refY !== 'number') return 0.25;

    const z = (G && G.cam && typeof G.cam.zoom === 'number' && G.cam.zoom > 0) ? G.cam.zoom : 1;
    // При зуме 0.45 множитель будет ~0.27, при 1.0 — 0.75, при 1.65 — ~1.15
    const zoomFactor = clamp(Math.pow(z, 1.2) * 0.75, 0.18, 1.25);

    const nearRadius = 50;
    const nearMaxVol = 0.35 * zoomFactor;
    const d = Math.hypot(x - refX, y - refY);

    if (d <= nearRadius) return nearMaxVol;
    if (d >= maxDist) return 0;

    const linearT = 1 - (d - nearRadius) / Math.max(1, maxDist - nearRadius);
    const falloff = Math.pow(Math.max(0, linearT), 2.1);

    return Math.max(minScale * zoomFactor, nearMaxVol * falloff);
}

export function playWorldSound(soundId, x, y, maxDist = 1250, rate = undefined) {
    const vol = getWorldVolumeScale(x, y, maxDist);
    if (vol <= 0) return;
    soundManager.play(soundId, { volumeScale: vol, rate });
}

export function getShotSoundId(gunId, gun) {
    const id = gunId || (gun && gun.id) || 'default';
    switch (id) {
        case 'smokey': return 'smokey_shot';
        case 'twins': return 'twins_shot';
        case 'ricochet': return 'ricochet_shot';
        case 'thunder': return 'thunder_shot';
        case 'railgun': return 'railgun_shot';
        case 'hammer': return 'hammer_shot';
        default: return 'default_shot';
    }
}

export function getHitSoundId(gunId, gun) {
    const id = gunId || (gun && gun.id) || '';
    if (id === 'thunder') return 'thunder_hit';
    if (id === 'smokey') return 'smokey_hit';
    if (id === 'ricochet') return 'ricochet_hit';
    if (id === 'twins') return null;
    return 'default_hit';
}
