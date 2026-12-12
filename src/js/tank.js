import { HULLS, GUNS } from './config.js';
import { clamp, TAU, rrect } from './utils.js';
import { G } from './game.js';
//import { getAimedEnemyTarget } from './combat.js';
import { ALLY_NAMES, ENEMY_NAMES } from './names.js';

function pickRandomName(pool, fallbackPrefix) {
    if (!Array.isArray(pool) || pool.length === 0) {
        return `${fallbackPrefix}_${Math.floor(10 + Math.random() * 89)}`;
    }
    return pool[Math.floor(Math.random() * pool.length)];
}

export let paintImage = null;

export function setPaintImage(img) {
    paintImage = img || null;
}

export function getTankPalette(t, hull) {
    const base = hull.pal;
    const isDm = G.mode === 'dm';
    const isFriendly = !isDm && (t.team === 'player' || t.team === 'ally');
    const teamTag = isDm ? '#4ce07a' : (isFriendly ? '#219fff' : '#d42222');
    return {
        body: isDm ? '#4ca664' : base.body,
        light: isDm ? '#78d48f' : base.light,
        track: base.track,
        edge: isDm ? '#265934' : base.edge,
        turret: isDm ? '#3d8f52' : base.turret,
        gunDark: base.gunDark,
        gunLight: base.gunLight,
        teamTag
    };
}

export function makeTank(x, y, team, hullId, gunId) {
    const hull = HULLS[hullId],
        gun = GUNS[gunId];
    const isAllyBot = team === 'ally';
    const isEnemyBot = team === 'bot';
    const tankName = team === 'player'
        ? 'You'
        : (isAllyBot ? pickRandomName(ALLY_NAMES, 'Ally') : (isEnemyBot ? pickRandomName(ENEMY_NAMES, 'Enemy') : 'Tank'));

    return {
        x,
        y,
        team,
        name: tankName,
        hull,
        gun,
        hullId,
        gunId,
        angle: team === 'player' || team === 'ally' ? 0 : Math.PI,
        turretAngle: team === 'player' || team === 'ally' ? 0 : Math.PI,
        turretTurnVel: 0,
        hp: hull.hp,
        maxHp: hull.hp,
        cooldown: 0,
        ammo: gun.clipSize || 0,
        clipReloadTimer: 0,
        isCharging: false,
        chargeTime: 0,
        chargeDuration: 0,
        _isidaFiring: false,
        _isidaLockedTarget: null,
        _isidaLockedKind: null,
        _isidaIdleOrb: null,
        alive: true,
        dead: false,
        spawnTimer: 1.0,
        deathTimer: 0,
        respawnTimer: 0,
        r: Math.max(hull.w, hull.h) * 0.45,
        vx: 0,
        vy: 0,
        strafe: Math.random() < 0.5 ? 1 : -1,
        strafeTimer: 1 + Math.random() * 2,
        slowTimer: 0
    };
}

export function drawPaintFill(c, x, y, w, h, paintImg, tintAlpha = 0.14) {
    if (!paintImg) return false;
    c.save();
    c.clip();
    c.drawImage(paintImg, x, y, w, h);
    if (tintAlpha > 0) {
        c.fillStyle = `rgba(10, 16, 13, ${tintAlpha})`;
        c.fillRect(x, y, w, h);
    }
    c.restore();
    return true;
}

function getHudScale() {
    const z = (G && G.cam && typeof G.cam.zoom === 'number' && G.cam.zoom > 0) ? G.cam.zoom : 1;
    // Мягкая компенсация зума: при отдалении (z < 1) HUD остаётся читаемым,
    // при приближении (z > 1) не раздувается слишком сильно
    return clamp(Math.pow(1 / z, 0.75), 0.65, 1.75);
}

