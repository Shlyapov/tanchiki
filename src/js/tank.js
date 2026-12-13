import { HULLS, GUNS } from './config.js';
import { G } from './game.js';
import { ALLY_NAMES, ENEMY_NAMES } from './names.js';
import { drawHull } from './render/renderHull.js';
import { drawTurretAndGun } from './render/renderGun.js';
import { SVGs } from './render/assets.js';

function pickRandomName(pool, fallbackPrefix) {
    if (!Array.isArray(pool) || pool.length === 0) return `${fallbackPrefix}_${Math.floor(10 + Math.random() * 89)}`;
    return pool[Math.floor(Math.random() * pool.length)];
}

export function getTankPalette(t, hull) {
    const isDm = G.mode === 'dm';
    const isFriendly = !isDm && (t.team === 'player' || t.team === 'ally');
    const teamTag = isDm ? '#4ce07a' : (isFriendly ? '#219fff' : '#d42222');

    // Дефолтный серый цвет для базы (если нет краски)
    const baseGrey = '#888888';
    const darkGrey = '#333333';

    return {
        // Если игрок загрузил краску, база становится белой (чтобы краска легла ярко)
        // Если нет - база серая.
        body: (t === G.player && G.paintImage) ? '#ffffff' : baseGrey,
        light: '#aaaaaa',
        track: darkGrey,
        edge: '#111111',
        // Башня тоже либо белая под краску, либо серая
        turret: (t === G.player && G.paintImage) ? '#ffffff' : baseGrey,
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
        ammo: gun.clipSize || 0, clipReloadTimer: 0, isCharging: false, chargeTime: 0, chargeDuration: 0,
        _isidaFiring: false, _isidaLockedTarget: null, _isidaLockedKind: null, _isidaIdleOrb: null,
        alive: true, dead: false, spawnTimer: 1.0, deathTimer: 0, respawnTimer: 0,
        r: Math.max(hull.w, hull.h) * 0.45, vx: 0, vy: 0,
        strafe: Math.random() < 0.5 ? 1 : -1, strafeTimer: 1 + Math.random() * 2, slowTimer: 0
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

    let alpha = 1;
    if (t.spawnTimer > 0) {
        alpha = 1 - (t.spawnTimer / 1.0);
        if (Math.floor(t.spawnTimer * 12) % 2 === 0) alpha = 0.3;
    }
    if (t.dead) alpha = Math.max(0, t.deathTimer / 0.5);

    c.save(); c.globalAlpha = alpha; c.translate(t.x, t.y);

    drawHull(c, t, pal, isPlayerTank, isFriendly);

    const offX = hull.turretOffsetX || 0;
    
    // Проверяем, есть ли активная цель или холостой шарик
    const isActive = Boolean(t.gunId === 'isida' && t.alive && !t.dead && t._isidaVisual);
    const isIdle = Boolean(t.gunId === 'isida' && t.alive && !t.dead && t._isidaIdleOrb && !isActive);
    const showIdleOrb = isActive || isIdle;
    
    // Если есть цель - цвет берем из визуала, если нет - белый
    const isidaData = isActive ? t._isidaVisual : (isIdle ? { color: '#ffffff' } : null);
    
    c.save(); 
    c.rotate(t.angle); 
    c.translate(offX, 0); 
    c.rotate(t.turretAngle - t.angle);
    
    drawTurretAndGun(c, t.gunId, t.gun, pal, r, Boolean(t.isCharging), showIdleOrb, isPlayerTank ? G.paintImage : null, isidaData);
    
    c.restore(); 
    c.restore(); // <--- ВОТ ЭТОЙ СТРОКИ НЕ ХВАТАЛО! (Она спасает камеру)
}
