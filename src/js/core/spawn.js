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

function collectCandidatePoints(pool, tankRadius) {
    const pts = [];
    const seen = new Set();
    const addPt = (x, y) => {
        if (typeof x !== 'number' || typeof y !== 'number') return;
        const key = `${Math.round(x)},${Math.round(y)}`;
        if (seen.has(key)) return;
        seen.add(key);
        pts.push({ x, y });
    };

    if (Array.isArray(pool)) {
        for (const s of pool) {
            if (s) addPt(s.x, s.y);
        }
    }

    const mapW = (G.map && G.map.w) || 1200;
    const mapH = (G.map && G.map.h) || 1000;
    const step = Math.max(70, Math.round(tankRadius * 3.2));
    for (let y = 110; y <= mapH - 110; y += step) {
        for (let x = 110; x <= mapW - 110; x += step) {
            addPt(x, y);
        }
    }

    return pts;
}

function pickRandomWalkableSpawn(pool, tankRadius = 24, reservedSpawns = null, ignoreTank = null) {
    const validPool = (Array.isArray(pool) ? pool : []).filter(
        s => s && typeof s.x === 'number' && typeof s.y === 'number'
    );
    const isWalkable = (x, y) => !isPointBlockedForBot(x, y, tankRadius, 8);

    const shuffledSpawns = [...validPool].sort(() => Math.random() - 0.5);
    const clearances = [56, 28, 12, 0];

    for (const pad of clearances) {
        for (const sp of shuffledSpawns) {
            if (isWalkable(sp.x, sp.y) && isSpawnClearOfTanks(sp.x, sp.y, tankRadius, pad, reservedSpawns, ignoreTank)) {
                return { x: sp.x, y: sp.y };
            }
        }
    }

    const candidates = collectCandidatePoints(validPool, tankRadius).sort(() => Math.random() - 0.5);
    for (const pad of [56, 28, 12, 0]) {
        for (const pt of candidates) {
            if (isWalkable(pt.x, pt.y) && isSpawnClearOfTanks(pt.x, pt.y, tankRadius, pad, reservedSpawns, ignoreTank)) {
                return { x: pt.x, y: pt.y };
            }
        }
    }

    let bestPt = shuffledSpawns[0] || candidates[0] || { x: 200, y: 200 };
    let bestMinDist = -1;
    const blockers = [
        ...getAllTanksList().filter(t => t !== ignoreTank && t.alive).map(t => ({ x: t.x, y: t.y, r: t.r || 24 })),
        ...(Array.isArray(reservedSpawns) ? reservedSpawns.filter(r => r && r.tank !== ignoreTank) : [])
    ];

    for (const pt of candidates) {
        if (!isWalkable(pt.x, pt.y)) continue;
        let minD = Infinity;
        for (const bl of blockers) {
            const d = Math.hypot(pt.x - bl.x, pt.y - bl.y) - (tankRadius + (bl.r || 24));
            if (d < minD) minD = d;
        }
        if (minD > bestMinDist) {
            bestMinDist = minD;
            bestPt = pt;
        }
    }

    return { x: bestPt.x, y: bestPt.y };
}

export function resolveSpawnPoint(team, mode, fallbackSpawn = null, tankRadius = 24, reservedSpawns = null, ignoreTank = null) {
    const allSpawns = (G.map && Array.isArray(G.map.spawns)) ? G.map.spawns : [];

    if (mode === 'dm') {
        const picked = pickRandomWalkableSpawn(allSpawns, tankRadius, reservedSpawns, ignoreTank);
        if (picked) return picked;
    } else if (isFriendlySpawnTeam(team)) {
        const friendlySpawns = allSpawns.filter(s => isFriendlySpawnTeam(s.team));
        const pool = friendlySpawns.length > 0 ? friendlySpawns : allSpawns;
        const picked = pickRandomWalkableSpawn(pool, tankRadius, reservedSpawns, ignoreTank);
        if (picked) return picked;
    } else {
        const candidates = allSpawns.filter(s => s.team === team);
        const pool = candidates.length > 0 ? candidates : allSpawns;
        const picked = pickRandomWalkableSpawn(pool, tankRadius, reservedSpawns, ignoreTank);
        if (picked) return picked;
    }

    if (fallbackSpawn && typeof fallbackSpawn.x === 'number' && typeof fallbackSpawn.y === 'number') {
        if (isSpawnClearOfTanks(fallbackSpawn.x, fallbackSpawn.y, tankRadius, 12, reservedSpawns, ignoreTank)) {
            return { x: fallbackSpawn.x, y: fallbackSpawn.y };
        }
    }

    const mapW = (G.map && G.map.w) || 1200;
    const mapH = (G.map && G.map.h) || 1000;
    return {
        x: 140 + Math.random() * Math.max(100, mapW - 280),
        y: 140 + Math.random() * Math.max(100, mapH - 280)
    };
}

// Возрождение танка: новая позиция + сброс состояния через makeTank.
export function respawnTank(t, extraReserved = null) {
    stopTankStreamLoops(t);
    const sp = resolveSpawnPoint(t.team, G.mode, null, t.r || 24, extraReserved, t);
    const fresh = makeTank(sp.x, sp.y, t.team, t.hullId, t.gunId);
    // Временные поля ИИ/физики/оружия (путь, цели, отдача) не входят в makeTank —
    // без очистки бот после респавна едет по старому маршруту.
    for (const key of Object.keys(t)) {
        if (key.startsWith('_')) delete t[key];
    }
    t.hullTurnVel = 0;
    Object.assign(t, fresh);
    t.spawnTimer = 1.2;
    t.respawnTimer = 0;
}