export function drawTankReloadBar(c, t, by) {
    if (!t || !t.alive || t.dead || t !== G.player || !t.gun) return;

    const g = t.gun;
    const isCharging = Boolean(t.isCharging && (t.chargeDuration || 0) > 0);
    let ratio = 1;

    if (g.isIsida) {
        ratio = 1;
    } else if (isCharging) {
        ratio = 1 - clamp((t.chargeTime || 0) / t.chargeDuration, 0, 1);
    } else if (g.clipSize) {
        if ((t.clipReloadTimer || 0) > 0) {
            ratio = 1 - clamp(t.clipReloadTimer / (g.clipReload || 2.2), 0, 1);
        } else {
            const ammo = typeof t.ammo === 'number' ? t.ammo : g.clipSize;
            ratio = clamp(ammo / g.clipSize, 0, 1);
        }
    } else {
        ratio = 1 - clamp((t.cooldown || 0) / (g.reload || 1), 0, 1);
    }

    const hudScale = getHudScale();
    const baseW = Math.max(36, (t.hull && t.hull.w) || 44);
    const barW = baseW * hudScale;
    const barH = 4 * hudScale;
    const rad = Math.min(2.5, barH * 0.5);
    const barX = t.x - barW * 0.5;
    const barY = by;

    c.save();
    c.fillStyle = 'rgba(0, 0, 0, 0.72)';
    rrect(c, barX, barY, barW, barH, rad);
    c.fill();

    c.fillStyle = '#ffee00';
    rrect(c, barX, barY, barW * clamp(ratio, 0, 1), barH, rad);
    c.fill();

    c.lineWidth = Math.max(1, 1.5 * hudScale);
    c.strokeStyle = 'rgba(0, 0, 0, 0.8)';
    rrect(c, barX, barY, barW, barH, rad);
    c.stroke();
    c.restore();
}

export function drawTracksAssembly(c, hull, pal, hullId) {
    const hw = hull.w / 2;
    const hh = hull.h / 2;

    let trackX = -hw + 2;
    let trackLen = hull.w - 4;
    let trackH = 5.4;
    let sideOut = 0.35;

    if (hullId === 'wasp') {
        trackX = -hw + 1;
        trackLen = hull.w + 2.5;
        trackH = 5.0;
        sideOut = 0.4;
    } else if (hullId === 'hornet') {
        trackX = -hw + 2;
        trackLen = hull.w - 4;
        trackH = 4.8;
        sideOut = 0.3;
    } else if (hullId === 'hunter') {
        trackX = -hw + 2;
        trackLen = hull.w - 4;
        trackH = 5.4;
        sideOut = 0.35;
    } else if (hullId === 'viking') {
        trackX = -hw + 2;
        trackLen = hull.w - 3;
        trackH = 5.6;
        sideOut = 0.4;
    } else if (hullId === 'mammoth') {
        trackX = -hw + 1;
        trackLen = hull.w + 2.5;
        trackH = 7.0;
        sideOut = 0.45;
    }

    for (const side of [-1, 1]) {
        const ty = side > 0 ? (hh - trackH + sideOut) : (-hh - sideOut);
        c.fillStyle = pal.track;
        rrect(c, trackX, ty, trackLen, trackH, 2);
        c.fill();

        const rollers = hullId === 'mammoth' ? 7 : (hullId === 'wasp' ? 3 : 4);
        const step = (trackLen - 7) / Math.max(1, rollers - 1);
        for (let i = 0; i < rollers; i++) {
            const rx = trackX + 3.5 + i * step;
            c.fillStyle = pal.edge;
            c.beginPath();
            c.arc(rx, ty + trackH / 2, Math.min(1.8, trackH * 0.24), 0, TAU);
            c.fill();
        }
    }
}

