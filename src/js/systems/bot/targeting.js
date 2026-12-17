// Выбор целей, ролей, точек интереса и целей выдвижения для ботов.
import { G } from '../../state.js';
import { clamp } from '../../utils.js';
import { isSameTeam, hasMapLineOfSight, needsHealing } from '../../combat.js';
import { hasLOS } from '../../physics.js';
import { ensureNavGrid, getNavComponentAt, isPointReachableForBot } from './navGrid.js';
import { getBotProfile, getGunStyle, getGunIdeal } from './profile.js';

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
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (typeof b._healScanAt === 'number' && now - b._healScanAt < 100) {
        const cached = b._cachedHealTarget;
        if (cached === null) return null;
        if (cached && cached.alive && !cached.dead && (cached.spawnTimer || 0) <= 0 && needsHealing(cached)) {
            return cached;
        }
    }

    const allies = getAllyPool(b);
    let bestAlly = null;
    let bestScore = Infinity;

    for (const a of allies) {
        const maxHp = a.maxHp || 100;
        if (!needsHealing(a)) continue;

        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const los = typeof hasMapLineOfSight === 'function'
            ? hasMapLineOfSight(b.x, b.y, a.x, a.y)
            : hasLOS(b.x, b.y, a.x, a.y);
        if (!los && !isPointReachableForBot(b, a.x, a.y)) continue;
        const hpRatio = a.hp / maxHp;

        const score = dist * (los ? 0.6 : 1.1) + hpRatio * 150;
        if (score < bestScore) {
            bestScore = score;
            bestAlly = a;
        }
    }

    b._cachedHealTarget = bestAlly;
    b._healScanAt = now;
    return bestAlly;
}

// Роль по предпочтительной дистанции орудия (ideal), а не по максимальной
// дальности: у smokey/thunder/railgun range=9999, но играют они по-разному.
export function getBotRangeRole(gun) {
    if (!gun) return 'mid';
    if (gun.isIsida || gun.isFlame || gun.isFreeze) return 'short';
    const style = getGunStyle(gun);
    if (style === 'long') return 'long';
    if (style === 'close') return 'short';
    return 'mid';
}

