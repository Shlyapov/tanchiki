import { GAME_CONFIG } from './config.js';
import { clamp, TAU, angleDiff } from './utils.js';
import { propBlocksPoint, pointOutsideBoundary, hasLOS, toLocalProp, applyProjectileHullImpact, applyGunRecoil } from './physics.js';
import { G, K, mouse } from './game.js';
import { soundManager } from './audio/soundManager.js';

export function isFreeForAll() {
    return G.mode === 'dm';
}

export function isSameTeam(a, b) {
    if (!a || !b) return false;
    if (isFreeForAll()) {
        return typeof a === 'object' && typeof b === 'object' && a === b;
    }
    const aFriendly = (a === 'player' || a === 'ally' || (typeof a === 'object' && (a.team === 'player' || a.team === 'ally')));
    const bFriendly = (b === 'player' || b === 'ally' || (typeof b === 'object' && (b.team === 'player' || b.team === 'ally')));
    return aFriendly === bFriendly;
}

export function canDamageTank(attackerOrTeam, target) {
    if (!target || !target.alive || target.dead || target.spawnTimer > 0) return false;
    const source = (attackerOrTeam && attackerOrTeam.owner) ? attackerOrTeam.owner : attackerOrTeam;
    if (isFreeForAll()) {
        if (typeof source === 'object' && source && source === target) {
            return false;
        }
        return true;
    }
    const attackerTeam = (typeof source === 'object' && source) ? source.team : source;
    if (!attackerTeam) return true;
    return !isSameTeam(attackerTeam, target.team);
}

export function lineIntersectsProp(x1, y1, x2, y2, p) {
    if (!p) return false;
    const blocks = (p.blocksVision !== undefined) ? p.blocksVision : (p.blocksBullets !== undefined ? p.blocksBullets : true);
    if (!blocks) return false;

    const steps = Math.max(2, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 8));
    for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const px = x1 + (x2 - x1) * t;
        const py = y1 + (y2 - y1) * t;
        if (propBlocksPoint(px, py, p, 0)) return true;
    }
    return false;
}

export function lineIntersectsSegmentProps(x1, y1, x2, y2, props) {
    for (const p of props) {
        if (!p || !p.blocksBullets) continue;
        if (lineIntersectsProp(x1, y1, x2, y2, p)) return true;
    }
    return false;
}

export function hasMapLineOfSight(x1, y1, x2, y2) {
    if (typeof hasLOS === 'function') {
        const res = hasLOS(x1, y1, x2, y2);
        if (typeof res === 'boolean') return res;
    }
    const props = (G.map && Array.isArray(G.map.props)) ? G.map.props : [];
    for (const p of props) {
        if (lineIntersectsProp(x1, y1, x2, y2, p)) return false;
    }
    return true;
}

export function getAimedEnemyTarget(shooter) {
    if (!shooter || !shooter.alive || shooter.dead) return null;

    const enemies = isFreeForAll()
        ? [G.player, ...(G.bots || []), ...(G.allies || [])].filter(t => t && t !== shooter)
        : ((shooter.team === 'bot') ? [G.player, ...(G.allies || [])] : (G.bots || []));

    const aimAngle = shooter.turretAngle;
    const cosA = Math.cos(aimAngle);
    const sinA = Math.sin(aimAngle);
    const maxDist = (shooter.gun && shooter.gun.range) ? shooter.gun.range : 900;

    let best = null;
    let bestScore = Infinity;

    for (const enemy of enemies) {
        if (!enemy || !enemy.alive || enemy.dead || enemy.spawnTimer > 0) continue;

        const dx = enemy.x - shooter.x;
        const dy = enemy.y - shooter.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= 1 || dist > maxDist + enemy.r) continue;

        const proj = dx * cosA + dy * sinA;
        if (proj <= 0) continue;

        const perp = Math.abs(-dx * sinA + dy * cosA);
        const hitPad = Math.max(10, enemy.r * 0.85);
        if (perp > hitPad) continue;

        if (!hasMapLineOfSight(shooter.x, shooter.y, enemy.x, enemy.y)) continue;

        const score = perp * 2.5 + dist * 0.15;
        if (score < bestScore) {
            bestScore = score;
            best = enemy;
        }
    }

    return best;
}