export function traceHullShape(c, hull, hullId) {
    const hw = hull.w / 2;
    const hh = hull.h / 2;
    c.beginPath();

    if (hullId === 'wasp') {
        const frontX = hw - 3.5;
        c.moveTo(frontX, -hh * 0.56);
        c.lineTo(frontX, hh * 0.56);
        c.lineTo(frontX - 2, hh * 0.88);
        c.lineTo(-hw + 1, hh * 0.88);
        c.lineTo(-hw + 1, -hh * 0.88);
        c.lineTo(frontX - 2, -hh * 0.88);
        c.closePath();
    } else if (hullId === 'hornet') {
        c.moveTo(hw + 1.5, -hh * 0.36);
        c.lineTo(hw + 1.5, hh * 0.36);
        c.lineTo(hw * 0.5, hh * 0.86);
        c.lineTo(-hw * 0.75, hh * 0.86);
        c.lineTo(-hw, hh * 0.58);
        c.lineTo(-hw, -hh * 0.58);
        c.lineTo(-hw * 0.75, -hh * 0.86);
        c.lineTo(hw * 0.5, -hh * 0.86);
        c.closePath();
    } else if (hullId === 'hunter') {
        c.moveTo(hw, -hh * 0.55);
        c.lineTo(hw, hh * 0.55);
        c.lineTo(hw * 0.6, hh * 0.88);
        c.lineTo(-hw * 0.86, hh * 0.88);
        c.lineTo(-hw, hh * 0.65);
        c.lineTo(-hw, -hh * 0.65);
        c.lineTo(-hw * 0.86, -hh * 0.88);
        c.lineTo(hw * 0.6, -hh * 0.88);
        c.closePath();
    } else if (hullId === 'viking') {
        c.moveTo(hw, -hh * 0.86);
        c.lineTo(hw * 0.32, -hh * 0.86);
        c.lineTo(hw * 0.32, -hh * 0.28);
        c.lineTo(hw * 0.32, hh * 0.28);
        c.lineTo(hw * 0.32, hh * 0.86);
        c.lineTo(hw, hh * 0.86);
        c.lineTo(hw, hh * 0.9);
        c.lineTo(-hw, hh * 0.9);
        c.lineTo(-hw, -hh * 0.9);
        c.lineTo(hw, -hh * 0.9);
        c.closePath();
    } else if (hullId === 'mammoth') {
        const frontX = hw - 3;
        c.moveTo(frontX, -hh * 0.88);
        c.lineTo(frontX, -hh * 0.16);
        c.lineTo(frontX, hh * 0.16);
        c.lineTo(frontX, hh * 0.88);
        c.lineTo(-hw + 1, hh * 0.88);
        c.lineTo(-hw + 1, -hh * 0.88);
        c.closePath();
    } else {
        c.roundRect(-hw, -hh, hull.w, hull.h, 5);
    }
}

export function drawHullDetails(c, hull, pal, hullId, teamTag = null) {
    const hw = hull.w / 2;
    const hh = hull.h / 2;

    if (hullId === 'wasp') {
        c.fillStyle = pal.light;
        c.globalAlpha = 0.5;
        c.fillRect(hw * 0.1, -hh * 0.38, hw * 0.35, hh * 0.76);
        c.globalAlpha = 1;
        c.fillStyle = pal.edge;
        c.fillRect(-hw + 3, -hh * 0.45, 5, hh * 0.9);
    } else if (hullId === 'hornet') {
        c.fillStyle = pal.light;
        c.globalAlpha = 0.5;
        c.beginPath();
        c.moveTo(hw * 0.92, -hh * 0.25);
        c.lineTo(hw * 0.92, hh * 0.25);
        c.lineTo(hw * 0.35, hh * 0.48);
        c.lineTo(hw * 0.35, -hh * 0.48);
        c.closePath();
        c.fill();
        c.globalAlpha = 1;
        c.fillStyle = pal.edge;
        c.fillRect(-hw * 0.82, -hh * 0.45, 7, hh * 0.9);
    } else if (hullId === 'hunter') {
        c.fillStyle = pal.light;
        c.globalAlpha = 0.45;
        c.fillRect(hw * 0.32, -hh * 0.42, hw * 0.56, hh * 0.84);
        c.globalAlpha = 1;
        c.fillStyle = pal.edge;
        c.fillRect(-hw * 0.84, -hh * 0.55, 9, hh * 1.1);
    } else if (hullId === 'viking') {
        c.fillStyle = pal.edge;
        c.fillRect(-hw * 0.76, -hh * 0.68, 7, hh * 1.36);
        c.fillStyle = pal.light;
        c.globalAlpha = 0.42;
        c.fillRect(hw * 0.38, -hh * 0.68, hw * 0.48, hh * 1.36);
        c.globalAlpha = 1;
    } else if (hullId === 'mammoth') {
        c.fillStyle = pal.light;
        c.globalAlpha = 0.45;
        c.fillRect(hw * 0.25, -hh * 0.52, hw * 0.58, hh * 1.04);
        c.globalAlpha = 1;
        c.fillStyle = pal.edge;
        c.fillRect(-hw + 3, -hh * 0.62, 11, hh * 1.24);
    }

    if (teamTag) {
        c.fillStyle = teamTag;
        rrect(c, -hw + 2.5, -hh * 0.42, 4.5, hh * 0.84, 1.5);
        c.fill();
    }
}

