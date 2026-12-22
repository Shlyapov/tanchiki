import { HULLS, GUNS } from './config.js';
import { G } from './state.js';
import { ALLY_NAMES, ENEMY_NAMES, pickRandomName } from './names.js';
import { drawHull, drawTankUI } from './render/renderHull.js';
import { drawTurretAndGun } from './render/renderGun.js';
import { SVGs } from './render/assets.js';

let tempTankCanvas = null;
let tempTankCtx = null;

export function getTankPalette(t, hull) {
    const isDm = G.mode === 'dm';
    const isFriendly = !isDm && (t.team === 'player' || t.team === 'ally');
    const teamTag = isDm ? '#11ff00' : (isFriendly ? '#219fff' : '#d42222');

    // Дефолтный серый цвет для базы (если нет краски)
    const baseGrey = '#888888';
    const darkGrey = '#333333';

    return {
        // Если игрок загрузил краску, база становится белой (чтобы краска легла ярко)
        // Если нет - база серая.
        body: baseGrey,
        light: '#aaaaaa',
        track: darkGrey,
        edge: '#ff0000',
        // Башня тоже либо белая под краску, либо серая
        turret: baseGrey,
        gunDark: '#222222', 
        gunLight: '#555555', 
        teamTag
    };
}

export function makeTank(x, y, team, hullId, gunId) {
    const baseHull = HULLS[hullId];
    const gun = GUNS[gunId];
    
    // КЛОНИРУЕМ, чтобы не менять глобальный конфиг
    const hull = { ...baseHull }; 

    // Подгоняем высоту хитбокса под пропорции SVG
    const dims = SVGs[`hull_${hullId}_dims`];
    if (dims) {
        hull.h = Math.round(hull.w * (dims.h / dims.w));
    }

    const isAllyBot = team === 'ally', isEnemyBot = team === 'bot';
    const tankName = team === 'player' ? 'You' : (isAllyBot ? pickRandomName(ALLY_NAMES, 'Ally') : (isEnemyBot ? pickRandomName(ENEMY_NAMES, 'Enemy') : 'Tank'));
    return {
        x, y, team, name: tankName, hull, gun, hullId, gunId,
        angle: team === 'player' || team === 'ally' ? 0 : Math.PI,
        turretAngle: team === 'player' || team === 'ally' ? 0 : Math.PI,
        turretTurnVel: 0, hp: hull.hp, maxHp: hull.hp, cooldown: 0,
        ammo: gun.ammoMax || gun.clipSize || 0, clipReloadTimer: 0, isCharging: false, chargeTime: 0, chargeDuration: 0,
        _isidaFiring: false, _isidaLockedTarget: null, _isidaLockedKind: null, _isidaIdleOrb: null,
        _ammoEmpty: false, _ammoTrigger: false,
        alive: true, dead: false, spawnTimer: 1.2, deathTimer: 0, respawnTimer: 0,
        r: Math.max(hull.w, hull.h) * 0.45, vx: 0, vy: 0,
        strafe: Math.random() < 0.5 ? 1 : -1, 
        strafeTimer: 1 + Math.random() * 2,  
        slowTimer: 0,
        burnTimer: 0,
        heatProgress: 0,
        freezeProgress: 0
    };
}

// Главная функция, которая вызывается из game.js
export function drawTank(c, t) {
    const hull = t.hull;
    const isDm = G.mode === 'dm';
    const isFriendly = !isDm && (t.team === 'player' || t.team === 'ally');
    const isPlayerTank = t === G.player;
    const pal = getTankPalette(t, hull);
    const r = hull.turretR;
    const S = 4;
    let alpha = 1;
    if (t.spawnTimer > 0) {
        alpha = 1 - (t.spawnTimer / 1.0);
        if (Math.floor(t.spawnTimer * 12) % 2 === 0) alpha = 0.3;
    }
    if (t.dead) alpha = Math.max(0, t.deathTimer / 0.5);

    if (!tempTankCanvas) {
        tempTankCanvas = document.createElement('canvas');
        tempTankCanvas.width = 256 * S;
        tempTankCanvas.height = 256 * S;
        tempTankCtx = tempTankCanvas.getContext('2d');
        tempTankCtx.imageSmoothingEnabled = true;
    }
    const tctx = tempTankCtx;
    
    tctx.clearRect(0, 0, tempTankCanvas.width, tempTankCanvas.height); // <-- БЫЛО 256, 256
    tctx.save();
    tctx.scale(S, S);
    tctx.translate(128, 128);

    // 1. Рисуем корпус и башню на временный холст
    drawHull(tctx, t, pal, isPlayerTank, isFriendly);

    const offX = hull.turretOffsetX || 0;
    const isidaVisual = t._isidaVisual || null;
    const showIdleOrb = Boolean(t.gunId === 'isida' && t.alive && !t.dead && (t._isidaVisual || t._isidaIdleOrb));

    const chargeProgress = (t.isCharging && t.chargeDuration > 0)
        ? Math.min(1, Math.max(0, (t.chargeTime || 0) / t.chargeDuration))
        : 0;

    tctx.save(); 
    tctx.rotate(t.angle); 
    tctx.translate(offX, 0); 
    tctx.rotate(t.turretAngle - t.angle);
    drawTurretAndGun(
        tctx, t.gunId, t.gun, pal, r,
        Boolean(t.isCharging), showIdleOrb,
        isPlayerTank ? G.paintImage : null,
        isidaVisual,
        chargeProgress
    );
    tctx.restore();

    // ЭФФЕКТЫ
    if (t.alive && !t.dead) {
        tctx.globalCompositeOperation = 'source-atop';
        
        // Заморозка (чем больше freezeProgress, тем плотнее лед)
        if (t.freezeProgress > 0.05) {
            tctx.fillStyle = `rgba(100, 200, 255, ${t.freezeProgress * 0.7})`;
            tctx.fillRect(-128, -128, 256, 256);
        }
        
        // Горение (чем больше heatProgress, тем краснее)
        if (t.heatProgress > 0.05) {
            tctx.fillStyle = `rgba(255, 50, 0, ${t.heatProgress * 0.7})`;
            tctx.fillRect(-128, -128, 256, 256);
        }
        
        tctx.globalCompositeOperation = 'source-over';
    }

    tctx.restore();

    // 3. Переносим танк на основной холст
    c.save();
    c.globalAlpha = alpha;
    c.translate(t.x, t.y);
    c.drawImage(tempTankCanvas, -128, -128, 256, 256);
    
    // 4. Рисуем UI (ХП, ники) ПОВЕРХ эффектов на основном холсте.
    // Компенсируем поворот вида, чтобы подписи не наклонялись вместе с миром.
    c.rotate(-(G.cam.angle || 0));
    drawTankUI(c, t, pal, isPlayerTank, isFriendly);
    
    c.restore();
}