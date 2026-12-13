// Выбор целей, ролей и точек интереса для ботов.
import { G } from '../../state.js';
import { isSameTeam, hasMapLineOfSight } from '../../combat.js';
import { hasLOS } from '../../physics.js';
import { ensureNavGrid, cellToWorld } from './navGrid.js';

export function getAllyPool(b) {
    if (G.mode === 'dm') return [];
    const all = [G.player, ...(G.allies || []), ...(G.bots || [])].filter(Boolean);
    return all.filter(t => t !== b && isSameTeam(b, t) && t.alive && !t.dead && (t.spawnTimer || 0) <= 0);
}

export function getEnemyPool(b) {
    if (G.mode === 'dm') {
        return [G.player, ...(G.allies || []), ...(G.bots || [])].filter(t => t && t !== b);
    }
    if (b.team === 'bot') {
        return [G.player, ...(G.allies || [])].filter(Boolean);
    }
    return (G.bots || []).filter(Boolean);
}

export function findIsidaHealTarget(b) {
    const allies = getAllyPool(b);
    let bestAlly = null;
    let bestScore = Infinity;

    for (const a of allies) {
        const maxHp = a.maxHp || 100;
        if (a.hp >= maxHp * 0.95) continue;

        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const los = typeof hasMapLineOfSight === 'function'
            ? hasMapLineOfSight(b.x, b.y, a.x, a.y)
            : hasLOS(b.x, b.y, a.x, a.y);
        const hpRatio = a.hp / maxHp;

        const score = dist * (los ? 0.6 : 1.1) + hpRatio * 550;
        if (score < bestScore) {
            bestScore = score;
            bestAlly = a;
        }
    }

    return bestAlly;
}

export function getBotRangeRole(gun) {
    if (!gun) return 'mid';
    if (gun.isIsida || gun.isFlame || gun.isFreeze) return 'short';
    const range = gun.range || 700;
    const ideal = gun.ideal || 270;
    if (range >= 1400 || ideal >= 400) return 'long';
    if (range <= 800 || ideal <= 165) return 'short';
    return 'mid';
}

export function ensureBotBaseAnchor(b) {
    if (typeof b._baseAnchorX === 'number' && typeof b._baseAnchorY === 'number') {
        return { x: b._baseAnchorX, y: b._baseAnchorY };
    }

    let anchor = { x: b.x, y: b.y };
    if (G.map && Array.isArray(G.map.spawns) && G.map.spawns.length > 0) {
        const teamSpawns = G.map.spawns.filter(s => s && s.team === b.team);
        const pool = teamSpawns.length > 0 ? teamSpawns : G.map.spawns;
        let closest = null;
        let bestD = Infinity;
        for (const s of pool) {
            const d = Math.hypot(s.x - b.x, s.y - b.y);
            if (d < bestD) {
                bestD = d;
                closest = s;
            }
        }
        if (closest) {
            anchor = { x: closest.x, y: closest.y };
        }
    }

    b._baseAnchorX = anchor.x;
    b._baseAnchorY = anchor.y;
    return anchor;
}

export function findPriorityEnemyTarget(b, role = 'mid') {
    const enemies = getEnemyPool(b);
    const hasLosFn = (x1, y1, x2, y2) => typeof hasMapLineOfSight === 'function'
        ? hasMapLineOfSight(x1, y1, x2, y2)
        : hasLOS(x1, y1, x2, y2);

    const cur = b._lockedEnemy;
    if (cur && cur.alive && !cur.dead && (cur.spawnTimer || 0) <= 0 && (b._lockTimer || 0) > 0) {
        const curDist = Math.hypot(cur.x - b.x, cur.y - b.y);
        const curLos = hasLosFn(b.x, b.y, cur.x, cur.y);
        const maxRange = ((b.gun && b.gun.range) ? b.gun.range : 700) + (cur.r || 24);
        if (curLos && curDist <= maxRange * 1.15) {
            return cur;
        }
    }

    let bestEnemy = null;
    let bestScore = Infinity;

    for (const e of enemies) {
        if (!e || !e.alive || e.dead || e.spawnTimer > 0) continue;
        const dist = Math.hypot(e.x - b.x, e.y - b.y);
        const los = hasLosFn(b.x, b.y, e.x, e.y);
        const hpFactor = (e.hp || 100) / (e.maxHp || 100);

        let score;
        if (role === 'long') {
            const rangeLimit = (b.gun && b.gun.range) ? Math.min(b.gun.range, 1600) : 1400;
            const outOfComfortPenalty = dist > rangeLimit * 0.85 ? (dist - rangeLimit * 0.85) * 1.4 : 0;
            score = (los ? dist * 0.45 : dist * 2.4 + 450) + outOfComfortPenalty + hpFactor * 140;
        } else if (role === 'short') {
            score = dist * (los ? 0.55 : 0.95) + hpFactor * 160;
        } else {
            score = dist * (los ? 0.65 : 1.25) + hpFactor * 220;
        }

        if (e === cur) {
            score *= 0.78;
        }

        if (score < bestScore) {
            bestScore = score;
            bestEnemy = e;
        }
    }

    if (bestEnemy && bestEnemy !== cur) {
        b._lockedEnemy = bestEnemy;
        b._lockTimer = 1.1;
    } else if (!bestEnemy) {
        b._lockedEnemy = null;
        b._lockTimer = 0;
    }

    return bestEnemy;
}