export function drawTurretAndGun(c, gunId, gun, pal, r, isCharging = false, showIdleOrb = false, paintImg = null) {
    const paintBoundsX = -r * 1.65;
    const paintBoundsY = -r * 1.25;
    const paintBoundsW = r * 3.1;
    const paintBoundsH = r * 2.5;

    if (gunId === 'smokey') {
        c.beginPath();
        rrect(c, -r * 0.85, -r * 0.78, r * 1.7, r * 1.56, 2);
        c.fillStyle = pal.turret;
        c.fill();
        drawPaintFill(c, paintBoundsX, paintBoundsY, paintBoundsW, paintBoundsH, paintImg);
        rrect(c, -r * 0.85, -r * 0.78, r * 1.7, r * 1.56, 2);
        c.strokeStyle = pal.edge;
        c.lineWidth = 2;
        c.stroke();

        c.fillStyle = pal.gunDark;
        c.fillRect(r * 0.65, -2.5, gun.barrel.len, 5);
        c.fillStyle = pal.gunLight;
        c.fillRect(r * 0.65, -2.5, gun.barrel.len * 0.75, 1.5);
        c.fillStyle = '#383d3b';
        c.fillRect(r * 0.65 + gun.barrel.len - 4, -3.2, 4, 6.4);

        c.fillStyle = pal.edge;
        c.beginPath();
        c.arc(-r * 0.15, 0, r * 0.26, 0, TAU);
        c.fill();
        return;
    }

    if (gunId === 'thunder') {
        c.beginPath();
        c.rect(-r * 1.25, -r * 0.92, r * 2.25, r * 1.84);
        c.fillStyle = pal.turret;
        c.fill();
        drawPaintFill(c, paintBoundsX, paintBoundsY, paintBoundsW, paintBoundsH, paintImg);
        c.strokeStyle = pal.edge;
        c.lineWidth = 2.2;
        c.strokeRect(-r * 1.25, -r * 0.92, r * 2.25, r * 1.84);

        c.fillStyle = pal.gunDark;
        c.fillRect(r * 0.6, -5.25, gun.barrel.len - 7, 10);
        c.fillStyle = pal.gunLight;
        c.fillRect(r * 0.6, -5.25, (gun.barrel.len - 7) * 0.65, 3.5);
        c.fillStyle = '#4a504d';
        c.fillRect(r * 0.6 + gun.barrel.len - 7, -5.25, 8.5, 10);
        c.fillStyle = gun.color;
        c.fillRect(r * 0.6 + gun.barrel.len - 1, -4, 1.5, 8);

        c.fillStyle = pal.edge;
        c.fillRect(-r * 0.55, -r * 0.35, r * 0.7, r * 0.7);
        return;
    }

    if (gunId === 'railgun') {
        c.beginPath();
        c.moveTo(r * 1.05, 0);
        c.lineTo(r * 0.35, -r * 0.95);
        c.lineTo(-r * 1.18, -r * 0.88);
        c.lineTo(-r * 1.52, 0);
        c.lineTo(-r * 1.18, r * 0.88);
        c.lineTo(r * 0.35, r * 0.95);
        c.closePath();
        c.fillStyle = pal.turret;
        c.fill();
        drawPaintFill(c, paintBoundsX, paintBoundsY, paintBoundsW, paintBoundsH, paintImg);

        c.beginPath();
        c.moveTo(r * 1.05, 0);
        c.lineTo(r * 0.35, -r * 0.95);
        c.lineTo(-r * 1.18, -r * 0.88);
        c.lineTo(-r * 1.52, 0);
        c.lineTo(-r * 1.18, r * 0.88);
        c.lineTo(r * 0.35, r * 0.95);
        c.closePath();
        c.strokeStyle = pal.edge;
        c.lineWidth = 2;
        c.stroke();

        c.fillStyle = pal.gunDark;
        c.fillRect(r * 0.7, -2.8, gun.barrel.len + 6, 5.6);
        c.fillStyle = pal.gunLight;
        c.fillRect(r * 0.7, -2.8, (gun.barrel.len + 6) * 0.8, 1.6);
        for (const cx of [20, 25]) {
            c.fillStyle = isCharging ? '#ffd15c' : gun.color;
            c.fillRect(r * 0.5 + cx, -2.5, 2.5, 5.0);
        }
        c.fillStyle = pal.gunDark;
        c.fillRect(6, -2.5, 5, 5.0);
        c.fillStyle = isCharging ? '#ffd15c' : gun.color;
        c.fillRect(7, -1.3, 2.5, 2.5);
        return;
    }

    if (gunId === 'twins') {
        c.beginPath();
        rrect(c, -r * 1.25, -r * 1.08, r * 2.0, r * 2.16, 4);
        c.fillStyle = pal.turret;
        c.fill();
        drawPaintFill(c, paintBoundsX, paintBoundsY, paintBoundsW, paintBoundsH, paintImg);
        rrect(c, -r * 1.25, -r * 1.08, r * 2.0, r * 2.16, 4);
        c.strokeStyle = pal.edge;
        c.lineWidth = 2;
        c.stroke();

        for (const sy of [-r * 0.52, r * 0.52]) {
            c.fillStyle = pal.gunDark;
            c.fillRect(r * 0.55, sy - 2.8, gun.barrel.len, 5.6);
            c.fillStyle = pal.gunLight;
            c.fillRect(r * 0.55, sy - 2.8, gun.barrel.len * 0.7, 1.8);
            c.fillStyle = gun.color;
            c.fillRect(r * 0.55 + gun.barrel.len - 2.5, sy - 3.3, 2.5, 6.6);
        }

        c.fillStyle = pal.edge;
        c.beginPath();
        c.arc(-r * 0.12, 0, r * 0.25, 0, TAU);
        c.fill();
        return;
    }

    if (gunId === 'ricochet') {
        c.beginPath();
        c.arc(0, 0, r * 0.92, 0, TAU);
        c.fillStyle = pal.turret;
        c.fill();
        drawPaintFill(c, paintBoundsX, paintBoundsY, paintBoundsW, paintBoundsH, paintImg);
        c.beginPath();
        c.arc(0, 0, r * 0.92, 0, TAU);
        c.strokeStyle = pal.edge;
        c.lineWidth = 2;
        c.stroke();

        c.fillStyle = pal.gunDark;
        c.fillRect(r * 0.55, -4.5, gun.barrel.len * 0.52, 9);
        c.fillStyle = gun.color;
        c.fillRect(r * 0.55 + gun.barrel.len * 0.52 - 2.5, -5.5, 2.5, 11);

        c.fillStyle = '#1c242b';
        rrect(c, -r * 1.18, -r * 0.58, r * 0.44, r * 1.16, 2);
        c.fill();
        c.strokeStyle = gun.color;
        c.lineWidth = 1.2;
        c.stroke();
        for (const iy of [-r * 0.3, 0, r * 0.3]) {
            c.fillStyle = gun.color;
            c.fillRect(-r * 1.08, iy - 1.2, r * 0.24, 2.4);
        }

        c.fillStyle = pal.light;
        c.globalAlpha = 0.35;
        c.beginPath();
        c.arc(r * 0.05, 0, r * 0.38, 0, TAU);
        c.fill();
        c.globalAlpha = 1;
        return;
    }

    if (gunId === 'hammer') {
        const shortLen = gun.barrel.len * 0.62;
        c.fillStyle = pal.gunDark;
        c.fillRect(r * 0.5, -5.5, shortLen, 11);
        c.fillStyle = pal.gunLight;
        c.fillRect(r * 0.5, -5.5, shortLen * 0.7, 3);
        c.fillStyle = gun.color;
        c.fillRect(r * 0.5 + shortLen - 2, -6, 2.5, 12);

        c.beginPath();
        rrect(c, -r * 0.88, -r * 0.78, r * 1.68, r * 1.56, 3);
        c.fillStyle = pal.turret;
        c.fill();
        drawPaintFill(c, -r * 0.88, -r * 0.78, r * 1.68, r * 1.56, paintImg);
        rrect(c, -r * 0.88, -r * 0.78, r * 1.68, r * 1.56, 3);
        c.strokeStyle = pal.edge;
        c.lineWidth = 2;
        c.stroke();
        return;
    }

    if (gunId === 'freeze') {
        c.beginPath();
        rrect(c, -r * 0.95, -r * 0.75, r * 1.75, r * 1.5, 5);
        c.fillStyle = pal.turret;
        c.fill();
        drawPaintFill(c, paintBoundsX, paintBoundsY, paintBoundsW, paintBoundsH, paintImg);
        rrect(c, -r * 0.95, -r * 0.75, r * 1.75, r * 1.5, 5);
        c.strokeStyle = pal.edge;
        c.lineWidth = 2;
        c.stroke();

        c.fillStyle = pal.gunDark;
        c.beginPath();
        c.moveTo(r * 0.5, -3.5);
        c.lineTo(r * 0.5 + gun.barrel.len * 0.75, -6.5);
        c.lineTo(r * 0.5 + gun.barrel.len * 0.75, 6.5);
        c.lineTo(r * 0.5, 3.5);
        c.closePath();
        c.fill();
        c.fillStyle = gun.color;
        c.fillRect(r * 0.5 + gun.barrel.len * 0.75 - 2, -6.5, 2.5, 13);

        c.save();
        c.translate(-r * 0.22, 0);
        c.fillStyle = gun.color;
        for (let i = 0; i < 4; i++) {
            c.rotate(Math.PI / 2);
            c.fillRect(-1.5, 0, 3, r * 0.55);
        }
        c.restore();
        return;
    }

    if (gunId === 'firebird') {
        c.beginPath();
        c.moveTo(r * 0.95, -r * 0.52);
        c.lineTo(r * 0.95, r * 0.52);
        c.lineTo(-r * 0.88, r * 0.84);
        c.lineTo(-r * 1.05, r * 0.54);
        c.lineTo(-r * 1.05, -r * 0.54);
        c.lineTo(-r * 0.88, -r * 0.84);
        c.closePath();
        c.fillStyle = pal.turret;
        c.fill();
        drawPaintFill(c, paintBoundsX, paintBoundsY, paintBoundsW, paintBoundsH, paintImg);

        c.beginPath();
        c.moveTo(r * 0.95, -r * 0.52);
        c.lineTo(r * 0.95, r * 0.52);
        c.lineTo(-r * 0.88, r * 0.84);
        c.lineTo(-r * 1.05, r * 0.54);
        c.lineTo(-r * 1.05, -r * 0.54);
        c.lineTo(-r * 0.88, -r * 0.84);
        c.closePath();
        c.strokeStyle = pal.edge;
        c.lineWidth = 2;
        c.stroke();

        c.fillStyle = pal.gunDark;
        c.beginPath();
        c.moveTo(r * 0.4, -3.5);
        c.lineTo(r * 0.4 + gun.barrel.len * 0.72, -5.2);
        c.lineTo(r * 0.4 + gun.barrel.len, -7.2);
        c.lineTo(r * 0.4 + gun.barrel.len, 7.2);
        c.lineTo(r * 0.4 + gun.barrel.len * 0.72, 5.2);
        c.lineTo(r * 0.4, 3.5);
        c.closePath();
        c.fill();
        c.fillStyle = gun.color;
        c.fillRect(r * 0.4 + gun.barrel.len - 2.5, -7.2, 2.5, 14.4);
        return;
    }

    if (gunId === 'isida') {
        c.beginPath();
        c.moveTo(r * 0.72, -r * 0.68);
        c.quadraticCurveTo(r * 0.15, -r * 0.92, -r * 0.55, -r * 0.72);
        c.quadraticCurveTo(-r * 1.08, -r * 0.45, -r * 1.08, 0);
        c.quadraticCurveTo(-r * 1.08, r * 0.45, -r * 0.55, r * 0.72);
        c.quadraticCurveTo(r * 0.15, r * 0.92, r * 0.72, r * 0.68);
        c.closePath();
        c.fillStyle = pal.turret;
        c.fill();
        drawPaintFill(c, paintBoundsX, paintBoundsY, paintBoundsW, paintBoundsH, paintImg);

        c.beginPath();
        c.moveTo(r * 0.72, -r * 0.68);
        c.quadraticCurveTo(r * 0.15, -r * 0.92, -r * 0.55, -r * 0.72);
        c.quadraticCurveTo(-r * 1.08, -r * 0.45, -r * 1.08, 0);
        c.quadraticCurveTo(-r * 1.08, r * 0.45, -r * 0.55, r * 0.72);
        c.quadraticCurveTo(r * 0.15, r * 0.92, r * 0.72, r * 0.68);
        c.closePath();
        c.strokeStyle = pal.edge;
        c.lineWidth = 2;
        c.stroke();

        for (const sy of [-r * 0.46, r * 0.46]) {
            c.fillStyle = pal.gunDark;
            c.beginPath();
            c.moveTo(r * 0.2, sy - 4);
            c.lineTo(r * 0.2 + gun.barrel.len * 0.92, sy - 2.6);
            c.lineTo(r * 0.2 + gun.barrel.len * 0.92, sy + 2.6);
            c.lineTo(r * 0.2, sy + 4);
            c.closePath();
            c.fill();
            c.fillStyle = gun.color;
            c.fillRect(r * 0.2 + gun.barrel.len * 0.82, sy - 2.3, 3, 4.6);
        }

        if (showIdleOrb) {
            const orbX = r * 0.2 + gun.barrel.len * 0.85;
            c.save();
            c.shadowBlur = 10;
            c.shadowColor = '#ffffff';
            c.fillStyle = '#ffffff';
            c.beginPath();
            c.arc(orbX, 0, 4.2, 0, TAU);
            c.fill();
            c.restore();
        }
        return;
    }

    c.beginPath();
    c.arc(0, 0, r, 0, TAU);
    c.fillStyle = pal.turret;
    c.fill();
    drawPaintFill(c, paintBoundsX, paintBoundsY, paintBoundsW, paintBoundsH, paintImg);
}

