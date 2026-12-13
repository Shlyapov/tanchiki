import { clamp, rrect } from '../utils.js';
import { G } from '../game.js';
import { ALLY_NAMES, ENEMY_NAMES } from '../names.js';
import { getTintedImage } from './assets.js';

function pickRandomName(pool, fallbackPrefix) {
    if (!Array.isArray(pool) || pool.length === 0) return `${fallbackPrefix}_${Math.floor(10 + Math.random() * 89)}`;
    return pool[Math.floor(Math.random() * pool.length)];
}

function getHudScale() {
    const z = (G && G.cam && typeof G.cam.zoom === 'number' && G.cam.zoom > 0) ? G.cam.zoom : 1;
    return clamp(Math.pow(1 / z, 0.75), 0.65, 1.75);
}

export function drawPaintFill(c, x, y, w, h, paintImg, tintAlpha = 0.14) {
    if (!paintImg) return false;
    c.save(); c.clip();
    c.drawImage(paintImg, x, y, w, h);
    if (tintAlpha > 0) {
        c.fillStyle = `rgba(10, 16, 13, ${tintAlpha})`;
        c.fillRect(x, y, w, h);
    }
    c.restore(); return true;
}

export function drawTankReloadBar(c, t, by) {
    if (!t || !t.alive || t.dead || t !== G.player || !t.gun) return;
    const g = t.gun;
    const isCharging = Boolean(t.isCharging && (t.chargeDuration || 0) > 0);
    let ratio = 1;

    if (g.isIsida) { ratio = 1; } 
    else if (isCharging) { ratio = 1 - clamp((t.chargeTime || 0) / t.chargeDuration, 0, 1); } 
    else if (g.clipSize) {
        if ((t.clipReloadTimer || 0) > 0) ratio = 1 - clamp(t.clipReloadTimer / (g.clipReload || 2.2), 0, 1);
        else ratio = clamp((typeof t.ammo === 'number' ? t.ammo : g.clipSize) / g.clipSize, 0, 1);
    } else {
        ratio = 1 - clamp((t.cooldown || 0) / (g.reload || 1), 0, 1);
    }

    const hudScale = getHudScale();
    const baseW = Math.max(36, (t.hull && t.hull.w) || 44);
    const barW = baseW * hudScale, barH = 4 * hudScale, rad = Math.min(2.5, barH * 0.5);
    const barX = -barW * 0.5, barY = by;

    c.save();
    c.fillStyle = 'rgba(0, 0, 0, 0.72)'; rrect(c, barX, barY, barW, barH, rad); c.fill();
    c.fillStyle = '#ffee00'; rrect(c, barX, barY, barW * clamp(ratio, 0, 1), barH, rad); c.fill();
    c.lineWidth = Math.max(1, 1.5 * hudScale); c.strokeStyle = 'rgba(0, 0, 0, 0.8)';
    rrect(c, barX, barY, barW, barH, rad); c.stroke();
    c.restore();
}

export function drawHull(c, t, pal, isPlayerTank, isFriendly) {
    const hull = t.hull;
    const activePaint = isPlayerTank ? G.paintImage : null;
    const teamColor = isFriendly ? pal.teamTag : '#d42222';

    // 1. Рисуем SVG Корпус (с поворотом!)
    const img = getTintedImage(`hull_${t.hullId}`, pal.body, activePaint);
    if (img) {
        c.save();
        c.rotate(t.angle);
        // Рисуем ровно по физическим ширине и высоте
        c.drawImage(img, -hull.w / 2, -hull.h / 2, hull.w, hull.h);
        c.restore();
    }

    // 2. Полоска HP и Имя (они не должны крутиться вместе с корпусом)
    if (t.alive && !t.dead) {
        const hudScale = getHudScale();
        const showHpBar = isPlayerTank || isFriendly;
        const bw = Math.max(36, hull.w) * hudScale, hpH = 5 * hudScale, hpRad = Math.min(2.5, hpH * 0.5);
        
        // БЫЛО: const bx = t.x - bw * 0.5, topBaseY = t.y - hull.h * 0.5 - 17 * hudScale;
        const bx = -bw * 0.5; 
        const topBaseY = -hull.h * 0.5 - 17 * hudScale; // <--- ИСПРАВЛЕНО

        if (!isPlayerTank) {
            if (!t.name) t.name = isFriendly ? pickRandomName(ALLY_NAMES, 'Ally') : pickRandomName(ENEMY_NAMES, 'Enemy');
            const nameY = showHpBar ? (topBaseY - 7 * hudScale) : topBaseY;
            const fontSize = Math.max(9, Math.round(16 * hudScale));
            c.save(); c.font = `600 ${fontSize}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'bottom';
            c.lineWidth = Math.max(1.5, 3 * hudScale); c.strokeStyle = 'rgba(0, 0, 0, 0.8)';
            
            // БЫЛО: c.strokeText(t.name, t.x, nameY);
            c.strokeText(t.name, 0, nameY); // <--- ИСПРАВЛЕНО
            c.fillStyle = teamColor; 
            c.fillText(t.name, 0, nameY); // <--- ИСПРАВЛЕНО
            c.restore();
        }

        if (showHpBar) {
            // ... (код внутри остался без изменений, но bx и topBaseY теперь правильные)
            c.save();
            c.fillStyle = 'rgba(0,0,0,.65)'; rrect(c, bx, topBaseY, bw, hpH, hpRad); c.fill();
            c.fillStyle = teamColor; rrect(c, bx, topBaseY, bw * clamp(t.hp / Math.max(1, t.maxHp), 0, 1), hpH, hpRad); c.fill();
            c.lineWidth = Math.max(1, 1.5 * hudScale); c.strokeStyle = 'rgba(0, 0, 0, 0.8)';
            rrect(c, bx, topBaseY, bw, hpH, hpRad); c.stroke();
            c.restore();
        }
        if (isPlayerTank) drawTankReloadBar(c, t, topBaseY + hpH + 2 * hudScale);
    }
}