export function isCloseRangeGun(gun) {
    return getBotRangeRole(gun) === 'short';
}

export function pickRoamGoal(b, role = 'mid') {
    const grid = ensureNavGrid(b.r || 24);
    if (!grid) return { x: (G.map?.w || 2000) * 0.5, y: (G.map?.h || 1500) * 0.5 };

    if (role === 'long') {
        const anchor = ensureBotBaseAnchor(b);
        const basePts = [];
        for (let r = 0; r < grid.rows; r++) {
            for (let c = 0; c < grid.cols; c++) {
                if (!grid.walkable[r * grid.cols + c]) continue;
                const pt = cellToWorld(grid, c, r);
                const dBase = Math.hypot(pt.x - anchor.x, pt.y - anchor.y);
                const dSelf = Math.hypot(pt.x - b.x, pt.y - b.y);
                if (dBase <= 360 && dSelf >= 90) {
                    basePts.push(pt);
                }
            }
        }
        if (basePts.length > 0) {
            return basePts[Math.floor(Math.random() * basePts.length)];
        }
        return anchor;
    }

    const minDist = role === 'short' ? 450 : 350;
    const walkablePts = [];
    for (let r = 0; r < grid.rows; r++) {
        for (let c = 0; c < grid.cols; c++) {
            if (!grid.walkable[r * grid.cols + c]) continue;
            const pt = cellToWorld(grid, c, r);
            if (Math.hypot(pt.x - b.x, pt.y - b.y) > minDist) {
                walkablePts.push(pt);
            }
        }
    }
    if (walkablePts.length > 0) {
        return walkablePts[Math.floor(Math.random() * walkablePts.length)];
    }
    return { x: G.map.w * 0.5, y: G.map.h * 0.5 };
}

export function choosePointOfInterest(b, enemyTarget, role, baseAnchor) {
    if (enemyTarget) {
        b._poiX = enemyTarget.x;
        b._poiY = enemyTarget.y;
        b._poiHoldTimer = role === 'long' ? 2.4 : 1.6;
        return;
    }

    if ((b._poiHoldTimer || 0) > 0 && typeof b._poiX === 'number' && typeof b._poiY === 'number') {
        return;
    }

    if (b._lastKnownEnemyPos) {
        b._poiX = b._lastKnownEnemyPos.x;
        b._poiY = b._lastKnownEnemyPos.y;
        b._poiHoldTimer = 2.0;
        return;
    }

    const mapW = (G.map && G.map.w) || 2200;
    const mapH = (G.map && G.map.h) || 1700;
    if (role === 'long') {
        const toCenterAng = Math.atan2(mapH * 0.5 - baseAnchor.y, mapW * 0.5 - baseAnchor.x);
        b._poiX = b.x + Math.cos(toCenterAng) * 500;
        b._poiY = b.y + Math.sin(toCenterAng) * 500;
        b._poiHoldTimer = 2.6;
    } else if (b._roamGoal) {
        b._poiX = b._roamGoal.x;
        b._poiY = b._roamGoal.y;
        b._poiHoldTimer = 2.0;
    } else {
        b._poiX = mapW * 0.5;
        b._poiY = mapH * 0.5;
        b._poiHoldTimer = 2.0;
    }
}