export function drawAimLockOn(c, t) {
    const pad = t.r + 7;
    const x0 = t.x - pad;
    const y0 = t.y - pad;
    const size = pad * 2;
    const corner = Math.min(8, size * 0.28);

    c.save();
    c.strokeStyle = '#ff6b6b';
    c.lineWidth = 2;
    c.beginPath();

    c.moveTo(x0, y0 + corner);
    c.lineTo(x0, y0);
    c.lineTo(x0 + corner, y0);

    c.moveTo(x0 + size - corner, y0);
    c.lineTo(x0 + size, y0);
    c.lineTo(x0 + size, y0 + corner);

    c.moveTo(x0 + size, y0 + size - corner);
    c.lineTo(x0 + size, y0 + size);
    c.lineTo(x0 + size - corner, y0 + size);

    c.moveTo(x0 + corner, y0 + size);
    c.lineTo(x0, y0 + size);
    c.lineTo(x0, y0 + size - corner);

    c.stroke();
    c.restore();
}

export function drawTeamMarkerDot(c, t, pal) {
    const isDm = G.mode === 'dm';
    const isFriendly = !isDm && (t.team === 'player' || t.team === 'ally');
    c.save();
    c.translate(t.x, t.y - t.hull.h / 2 - 9);
    c.fillStyle = pal.teamTag;
    c.beginPath();
    if (isDm || isFriendly) {
        c.arc(0, 0, 3.2, 0, TAU);
    } else {
        c.moveTo(0, 3.6);
        c.lineTo(-3.6, -2.6);
        c.lineTo(3.6, -2.6);
        c.closePath();
    }
    c.fill();
    c.restore();
}