export function ensureBotBaseAnchor(b) {
    if (b._baseAnchorObj) return b._baseAnchorObj;
    if (typeof b._baseAnchorX === 'number' && typeof b._baseAnchorY === 'number') {
        b._baseAnchorObj = { x: b._baseAnchorX, y: b._baseAnchorY };
        return b._baseAnchorObj;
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
    b._baseAnchorObj = anchor;
    return anchor;
}

function isEnemySpawn(b, sp) {
    if (!sp) return false;
    if (G.mode === 'dm') return true;
    if (b.team === 'bot') return sp.team === 'player' || sp.team === 'ally';
    return sp.team === 'bot';
}

export function ensureEnemyBaseAnchor(b) {
    if (b._enemyBaseObj) return b._enemyBaseObj;
    if (typeof b._enemyBaseX === 'number' && typeof b._enemyBaseY === 'number') {
        b._enemyBaseObj = { x: b._enemyBaseX, y: b._enemyBaseY };
        return b._enemyBaseObj;
    }

    const map = G.map || { w: 2200, h: 1700 };
    const spawns = Array.isArray(map.spawns) ? map.spawns.filter(Boolean) : [];
    let enemySpawns = spawns.filter(sp => isEnemySpawn(b, sp));
    if (enemySpawns.length === 0) enemySpawns = spawns;

    let x = map.w * 0.5;
    let y = map.h * 0.5;
    if (enemySpawns.length > 0) {
        let sx = 0;
        let sy = 0;
        for (const sp of enemySpawns) {
            sx += sp.x;
            sy += sp.y;
        }
        x = sx / enemySpawns.length;
        y = sy / enemySpawns.length;
    }

    b._enemyBaseX = x;
    b._enemyBaseY = y;
    b._enemyBaseObj = { x, y };
    return b._enemyBaseObj;
}

function ensureLaneOffset(b) {
    if (typeof b._laneOffset === 'number') return b._laneOffset;
    const seed = String(b.name || b._uid || `${b.team || ''}:${b.hullId || ''}:${b.gunId || ''}:${b.x || 0}:${b.y || 0}`);
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i++) {
        hash ^= seed.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    const norm = ((hash >>> 0) % 1000) / 999;
    b._laneOffset = norm * 2 - 1;
    return b._laneOffset;
}

// Точка выдвижения к базе противника. Боты расходятся по «коридорам»,
// чтобы не толпиться в одной точке; дальнобойные держатся на своей ideal
// дистанции от вражеской базы, а не сидят на своей.
export function getAttackObjective(b, baseAnchor = null) {
    const map = G.map || { w: 2200, h: 1700 };
    const profile = getBotProfile(b);
    const enemyBase = ensureEnemyBaseAnchor(b);

    if (G.mode === 'dm') {
        const lane = ensureLaneOffset(b) * Math.min(map.w, map.h) * 0.18;
        return {
            x: clamp(map.w * 0.5 + lane, 80, map.w - 80),
            y: clamp(map.h * 0.5 + lane * 0.5, 80, map.h - 80)
        };
    }

    const ownBase = baseAnchor || ensureBotBaseAnchor(b);
    const vx = enemyBase.x - ownBase.x;
    const vy = enemyBase.y - ownBase.y;
    const len = Math.hypot(vx, vy);
    if (len < 1) return { x: enemyBase.x, y: enemyBase.y };

    const perpX = -vy / len;
    const perpY = vx / len;
    const lane = ensureLaneOffset(b) * Math.min(map.w, map.h) * 0.22;
    const style = profile ? profile.movementStyle : 'mid';
    const ideal = profile ? profile.ideal : getGunIdeal(b.gun);
    const holdBack = style === 'long' ? ideal * 0.65 : (style === 'mid' ? 60 : 0);

    const x = enemyBase.x - (vx / len) * holdBack + perpX * lane;
    const y = enemyBase.y - (vy / len) * holdBack + perpY * lane;
    return {
        x: clamp(x, 80, map.w - 80),
        y: clamp(y, 80, map.h - 80)
    };
}

export function findPriorityEnemyTarget(b, role = 'mid') {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (typeof b._enemyScanAt === 'number' && now - b._enemyScanAt < 90) {
        const cached = b._cachedEnemyTarget;
        if (cached === null) return null;
        if (cached && cached.alive && !cached.dead && (cached.spawnTimer || 0) <= 0) {
            return cached;
        }
    }

    const enemies = getEnemyPool(b);
    const profile = getBotProfile(b);
    const hasLosFn = (x1, y1, x2, y2) => typeof hasMapLineOfSight === 'function'
        ? hasMapLineOfSight(x1, y1, x2, y2)
        : hasLOS(x1, y1, x2, y2);
    const nowSec = now * 0.001;
    const recentAttacker = (b._lastAttacker && nowSec - (b._lastAttackedAt || 0) <= 2.2)
        ? b._lastAttacker
        : null;

    const cur = b._lockedEnemy;
    if (cur && cur.alive && !cur.dead && (cur.spawnTimer || 0) <= 0 && (b._lockTimer || 0) > 0 &&
        (!recentAttacker || recentAttacker === cur)) {
        const curDist = Math.hypot(cur.x - b.x, cur.y - b.y);
        const curLos = hasLosFn(b.x, b.y, cur.x, cur.y);
        const maxRange = ((b.gun && b.gun.range) ? b.gun.range : 700) + (cur.r || 24);
        if (curLos && curDist <= maxRange * 1.15) {
            b._cachedEnemyTarget = cur;
            b._enemyScanAt = now;
            return cur;
        }
    }

    let bestEnemy = null;
    let bestScore = Infinity;

    for (const e of enemies) {
        if (!e || !e.alive || e.dead || e.spawnTimer > 0) continue;
        const dist = Math.hypot(e.x - b.x, e.y - b.y);
        const los = hasLosFn(b.x, b.y, e.x, e.y);
        // Враг в отрезанной части карты недостижим: не заставляем бота
        // бесконечно строить маршрут в тупик.
        if (!los && !isPointReachableForBot(b, e.x, e.y)) continue;
        const hpFactor = (e.hp || 100) / (e.maxHp || 100);
        const isRecentAttacker = e === recentAttacker;
        // Тот, кто только что попал, считается известной целью даже без
        // прямой видимости и получает приоритет: иначе бот продолжает
        // ехать в другую сторону, пока его расстреливают со спины/фланга.
        const effectiveLos = los || isRecentAttacker;

        let score;
        if (role === 'long') {
            const ideal = profile ? profile.ideal : 600;
            const comfort = ideal * 1.7;
            const outOfComfortPenalty = dist > comfort ? (dist - comfort) * 1.1 : 0;
            score = (effectiveLos ? dist * 0.4 : dist * 1.9 + 420) + outOfComfortPenalty + hpFactor * 130;
        } else if (role === 'short') {
            score = dist * (effectiveLos ? 0.55 : 0.95) + hpFactor * 160;
        } else {
            score = dist * (effectiveLos ? 0.6 : 1.15) + hpFactor * 200;
        }

        if (e === cur && !isRecentAttacker) {
            score *= 0.78;
        }
        if (isRecentAttacker) {
            score *= 0.55;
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

    b._cachedEnemyTarget = bestEnemy;
    b._enemyScanAt = now;
    return bestEnemy;
}

export function pickRoamGoal(b, role = 'mid') {
    const grid = ensureNavGrid(b.r || 24);
    const map = G.map || { w: 2200, h: 1700 };
    if (!grid) return { x: map.w * 0.5, y: map.h * 0.5 };

    const botComp = getNavComponentAt(grid, b.x, b.y);
    const isWalkableHere = (idx) => !!grid.walkable[idx] && (!grid.comp || !botComp || grid.comp[idx] === botComp);
    const profile = getBotProfile(b);
    const hullClass = profile ? profile.hullClass : 'medium';
    const minFromCurrent = hullClass === 'heavy' ? 110 : 150;

    if (G.mode === 'dm') {
        const centerX = map.w * 0.5;
        const centerY = map.h * 0.5;
        let chosen = null;
        let count = 0;
        let fallback = null;
        let fallbackCount = 0;
        for (let r = 0; r < grid.rows; r++) {
            for (let c = 0; c < grid.cols; c++) {
                const idx = r * grid.cols + c;
                if (!isWalkableHere(idx)) continue;
                const wx = (c + 0.5) * grid.cell;
                const wy = (r + 0.5) * grid.cell;
                const dSelf = Math.hypot(wx - b.x, wy - b.y);
                if (dSelf >= 50) {
                    fallbackCount++;
                    if (Math.random() < 1 / fallbackCount) fallback = { x: wx, y: wy };
                }
                if (dSelf < 320) continue;
                // В DM стягиваем ботов к центру/активным зонам, а не к своему спавну.
                const dCenter = Math.hypot(wx - centerX, wy - centerY);
                const maxR = Math.min(map.w, map.h) * 0.5;
                if (dCenter > maxR) continue;
                count++;
                if (Math.random() < 1 / count) chosen = { x: wx, y: wy };
            }
        }
        if (chosen) return chosen;
        if (fallback) return fallback;
        return { x: centerX, y: centerY };
    }

    const baseAnchor = ensureBotBaseAnchor(b);
    const objective = getAttackObjective(b, baseAnchor);
    const style = profile ? profile.movementStyle : 'mid';
    const minFromBase = Math.min(map.w, map.h) * 0.26;
    const objectiveRadius = style === 'long' ? 520 : 430;

    let chosen = null;
    let count = 0;
    let fallback = null;
    let fallbackCount = 0;
    let anyFallback = null;
    let anyFallbackCount = 0;

    for (let r = 0; r < grid.rows; r++) {
        for (let c = 0; c < grid.cols; c++) {
            const idx = r * grid.cols + c;
            if (!isWalkableHere(idx)) continue;
            const wx = (c + 0.5) * grid.cell;
            const wy = (r + 0.5) * grid.cell;
            const dSelf = Math.hypot(wx - b.x, wy - b.y);
            if (dSelf >= 50) {
                anyFallbackCount++;
                if (Math.random() < 1 / anyFallbackCount) anyFallback = { x: wx, y: wy };
            }
            if (dSelf < minFromCurrent) continue;
            const dBase = Math.hypot(wx - baseAnchor.x, wy - baseAnchor.y);
            if (dBase <= minFromBase) continue;

            fallbackCount++;
            if (Math.random() < 1 / fallbackCount) fallback = { x: wx, y: wy };

            const dObj = Math.hypot(wx - objective.x, wy - objective.y);
            if (dObj > objectiveRadius) continue;
            count++;
            if (Math.random() < 1 / count) chosen = { x: wx, y: wy };
        }
    }

    if (chosen) return chosen;
    if (fallback) return fallback;
    if (anyFallback) return anyFallback;
    return objective;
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

    if (b._roamGoal) {
        b._poiX = b._roamGoal.x;
        b._poiY = b._roamGoal.y;
        b._poiHoldTimer = role === 'long' ? 2.4 : 2.0;
        return;
    }

    const objective = getAttackObjective(b, baseAnchor);
    b._poiX = objective.x;
    b._poiY = objective.y;
    b._poiHoldTimer = 2.4;
}
