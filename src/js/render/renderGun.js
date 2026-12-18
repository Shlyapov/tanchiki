import { TAU } from '../utils.js';
import { getTintedImage, SVGs, getTintedSprite } from './assets.js';

export function drawTurretAndGun(c, gunId, gun, pal, r, isCharging = false, showIdleOrb = false, paintImg = null, isidaVisual = null, chargeProgress = 0) {
    const tinted = getTintedImage(`gun_${gunId}`, pal.turret, paintImg);
    
    if (tinted) {
        const dims = SVGs[`gun_${gunId}_dims`];
        //console.log(`DIMS для ${gunId}:`, dims); // <--- ДОБАВЬ ЭТО
        
        if (dims) {
            // Масштабируем под размеры из config.js (gun.w, gun.h)
            const scaleX = gun.w / dims.w;
            const scaleY = gun.h / dims.h;
            
            // Сдвигаем так, чтобы точка (0,0) из SVG (центр башни) оказалась в (0,0) на канвасе
            const dx = dims.x * scaleX;
            const dy = dims.y * scaleY;
            
            c.drawImage(tinted, dx, dy, gun.w, gun.h);
        } else {
            // Фоллбек, если размеры не загрузились
            c.drawImage(tinted, -gun.w / 2, -gun.h / 2, gun.w, gun.h);
        }
    } else {
        c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fillStyle = pal.turret; c.fill();
    }

    // --- Отрисовка шарика Изиды ---
    if (showIdleOrb && isidaVisual) { 
        const orbX = r * 0.2 + (gun.barrel.len || 20) * 0.85;
        const orbColor = isidaVisual.color;
        const orbImg = getTintedImage('gun_isida_orb', orbColor, null);
        
        if (orbImg) {
            const orbSize = 24;
            c.save();
            c.shadowBlur = 15;
            c.shadowColor = orbColor;
            c.drawImage(orbImg, orbX - orbSize / 2, -orbSize / 2, orbSize, orbSize);
            c.restore();
        }
    }
    if (isCharging && chargeProgress > 0) {
        // Конец ствола в локальных координатах (правый край viewBox)
        const dims = SVGs[`gun_${gunId}_dims`];
        let orbX = r * 0.2 + (gun.barrel.len || 20) * 0.85;
        if (dims) {
            const scaleX = gun.w / dims.w;
            orbX = gun.w + dims.x * scaleX;
        }

        const orbColor = gun.color || '#ffffff';
        const orbImg = getTintedSprite('particle_rail_charge', orbColor, 2);

        if (orbImg) {
            let factor;
            let alpha;
            if (chargeProgress <= 0.3) {
                factor = 1 + chargeProgress * 3;
                alpha = 0 + chargeProgress * 3;
            } else if (chargeProgress <= 0.6) {
                alpha = 1.0;
                factor = 2.0;
            } else {
                alpha = 2 - chargeProgress * 1.5;
                factor = 2 - (chargeProgress - 0.5) * 2;
            }
            alpha = Math.max(0, Math.min(1, alpha));

            const baseSize = 18;
            const orbSize = baseSize * factor;

            const time = performance.now() / 1000;
            const spin = time * 0.5 * 4;

            c.save();
            c.globalCompositeOperation = 'lighter';
            c.globalAlpha = alpha;
            c.translate(orbX, 0);
            c.rotate(spin);
            c.drawImage(orbImg, -orbSize / 2, -orbSize / 2, orbSize, orbSize);
            c.restore();
        }
    }
}