export function drawTank(c, t) {
    const hull = t.hull,
        gun = t.gun;
    const isDm = G.mode === 'dm';
    const isFriendly = !isDm && (t.team === 'player' || t.team === 'ally');
    const isPlayerTank = t === G.player;
    const activePaint = isPlayerTank ? paintImage : null;
    const pal = getTankPalette(t, hull);
    const r = hull.turretR;

    let alpha = 1;
    if (t.spawnTimer > 0) {
        alpha = 1 - (t.spawnTimer / 1.0);
        if (Math.floor(t.spawnTimer * 12) % 2 === 0) alpha = 0.3;
    }
    if (t.dead) alpha = Math.max(0, t.deathTimer / 0.5);

    c.save();
    c.globalAlpha = alpha;
    c.translate(t.x, t.y);

    c.save();
    c.rotate(t.angle);

    c.save();
    c.translate(2.5, 4);
    traceHullShape(c, hull, t.hullId);
    c.fillStyle = 'rgba(0,0,0,.25)';
    c.fill();
    c.restore();

    drawTracksAssembly(c, hull, pal, t.hullId);

    traceHullShape(c, hull, t.hullId);
    c.fillStyle = pal.body;
    c.fill();
    if (activePaint) {
        drawPaintFill(c, -hull.w / 2 - 2, -hull.h / 2 - 2, hull.w + 4, hull.h + 4, activePaint);
    }

    drawHullDetails(c, hull, pal, t.hullId, pal.teamTag);

    traceHullShape(c, hull, t.hullId);
    c.strokeStyle = pal.edge;
    c.lineWidth = 2;
    c.stroke();

    c.restore();

    const offX = hull.turretOffsetX || 0;
    const showIdleOrb = Boolean(t.gunId === 'isida' && t.alive && !t.dead && t._isidaIdleOrb);
    c.save();
    c.rotate(t.angle);
    c.translate(offX, 0);
    c.rotate(t.turretAngle - t.angle);
    drawTurretAndGun(c, t.gunId, gun, pal, r, Boolean(t.isCharging), showIdleOrb, activePaint);
    c.restore();
    c.restore();

    if (t.alive && !t.dead) {
        const hudScale = getHudScale();
        const showHpBar = isPlayerTank || isFriendly;
        const bw = Math.max(36, hull.w) * hudScale;
        const hpH = 5 * hudScale;
        const hpRad = Math.min(2.5, hpH * 0.5);
        const bx = t.x - bw * 0.5;
        const topBaseY = t.y - hull.h * 0.5 - 17 * hudScale;
        const teamColor = isFriendly ? pal.teamTag : '#d42222';

        // Имя союзников (над ХП) и врагов (без полосок ХП и орудия)
        if (!isPlayerTank) {
            if (!t.name) {
                t.name = isFriendly ? pickRandomName(ALLY_NAMES, 'Ally') : pickRandomName(ENEMY_NAMES, 'Enemy');
            }
            const nameY = showHpBar ? (topBaseY - 7 * hudScale) : topBaseY;
            const fontSize = Math.max(9, Math.round(16 * hudScale));
            c.save();
            c.font = `600 ${fontSize}px sans-serif`;
            c.textAlign = 'center';
            c.textBaseline = 'bottom';
            c.lineWidth = Math.max(1.5, 3 * hudScale);
            c.strokeStyle = 'rgba(0, 0, 0, 0.8)';
            c.strokeText(t.name, t.x, nameY);
            c.fillStyle = teamColor;
            c.fillText(t.name, t.x, nameY);
            c.restore();
        }

        // Полоска ХП — всегда у себя и у союзников в цвет команды; у врагов скрыта
        if (showHpBar) {
            c.save();
            c.fillStyle = 'rgba(0,0,0,.65)';
            rrect(c, bx, topBaseY, bw, hpH, hpRad);
            c.fill();

            c.fillStyle = teamColor;
            rrect(c, bx, topBaseY, bw * clamp(t.hp / Math.max(1, t.maxHp), 0, 1), hpH, hpRad);
            c.fill();

            c.lineWidth = Math.max(1, 1.5 * hudScale);
            c.strokeStyle = 'rgba(0, 0, 0, 0.8)';
            rrect(c, bx, topBaseY, bw, hpH, hpRad);
            c.stroke();
            c.restore();
        }

        // Полоска орудия / патронов — всегда только у игрока
        if (isPlayerTank) {
            drawTankReloadBar(c, t, topBaseY + hpH + 2 * hudScale);
        }
    }
}