function getWorldVolumeScale(x, y, maxDist = 2400, minScale = 0.003) {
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

function playWorldSound(soundId, x, y, maxDist = 1250, rate = undefined) {
    const vol = getWorldVolumeScale(x, y, maxDist);
    if (vol <= 0) return;
    soundManager.play(soundId, { volumeScale: vol, rate });
}

function getShotSoundId(gunId, gun) {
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

function getHitSoundId(gunId, gun) {
    const id = gunId || (gun && gun.id) || '';
    if (id === 'thunder') return 'thunder_hit';
    if (id === 'smokey') return 'smokey_hit';
    if (id === 'ricochet') return 'ricochet_hit';
    if (id === 'twins') return null;
    return 'default_hit';
}
export function spawnSolidCircle(x, y, color, startR = 4, endR = 18, life = 0.16) {
    G.particles.push({
        kind: 'solidCircle',
        x,
        y,
        vx: 0,
        vy: 0,
        startR,
        endR,
        size: startR,
        life,
        maxLife: life,
        color,
        alphaScale: 0.72
    });
}

export function spawnFadeCircle(x, y, color, radius = 6, life = 0.16) {
    G.particles.push({
        kind: 'fadeCircle',
        x,
        y,
        vx: 0,
        vy: 0,
        size: radius,
        life,
        maxLife: life,
        color
    });
}

export function spawnPenetrationSparks(x, y, color, dirX, dirY, count = 10) {
    const baseAngle = Math.atan2(dirY, dirX);
    for (let i = 0; i < count; i++) {
        const spreadAngle = baseAngle + (Math.random() - 0.5) * 0.65;
        const speed = 160 + Math.random() * 240;
        const life = 0.16 + Math.random() * 0.14;
        G.particles.push({
            kind: 'spark',
            x: x + dirX * (2 + Math.random() * 6),
            y: y + dirY * (2 + Math.random() * 6),
            vx: Math.cos(spreadAngle) * speed,
            vy: Math.sin(spreadAngle) * speed,
            life,
            maxLife: life,
            color,
            size: 2 + Math.random() * 2
        });
    }
}

export function spawnHealPlus(t) {
    if (!t) return;
    const life = 0.36;
    G.particles.push({
        kind: 'plus',
        x: t.x + (Math.random() - 0.5) * (t.r || 20) * 1.0,
        y: t.y + (Math.random() - 0.5) * (t.r || 20) * 0.6,
        vx: (Math.random() - 0.5) * 16,
        vy: -28 - Math.random() * 16,
        life,
        maxLife: life,
        color: '#7cf59b',
        size: 3.4 + Math.random() * 1.4
    });
}

export function spawnTurretHitParticles(b, target, hitX, hitY, opts = {}) {
    const gunId = (b.owner && b.owner.gunId) ? b.owner.gunId : null;
    const color = b.color || '#ffffff';
    const scale = opts.isProp ? 0.85 : 1;

    if (b.isFlame || b.isFreeze) {
        for (let k = 0; k < 4; k++) {
            const a = Math.random() * TAU;
            const sp = Math.random() * 80 * scale;
            G.particles.push({
                x: hitX,
                y: hitY,
                vx: Math.cos(a) * sp,
                vy: Math.sin(a) * sp,
                life: 0.18 + Math.random() * 0.15,
                maxLife: 0.35,
                color,
                size: 2 + Math.random() * 2.5,
                alphaScale: 0.35
            });
        }
        return;
    }

    switch (gunId) {
        case 'smokey':
            spawnSolidCircle(hitX, hitY, color, 15 * scale, 25 * scale, 0.3);
            break;
        case 'twins':
            spawnFadeCircle(hitX, hitY, color, Math.max(4.5, (b.r || 5.5) * 1.1) * scale, 0.15);
            break;
        case 'ricochet':
            explode(hitX, hitY, color, Math.max(4, Math.round(7 * scale)), 110 * scale);
            break;
        case 'thunder':
            spawnSolidCircle(hitX, hitY, color, 50 * scale, 60 * scale, 0.3);
            explode(hitX, hitY, color, Math.max(5, Math.round(7 * scale)), 110 * scale);
            break;
        case 'hammer':
            explode(hitX, hitY, color, 3, 60 * scale);
            break;
        case 'railgun': {
            const spd = Math.hypot(b.vx || 0, b.vy || 0) || 1;
            spawnPenetrationSparks(hitX, hitY, color, (b.vx || 0) / spd, (b.vy || 0) / spd, Math.max(6, Math.round(10 * scale)));
            break;
        }
        default:
            explode(hitX, hitY, color, Math.max(5, Math.round(8 * scale)), 120 * scale);
            break;
    }
}

export function healTank(t, amount, fromVampirism = false) {
    if (!t || !t.alive || t.dead || t.spawnTimer > 0 || amount <= 0) return;
    const before = t.hp;
    t.hp = Math.min(t.maxHp, t.hp + amount);
    if (t.hp > before) {
        const chance = fromVampirism ? 0.25 : 0.2;
        if (Math.random() < chance) {
            if (fromVampirism || (t.gun && t.gun.isIsida)) {
                spawnHealPlus(t);
            } else {
                G.particles.push({
                    x: t.x + (Math.random() - 0.5) * t.r,
                    y: t.y + (Math.random() - 0.5) * t.r,
                    vx: (Math.random() - 0.5) * 30,
                    vy: -25 - Math.random() * 25,
                    life: 0.32,
                    maxLife: 0.32,
                    color: '#7cf59b',
                    size: 2.5
                });
            }
        }
    }
}

export function isIsidaTargetStillValid(t, cand, kind) {
    if (!cand || cand === t || !cand.alive || cand.dead || cand.spawnTimer > 0) return false;
    const g = t.gun;
    const range = g.range || 180;
    const cone = (g.beamCone || 0.42) * 1.15;
    const dx = cand.x - t.x;
    const dy = cand.y - t.y;
    const dist = Math.hypot(dx, dy);

    if (dist > range + cand.r) return false;
    if (kind === 'heal' && (!isSameTeam(t, cand) || cand.hp >= cand.maxHp)) return false;
    if (kind === 'drain' && !canDamageTank(t, cand)) return false;

    const ang = Math.atan2(dy, dx);
    if (angleDiff(t.turretAngle, ang) > cone) return false;
    return hasMapLineOfSight(t.x, t.y, cand.x, cand.y);
}

export function findIsidaTarget(t) {
    const g = t.gun;
    const range = g.range || 180;
    const cone = g.beamCone || 0.42;
    const isFriendlyTeam = !isFreeForAll() && (t.team === 'player' || t.team === 'ally');
    const alliesList = isFriendlyTeam
        ? [...new Set([G.player, ...(G.allies || [])].filter(Boolean))]
        : [];
    const enemiesList = isFreeForAll()
        ? [G.player, ...(G.bots || []), ...(G.allies || [])].filter(x => x && x !== t)
        : (isFriendlyTeam ? (G.bots || []) : [G.player, ...(G.allies || [])]);

    if (t._isidaLockedTarget && isIsidaTargetStillValid(t, t._isidaLockedTarget, t._isidaLockedKind)) {
        return { tank: t._isidaLockedTarget, kind: t._isidaLockedKind };
    }
    t._isidaLockedTarget = null;
    t._isidaLockedKind = null;

    let best = null;
    let bestScore = Infinity;

    for (const cand of alliesList) {
        if (!cand || cand === t || !cand.alive || cand.dead || cand.spawnTimer > 0) continue;
        if (!isSameTeam(t, cand)) continue;
        if (cand.hp >= cand.maxHp) continue;
        const dx = cand.x - t.x,
            dy = cand.y - t.y;
        const dist = Math.hypot(dx, dy);
        if (dist > range + cand.r) continue;
        const ang = Math.atan2(dy, dx);
        const diff = angleDiff(t.turretAngle, ang);
        if (diff <= cone && hasMapLineOfSight(t.x, t.y, cand.x, cand.y)) {
            const score = dist + diff * 140;
            if (score < bestScore) {
                bestScore = score;
                best = { tank: cand, kind: 'heal' };
            }
        }
    }

    if (best) {
        t._isidaLockedTarget = best.tank;
        t._isidaLockedKind = best.kind;
        return best;
    }

    for (const cand of enemiesList) {
        if (!canDamageTank(t, cand)) continue;
        const dx = cand.x - t.x,
            dy = cand.y - t.y;
        const dist = Math.hypot(dx, dy);
        if (dist > range + cand.r) continue;
        const ang = Math.atan2(dy, dx);
        const diff = angleDiff(t.turretAngle, ang);
        if (diff <= cone && hasMapLineOfSight(t.x, t.y, cand.x, cand.y)) {
            const score = dist + diff * 160;
            if (score < bestScore) {
                bestScore = score;
                best = { tank: cand, kind: 'drain' };
            }
        }
    }

    if (best) {
        t._isidaLockedTarget = best.tank;
        t._isidaLockedKind = best.kind;
    }

    return best;
}

export function updateIsida(t, dt) {
    const g = t.gun;
    if (!t._uid) {
        t._uid = `${t.team || 't'}_${Math.random().toString(36).slice(2, 8)}`;
    }
    const loopKey = `isida_loop_${t._uid}`;
    const activeInput = (t === G.player)
        ? Boolean(K['Space'] || K['KeyF'] || (mouse && mouse.down))
        : Boolean(t._isidaFiring);

    if (!activeInput) {
        t._isidaFiring = false;
        t._isidaLockedTarget = null;
        t._isidaLockedKind = null;
        t._isidaIdleOrb = null;
        t._isidaVisual = null; // <--- ДОБАВИТЬ ЭТО
        soundManager.stopLoop(loopKey);
        if (t === G.player) soundManager.stopLoop('isida_loop');
        return;
    }

    if (t !== G.player) {
        t._isidaFiring = false;
    }

    const r = t.hull.turretR;
    const offX = t.hull.turretOffsetX || 0;
    const anchorX = t.x + Math.cos(t.angle) * offX;
    const anchorY = t.y + Math.sin(t.angle) * offX;
    const tipDist = r * 0.2 + g.barrel.len * 0.85;
    const mx = anchorX + Math.cos(t.turretAngle) * tipDist;
    const my = anchorY + Math.sin(t.turretAngle) * tipDist;

    const vol = getWorldVolumeScale(mx, my, 1250);
    if (vol > 0) {
        soundManager.playLoop(loopKey, { soundId: 'isida_loop', volumeScale: vol });
    } else {
        soundManager.stopLoop(loopKey);
    }

    const found = findIsidaTarget(t);

    if (!found) {
        t._isidaIdleOrb = { x: mx, y: my, r: 4.2 };
        t._isidaVisual = null;
        return;
    }

    t._isidaIdleOrb = null;
    const target = found.tank;
    const isHeal = (found.kind === 'heal');
    const stepDt = Math.min(dt, g.tickRate || 0.08);

    if (isHeal) {
        healTank(target, (g.healPerSec || 36) * stepDt, false);
        if (Math.random() < 0.22) spawnHealPlus(target);
    } else {
        const prevHp = target.hp;
        const dmg = (g.dps || 46) * stepDt;
        damageTank(target, dmg, t);
        const actualDealt = Math.max(0, prevHp - target.hp);
        const leechAmt = actualDealt * (g.leechRatio ?? 0.5);
        healTank(t, leechAmt, true);
    }

    const dx = target.x - mx;
    const dy = target.y - my;
    const dist = Math.hypot(dx, dy);

    // Вычисляем конечную точку с привязкой к краю танка
    const maxBeamLen = g.range || 180;
    const targetR = target.r || 24;
    const dirX = dist > 0 ? dx / dist : 1;
    const dirY = dist > 0 ? dy / dist : 0;
    
    // Сдвигаем точку к центру танка на его радиус (0.8 для небольшого нахлеста)
    const clampedDist = Math.min(dist, maxBeamLen + targetR);
    const endX = mx + dirX * clampedDist;
    const endY = my + dirY * clampedDist;

    const beamColor = isHeal ? '#7cf59b' : '#ff4d4d';

    t._isidaVisual = { startX: mx, startY: my, endX, endY, color: beamColor };

    G.beams.push({
        x1: mx, y1: my, x2: endX, y2: endY,
        life: 0.01, maxLife: 0.04,
        color: beamColor, isIsida: true, kind: found.kind
    });
}

export function stopTankStreamLoops(t) {
    if (!t) return;
    if (t._uid) {
        soundManager.stopLoop(`freeze_loop_${t._uid}`);
        soundManager.stopLoop(`flame_loop_${t._uid}`);
        soundManager.stopLoop(`isida_loop_${t._uid}`);
    }
    if (t === G.player) {
        soundManager.stopLoop('freeze_loop');
        soundManager.stopLoop('flame_loop');
        soundManager.stopLoop('isida_loop');
    }
}

export function updateTankWeapons(t, dt) {
    if (!t || !t.alive || t.dead || t.spawnTimer > 0) {
        if (t) {
            stopTankStreamLoops(t);
            t.chargeTime = 0;
            t.chargeDuration = 0;
            t.isCharging = false;
            t._isidaFiring = false;
            t._isidaLockedTarget = null;
            t._isidaLockedKind = null;
            t._isidaIdleOrb = null;
            t._isidaVisual = null;
        }
        return;
    }

    if (typeof t._streamFireTimer === 'number' && t._streamFireTimer > 0) {
        t._streamFireTimer = Math.max(0, t._streamFireTimer - dt);
    }

    const g = t.gun;
    t.cooldown = Math.max(0, (t.cooldown || 0) - dt);

    if (g && g.clipSize) {
        if (t.clipReloadTimer > 0) {
            t.clipReloadTimer = Math.max(0, t.clipReloadTimer - dt);
            if (t.clipReloadTimer <= 0) {
                t.ammo = g.clipSize;
                t.cooldown = 0;
            }
        } else if (t.ammo <= 0) {
            t.ammo = g.clipSize;
        }
    }

    if (g && (g.isFreeze || g.isFlame || g.id === 'freeze' || g.id === 'firebird')) {
        if (!t._uid) {
            t._uid = `${t.team || 't'}_${Math.random().toString(36).slice(2, 8)}`;
        }
        const baseLoopId = (g.isFreeze || g.id === 'freeze') ? 'freeze_loop' : 'flame_loop';
        const loopKey = `${baseLoopId}_${t._uid}`;
        const firingNow = (t === G.player)
            ? Boolean(K['Space'] || K['KeyF'] || (mouse && mouse.down))
            : Boolean((t._streamFireTimer || 0) > 0);

        if (firingNow) {
            const rawVol = getWorldVolumeScale(t.x, t.y, 900);
            const z = (G && G.cam && typeof G.cam.zoom === 'number' && G.cam.zoom > 0) ? G.cam.zoom : 1;
            const zoomFactor = clamp(Math.pow(z, 1.2) * 0.75, 0.18, 1.25);
            const vol = (t === G.player) ? Math.max(0.08 * zoomFactor, rawVol) : rawVol;
            if (vol > 0) {
                soundManager.playLoop(loopKey, { soundId: baseLoopId, volumeScale: vol });
            } else {
                soundManager.stopLoop(loopKey);
            }
        } else {
            soundManager.stopLoop(loopKey);
        }
    }

    if (g && g.isIsida) {
        updateIsida(t, dt);
        return;
    }

    if (t.isCharging) {
        t.chargeTime = Math.min(t.chargeDuration || 0.45, (t.chargeTime || 0) + dt);
        if (Math.random() < 0.7) {
            // ДОБАВЛЯЕМ РАСЧЕТ ЦЕНТРА БАШНИ
            const offX = t.hull.turretOffsetX || 0;
            const tx = t.x + Math.cos(t.angle) * offX;
            const ty = t.y + Math.sin(t.angle) * offX;

            const mx = tx + Math.cos(t.turretAngle) * (t.hull.turretR * 1.1 + g.barrel.len);
            const my = ty + Math.sin(t.turretAngle) * (t.hull.turretR * 1.1 + g.barrel.len);
            G.particles.push({
                x: mx + (Math.random() - 0.5) * 1,
                y: my + (Math.random() - 0.5) * 1,
                vx: -Math.cos(t.turretAngle) * 1,
                vy: -Math.sin(t.turretAngle) * 1,
                life: 0.2,
                maxLife: 0.5,
                color: g.color,
                size: clamp((5 * Math.random()), 0.1, 5)
            });
        }

        if (t.chargeTime >= (t.chargeDuration || 0.45)) {
            t.isCharging = false;
            t.chargeTime = 0;
            t.chargeDuration = 0;
            t.cooldown = g.reload;
            fireRailgunBeam(t);
        }
    }
}

export function fire(t) {
    if (!t || !t.alive || t.dead || t.spawnTimer > 0) return;
    const g = t.gun;
    if (g.isIsida) {
        t._isidaFiring = true;
        return;
    }

    if (g.clipSize && (t.clipReloadTimer || 0) > 0) return;
    if (t.cooldown > 0 || t.isCharging) return;

    if (g.clipSize) {
        if (typeof t.ammo !== 'number') t.ammo = g.clipSize;
        t.ammo -= 1;
        if (t.ammo <= 0) {
            t.ammo = 0;
            t.clipReloadTimer = g.clipReload || 2.2;
            t.cooldown = t.clipReloadTimer;
        } else {
            t.cooldown = g.reload;
        }
    } else {
        t.cooldown = g.reload;
    }

    if (g.isFlame || g.isFreeze) {
        t._streamFireTimer = 0.14;
    }

    if (g.isHitscan && (g.chargeTime || 0) > 0) {
        t.isCharging = true;
        t.chargeTime = 0;
        t.chargeDuration = g.chargeTime;
        if (typeof playWorldSound === 'function') {
            playWorldSound('railgun_shot', t.x, t.y, 1500);
        }

        return;
    }


    if (g.recoil > 0) {
        const force = g.recoil * 10.0;
        applyGunRecoil(t, t.turretAngle, force, 0.85);
    }

    if (!g.isFreeze && !g.isFlame) {
        const shotId = getShotSoundId(t.gunId || (g && g.id), g);
        playWorldSound(shotId, t.x, t.y, 1500);
    }


    if (g.isHitscan) {
        fireRailgunBeam(t);
        return;
    }

    const pellets = g.pellets || 1;
    
    // ДОБАВЛЯЕМ РАСЧЕТ ЦЕНТРА БАШНИ
    const offX = t.hull.turretOffsetX || 0;
    const tx = t.x + Math.cos(t.angle) * offX;
    const ty = t.y + Math.sin(t.angle) * offX;

    const mx = tx + Math.cos(t.turretAngle) * (t.hull.turretR * 0.4 + g.barrel.len);
    const my = ty + Math.sin(t.turretAngle) * (t.hull.turretR * 0.4 + g.barrel.len);
    const baseSpeed = g.speed || 500;
    
    // ДОБАВЬ ВОТ ЭТУ СТРОКУ:
    const maxRange = g.range || 500; 
    
    for (let i = 0; i < pellets; i++) {
        const a = t.turretAngle + (Math.random() - 0.5) * 2 * (g.spread || 0);
        const spd = pellets > 1 ? baseSpeed * (0.9 + Math.random() * 0.2) : baseSpeed;
        const life = Math.max(0.08, maxRange / Math.max(1, spd));
        G.bullets.push({
            x: mx,
            y: my,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            r: g.shellR || 4,
            damage: g.damage,
            splash: g.splash || 0,
            team: t.team,
            color: g.color,
            life,
            maxRange,
            _traveled: 0,
            _graceDist: 28,
            bounces: g.bounces || 0,
            isFreeze: g.isFreeze,
            isFlame: g.isFlame,
            owner: t
        });
    }
}

export function fireRailgunBeam(t) {    
    const g = t.gun;
    let endDist = g.range;
    const cosA = Math.cos(t.turretAngle);
    const sinA = Math.sin(t.turretAngle);

    const offX = t.hull.turretOffsetX || 0;
    const tx = t.x + Math.cos(t.angle) * offX;
    const ty = t.y + Math.sin(t.angle) * offX;

    // СМЕЩАЕМ НАЧАЛО ЛУЧА К КОНЦУ СТВОЛА
    const muzzleDist = (g.barrel.len || 46) + (t.hull.turretR || 15);
    const mx = tx + cosA * muzzleDist;
    const my = ty + sinA * muzzleDist;

    const props = (G.map && Array.isArray(G.map.props)) ? G.map.props : [];
    for (let d = 12; d <= g.range; d += 8) {
        const px = mx + cosA * d; // <--- ТЕПЕРЬ ОТ MX
        const py = my + sinA * d; // <--- ТЕПЕРЬ ОТ MY
        // ...
    }

    const targetX = mx + cosA * endDist; // <--- ТЕПЕРЬ ОТ MX
    const targetY = my + sinA * endDist; // <--- ТЕПЕРЬ ОТ MY
    G.beams.push({ x1: mx, y1: my, x2: targetX, y2: targetY, life: 0.16, color: g.color }); // <--- tx, ty

    if (g.recoil > 0) {
        const force = g.recoil * 10.0;
        applyGunRecoil(t, t.turretAngle, force, 1.0);
    }

    const targets = isFreeForAll()
        ? [G.player, ...(G.bots || []), ...(G.allies || [])].filter(x => x && x !== t)
        : ((t.team === 'bot') ? [G.player, ...(G.allies || [])] : (G.bots || []));

    const hits = [];
    for (const target of targets) {
        if (!canDamageTank(t, target)) continue;
        const dx = target.x - tx, // <--- tx
            dy = target.y - ty;   // <--- ty
        const dot = dx * cosA + dy * sinA;
        if (dot > 0 && dot <= endDist + target.r) {
            const perp = Math.abs(-dx * sinA + dy * cosA);
            if (perp < target.r + 5 && !lineIntersectsSegmentProps(tx, ty, target.x, target.y, props)) { // <--- tx, ty
                hits.push({ target, dot });
            }
        }
    }

    hits.sort((a, b) => a.dot - b.dot);
    for (const { target } of hits) {
        applyRailKnockback(target, g, cosA, sinA);
        damageTank(target, g.damage, t);
        spawnPenetrationSparks(target.x, target.y, g.color, cosA, sinA, 12);
    }
}

export function applyBulletKnockback(t, b) {
    if (!t || !b || typeof t.vx !== 'number' || typeof t.vy !== 'number') return;

    if (b.isFreeze || b.isFlame || b.knockback === 0) return;

    const speed = Math.hypot(b.vx, b.vy) || 1;
    const dirX = b.vx / speed;
    const dirY = b.vy / speed;

    const baseForce = (typeof b.knockback === 'number')
        ? b.knockback * 0.55
        : (b.damage || 15) * 2.1;

    const impulse = clamp(baseForce, 20, 145);

    const perpX = -dirY;
    const perpY = dirX;
    const sideBias = ((t.hullTurnVel || 0) * 0.15) || 0.25;
    const hitX = typeof b.x === 'number' ? b.x : (t.x - dirX * 14 + perpX * sideBias * 14);
    const hitY = typeof b.y === 'number' ? b.y : (t.y - dirY * 14 + perpY * sideBias * 14);

    applyProjectileHullImpact(t, hitX, hitY, dirX * impulse, dirY * impulse, 1.2);
    t._knockbackTimer = 0.14;
}

export function applyRailKnockback(target, gun, cosA, sinA) {
    if (!target || typeof target.vx !== 'number' || typeof target.vy !== 'number') return;

    const dirX = (typeof cosA === 'number') ? cosA : Math.cos(target.turretAngle || 0);
    const dirY = (typeof sinA === 'number') ? sinA : Math.sin(target.turretAngle || 0);

    const baseForce = (gun && typeof gun.knockback === 'number')
        ? gun.knockback * 0.65
        : ((gun && gun.damage) ? gun.damage * 2.3 : 130);

    const impulse = clamp(baseForce, 32, 185);

    const perpX = -dirY;
    const perpY = dirX;
    const hitX = target.x - dirX * 16 + perpX * 8;
    const hitY = target.y - dirY * 16 + perpY * 8;

    applyProjectileHullImpact(target, hitX, hitY, dirX * impulse, dirY * impulse, 1.25);
    target._knockbackTimer = 0.17;
}

export function isBulletOutsideMap(b) {
    if (!G.map) return false;
    if (G.map.boundary && G.map.boundary.length >= 3) {
        return pointOutsideBoundary(b.x, b.y, G.map);
    }
    const w = G.map.w || 1200;
    const h = G.map.h || 1000;
    return b.x < -b.r || b.y < -b.r || b.x > w + b.r || b.y > h + b.r;
}

function rotateVec(vx, vy, ang) {
    if (!ang) return { x: vx, y: vy };
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    return {
        x: vx * cos - vy * sin,
        y: vx * sin + vy * cos
    };
}

function bounceSingleShape(b, shapeObj, originX, originY, angle) {
    if (shapeObj.shape === 'circle') {
        const r = shapeObj.r || ((shapeObj.w || 40) / 2);
        let nx = b.x - originX;
        let ny = b.y - originY;
        const len = Math.hypot(nx, ny) || 1;
        nx /= len;
        ny /= len;

        const minDist = r + b.r + 1;
        if (len < minDist) {
            b.x = originX + nx * minDist;
            b.y = originY + ny * minDist;
        }
        const dot = b.vx * nx + b.vy * ny;
        if (dot < 0) {
            b.vx -= 2 * dot * nx;
            b.vy -= 2 * dot * ny;
        }
        return;
    }

    const ang = angle || 0;
    const tempProp = { x: originX, y: originY, angle: ang };
    const hw = (shapeObj.w || 40) / 2;
    const hh = (shapeObj.h || 40) / 2;

    const locPos = toLocalProp(b.x, b.y, tempProp);
    const locVel = rotateVec(b.vx, b.vy, -ang);

    const cx = clamp(locPos.x, -hw, hw);
    const cy = clamp(locPos.y, -hh, hh);
    const dx = locPos.x - cx;
    const dy = locPos.y - cy;
    const dist = Math.hypot(dx, dy);

    let nx, ny;
    if (dist > 0.0001) {
        nx = dx / dist;
        ny = dy / dist;
        const push = (b.r + 1) - dist;
        if (push > 0) {
            locPos.x += nx * push;
            locPos.y += ny * push;
        }
    } else {
        const penX = hw - Math.abs(locPos.x);
        const penY = hh - Math.abs(locPos.y);
        if (penX < penY) {
            nx = locPos.x >= 0 ? 1 : -1;
            ny = 0;
            locPos.x = nx * (hw + b.r + 1);
        } else {
            nx = 0;
            ny = locPos.y >= 0 ? 1 : -1;
            locPos.y = ny * (hh + b.r + 1);
        }
    }

    const vn = locVel.x * nx + locVel.y * ny;
    if (vn < 0) {
        locVel.x -= 2 * vn * nx;
        locVel.y -= 2 * vn * ny;
    }

    const worldPos = rotateVec(locPos.x, locPos.y, ang);
    const worldVel = rotateVec(locVel.x, locVel.y, ang);
    b.x = originX + worldPos.x;
    b.y = originY + worldPos.y;
    b.vx = worldVel.x;
    b.vy = worldVel.y;
}

function bounceBulletOffProp(b, p) {
    b.bounces--;
    playWorldSound('ricochet_bounce', b.x, b.y, 1050);
    spawnTurretHitParticles(b, null, b.x, b.y, { isProp: true });

    if (p.shape === 'compound' && Array.isArray(p.parts) && p.parts.length > 0) {
        for (const part of p.parts) {
            const sub = {
                ...part,
                x: (p.x || 0) + (part.x || 0),
                y: (p.y || 0) + (part.y || 0),
                angle: (p.angle || 0) + (part.angle || 0)
            };
            if (propBlocksPoint(b.x, b.y, sub, b.r)) {
                bounceSingleShape(b, part, sub.x, sub.y, sub.angle);
                break;
            }
        }
    } else {
        bounceSingleShape(b, p, p.x || 0, p.y || 0, p.angle || 0);
    }
}

export function updateBullets(dt) {
    for (let i = G.bullets.length - 1; i >= 0; i--) {
        const b = G.bullets[i];
        const stepX = b.vx * dt;
        const stepY = b.vy * dt;
        b.x += stepX;
        b.y += stepY;
        b.life -= dt;

        const stepDist = Math.hypot(stepX, stepY);
        b._traveled = (b._traveled || 0) + stepDist;
        const inGrace = (b._graceDist || 0) > 0 && b._traveled <= b._graceDist;

        if (b.life <= 0) {
            G.bullets.splice(i, 1);
            continue;
        }

        if (b.isFlame || b.isFreeze) {
            if (b.maxRange && b._traveled >= b.maxRange) {
                G.bullets.splice(i, 1);
                continue;
            }
        }

        let dead = !inGrace && isBulletOutsideMap(b);
        if (dead) {
            spawnTurretHitParticles(b, null, b.x, b.y, { isProp: true });
        }

        if (!dead && !inGrace && G.map && Array.isArray(G.map.props)) {
            for (const p of G.map.props) {
                if (!p || !p.blocksBullets || p.isBorder) continue;

                const hit = propBlocksPoint(b.x, b.y, p, b.r);

                if (hit) {
                    if (b.bounces > 0) {
                        bounceBulletOffProp(b, p, dt);
                    } else {
                        damageProp(p, b.damage);
                        spawnTurretHitParticles(b, null, b.x, b.y, { isProp: true });
                        if (b.splash) splashDamage(b.x, b.y, b.splash, b.damage * 0.6, b.team, b.owner);
                        const hitId = getHitSoundId(b.owner?.gunId, b.owner?.gun);
                        if (hitId) playWorldSound(hitId, b.x, b.y, 1100);
                        dead = true;
                        break;
                    }
                }
            }
        }

                if (!dead) {
            const targets = [G.player, ...(G.allies || []), ...(G.bots || [])];
            for (const t of targets) {
                if (!t || !t.alive || t.dead || t.spawnTimer > 0) continue;
                // ЗАЩИТА ОТ САМОПОПАДАНИЯ: пуля не может задеть своего же владельца
                if (t === b.owner) continue; 

                const canDmg = canDamageTank(b, t);
                // Обычные пули не бьют союзников.
                if (!canDmg && !b.isFlame && !b.isFreeze) continue;

                if (Math.hypot(t.x - b.x, t.y - b.y) < t.r + b.r) {
                    
                    if (canDmg) {
                        // === ВРАГ ===
                        if (b.isFlame) {
                            t.heatProgress = Math.min(1, (t.heatProgress || 0) + 0.15);
                            t.freezeProgress = Math.max(0, (t.freezeProgress || 0) - 0.25); 
                            t._lastBurnAttacker = b.owner; // <--- ДОБАВИТЬ ВОТ ЭТУ СТРОКУ
                        } else if (b.isFreeze) {
                            t.freezeProgress = Math.min(1, (t.freezeProgress || 0) + 0.15);
                            t.heatProgress = Math.max(0, (t.heatProgress || 0) - 0.25); 
                        }

                        applyBulletKnockback(t, b);
                        damageTank(t, b.damage, b.owner);
                        if (b.splash) splashDamage(b.x, b.y, b.splash, b.damage * 0.6, b.team, b.owner);

                    } else {
                        // === СОЮЗНИК ===
                        // ТОЛЬКО снимаем эффект, НЕ добавляем свой
                        if (b.isFlame) {
                            t.freezeProgress = Math.max(0, (t.freezeProgress || 0) - 0.25); 
                        } else if (b.isFreeze) {
                            t.heatProgress = Math.max(0, (t.heatProgress || 0) - 0.25); 
                        }
                        // Урона союзнику нет
                    }

                    spawnTurretHitParticles(b, t, b.x, b.y, { isProp: false });
                    dead = true;
                    const hitId = getHitSoundId(b.owner?.gunId, b.owner?.gun);
                    if (hitId) playWorldSound(hitId, b.x, b.y, 1100);
                    break;
                }
            }
        }

        if (dead) G.bullets.splice(i, 1);
    }
}

export function updateBeams(dt) {
    for (let i = G.beams.length - 1; i >= 0; i--) {
        G.beams[i].life -= dt / 6;
        if (G.beams[i].life <= 0) G.beams.splice(i, 1);
    }
}

export function explode(x, y, color, n, power) {
    for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU;
        const sp = Math.random() * power;
        G.particles.push({
            x,
            y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            life: 0.25 + Math.random() * 0.5,
            maxLife: 0.75,
            color,
            size: 2 + Math.random() * 4
        });
    }
}

export function damageTank(t, amount, attacker = null) {
    if (!t || !t.alive || t.dead || t.spawnTimer > 0) return;
    if (attacker && isSameTeam(attacker, t)) return;

    t.hp -= amount;
    if (t.hp <= 0) {
        stopTankStreamLoops(t);
        playWorldSound('tank_explode', t.x, t.y, 1550);
        t.hp = 0;
        t.dead = true;
        t.deathTimer = 0.5;
        t.respawnTimer = GAME_CONFIG.respawnTime || 3.0;
        t.isCharging = false;
        t.chargeTime = 0;
        t._isidaFiring = false;
        t._isidaLockedTarget = null;
        t._isidaLockedKind = null;
        t._isidaIdleOrb = null;

        explode(t.x, t.y, '#ff9a3c', 34, 320);
        explode(t.x, t.y, '#ffe08a', 16, 180);
        G.shake = 16;

        // ЛИЧНАЯ СТАТИСТИКА (Всегда считаем)
        if (t === G.player) {
            G.deaths = (G.deaths || 0) + 1;
        } else if (attacker === G.player) {
            G.kills = (G.kills || 0) + 1;
        }

        // КОМАНДНЫЙ СЧЕТ ИГРЫ (Для TDM и DM)
        if (isFreeForAll()) {
            if (t === G.player) {
                G.scoreEnemy = (G.scoreEnemy || 0) + 1;
            } else {
                G.scorePlayer = (G.scorePlayer || 0) + 1;
            }
        } else {
            const isEnemyKilled = (t.team === 'bot');
            if (isEnemyKilled) {
                G.scorePlayer = (G.scorePlayer || 0) + 1;
            } else {
                G.scoreEnemy = (G.scoreEnemy || 0) + 1;
            }
        }
    }
}

export function damageProp(p, amount) {
    if (!p.maxHp) return;
    p.hp -= amount;
    if (p.hp <= 0) {
        explode(p.x, p.y, '#c99a52', 18, 220);
        G.map.props.splice(G.map.props.indexOf(p), 1);
    }
}

export function canSplashDamageTank(shooterTeam, owner, target) {
    if (!target || !target.alive || target.dead || target.spawnTimer > 0) return false;
    if (owner && target === owner) return true;
    if (isFreeForAll()) return true;
    const team = owner ? owner.team : shooterTeam;
    if (!team) return true;
    return !isSameTeam(team, target.team);
}

export function splashDamage(x, y, radius, damage, team, owner = null) {
    const targets = [G.player, ...(G.allies || []), ...(G.bots || [])];
    for (const t of targets) {
        if (!canSplashDamageTank(team, owner, t)) continue;
        const d = Math.hypot(t.x - x, t.y - y);
        const hitDist = radius + (t.r || 0) * 0.5;

        if (d < hitDist) {
            const falloff = Math.max(0.15, 1 - d / hitDist);
            damageTank(t, damage * falloff, (owner && t === owner) ? null : owner);
        }
    }
    explode(x, y, '#ffb03a', 14, 200);
}

export function updateParticles(dt) {
    for (let i = G.particles.length - 1; i >= 0; i--) {
        const p = G.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt;

        if (p.kind === 'solidCircle' && p.maxLife > 0) {
            const progress = 1 - clamp(p.life / p.maxLife, 0, 1);
            const r0 = p.startR ?? 4;
            const r1 = p.endR ?? 18;
            p.size = r0 + (r1 - r0) * progress;
        } else {
            p.vx *= (1 - 3 * dt);
            p.vy *= (1 - 3 * dt);
        }

        if (p.life <= 0) G.particles.splice(i, 1);
    }
}

export function updateTankStatuses(dt) {
    const allTanks = [G.player, ...(G.allies || []), ...(G.bots || [])].filter(t => t && t.alive && !t.dead);

    for (const t of allTanks) {
        // Плавное затухание эффектов (около 2.5 секунд до полного исчезновения)
        if (t.heatProgress > 0) t.heatProgress = Math.max(0, t.heatProgress - dt * 0.1);
        if (t.freezeProgress > 0) t.freezeProgress = Math.max(0, t.freezeProgress - dt * 0.1);

        // Синхронизация со старыми таймерами (чтобы физика и боты работали как раньше)
        t.slowTimer = t.freezeProgress > 0.05 ? t.freezeProgress * 2.5 : 0;
        t.burnTimer = t.heatProgress > 0.05 ? t.heatProgress * 2.5 : 0;

        // Наносим урон от горения
        if (t.heatProgress > 0.05) {
            damageTank(t, 45 * t.heatProgress * dt, t._lastBurnAttacker);
            
            // Частицы огня
            if (Math.random() < 0.4 * t.heatProgress) {
                G.particles.push({
                    kind: 'flame',
                    x: t.x + (Math.random() - 0.5) * t.r * 1.5,
                    y: t.y + (Math.random() - 0.5) * t.r * 1.5,
                    vx: (Math.random() - 0.5) * 15, vy: -40 - Math.random() * 20,
                    life: 0.4 + Math.random() * 0.3, maxLife: 0.7,
                    color: Math.random() < 0.5 ? '#ff5500' : '#ffcc00',
                    size: 3 + Math.random() * 4
                });
            }
        }
        
        // Частицы льда
        if (t.freezeProgress > 0.05 && Math.random() < 0.3 * t.freezeProgress) {
            G.particles.push({
                kind: 'fadeCircle',
                x: t.x + (Math.random() - 0.5) * t.r * 2,
                y: t.y + (Math.random() - 0.5) * t.r * 2,
                vx: (Math.random() - 0.5) * 10, vy: (Math.random() - 0.5) * 10,
                life: 0.5, maxLife: 0.5, color: '#aaddff', size: 2
            });
        }
    }
}