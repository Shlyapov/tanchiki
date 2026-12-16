import { G } from '../state.js';
import { isPointBlockedForBot } from '../bots.js';
import { makeTank } from '../tank.js';
import { stopTankStreamLoops } from '../combat.js';

function isFriendlySpawnTeam(team) {
    return team === 'player' || team === 'ally';
}

export function getAllTanksList() {
    return [G.player, ...(G.allies || []), ...(G.bots || [])].filter(Boolean);
}

function isSpawnClearOfTanks(x, y, tankRadius = 24, minClearance = 40, reservedSpawns = null, ignoreTank = null) {
    const tanks = getAllTanksList();
    for (const t of tanks) {
        if (ignoreTank && t === ignoreTank) continue;
        if (!t.alive) continue;
        const otherR = t.r || 24;
        const safeDist = tankRadius + otherR + minClearance;
        if (Math.hypot(t.x - x, t.y - y) < safeDist) {
            return false;
        }
    }
    if (Array.isArray(reservedSpawns)) {
        for (const r of reservedSpawns) {
            if (!r || typeof r.x !== 'number' || typeof r.y !== 'number') continue;
            if (ignoreTank && r.tank === ignoreTank) continue;
            const otherR = r.r || 24;
            const safeDist = tankRadius + otherR + minClearance;
            if (Math.hypot(r.x - x, r.y - y) < safeDist) {
                return false;
            }
        }
    }
    return true;
}

function pickRandomWalkableSpawn(pool, tankRadius = 24, reservedSpawns = null, ignoreTank = null) {
    const validPool = (Array.isArray(pool) ? pool : []).filter(
        s => s && typeof s.x === 'number' && typeof s.y === 'number'
    );
    if (validPool.length === 0) return null;

    const isWalkable = (x, y) => !isPointBlockedForBot(x, y, tankRadius, 8);
    const shuffledSpawns = [...validPool].sort(() => Math.random() - 0.5);
    const clearances = new Array(56, 28, 12, 4);

    // 1. Check every XML spawn point in random order to find an unoccupied one
    for (const pad of clearances) {
        for (const sp of shuffledSpawns) {
            if (isWalkable(sp.x, sp.y) && isSpawnClearOfTanks(sp.x, sp.y, tankRadius, pad, reservedSpawns, ignoreTank)) {
                return { x: sp.x, y: sp.y };
            }
        }
    }

    // 2. If every single XML spawn point is currently occupied, pick the exact XML point with the fewest nearby tanks
    let bestPt = shuffledSpawns[0];
    let bestMinDist = -Infinity;
    const blockers = [
        ...getAllTanksList().filter(t => t !== ignoreTank && t.alive).map(t => ({ x: t.x, y: t.y, r: t.r || 24 })),
        ...(Array.isArray(reservedSpawns) ? reservedSpawns.filter(r => r && r.tank !== ignoreTank) : [])
    ];

    for (const sp of shuffledSpawns) {
        let minD = Infinity;
        for (const bl of blockers) {
            const d = Math.hypot(sp.x - bl.x, sp.y - bl.y) - (tankRadius + (bl.r || 24));
            if (d < minD) minD = d;
        }
        if (minD > bestMinDist) {
            bestMinDist = minD;
            bestPt = sp;
        }
    }

    return { x: bestPt.x, y: bestPt.y };
}

export function resolveSpawnPoint(team, mode, fallbackSpawn = null, tankRadius = 24, reservedSpawns = null, ignoreTank = null) {
    const allSpawns = (G.map && Array.isArray(G.map.spawns)) ? G.map.spawns : [];

    let pool = allSpawns;
    if (mode !== 'dm') {
        const teamSpawns = isFriendlySpawnTeam(team)
            ? allSpawns.filter(s => isFriendlySpawnTeam(s.team))
            : allSpawns.filter(s => s.team === team);

        if (teamSpawns.length > 0) {
            pool = teamSpawns;
        }
    }

    const picked = pickRandomWalkableSpawn(pool, tankRadius, reservedSpawns, ignoreTank);
    if (picked) return picked;

    if (fallbackSpawn && typeof fallbackSpawn.x === 'number' && typeof fallbackSpawn.y === 'number') {
        return { x: fallbackSpawn.x, y: fallbackSpawn.y };
    }

    return { x: 200, y: 200 };
}

// Возрождение танка: новая позиция + сброс состояния через makeTank.
export function respawnTank(t, extraReserved = null) {
    stopTankStreamLoops(t);
    const sp = resolveSpawnPoint(t.team, G.mode, null, t.r || 24, extraReserved, t);
    const fresh = makeTank(sp.x, sp.y, t.team, t.hullId, t.gunId);
    for (const key of Object.keys(t)) {
        if (key.startsWith('_')) delete t[key];
    }
    t.hullTurnVel = 0;
    Object.assign(t, fresh);
    t.spawnTimer = 1.2;
    t.respawnTimer = 4.0;
}
