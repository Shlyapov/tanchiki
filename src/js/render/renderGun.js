import { TAU } from '../utils.js';
import { getTintedImage, SVGs } from './assets.js';

export function drawTurretAndGun(c, gunId, gun, pal, r, isCharging = false, showIdleOrb = false, paintImg = null, isidaVisual = null) {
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
}