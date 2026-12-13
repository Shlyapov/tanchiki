import { clamp, angleDiff } from './utils.js';
import { pointInPolygon } from './xml-parser.js';
import { toLocalProp, toWorldOffset, propBlocksPoint, inWater, hasLOS, clampToMap } from './physics.js';
import { isSameTeam, hasMapLineOfSight, fire } from './combat.js';
import { G, stepTurretRotation } from './game.js';

function normAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
}

const NAV_GRID = {
    key: '',
    cell: 120,
    cols: 0,
    rows: 0,
    walkable: null,
    wallPenalty: null
};

function getAllLivingTanks() {
    return [G.player, ...(G.allies || []), ...(G.bots || [])]
        .filter(t => t && t.alive && !t.dead && t.spawnTimer <= 0);
}

export function isPointBlockedForBot(cx, cy, r, marginExtra = 20) {
    if (!G.map) return true;
    const rad = (r || 24) + marginExtra;
    const borderPad = rad + 12;

    if (cx < borderPad || cx > G.map.w - borderPad || cy < borderPad || cy > G.map.h - borderPad) {
        return true;
    }

    if (Array.isArray(G.map.boundary) && G.map.boundary.length >= 3) {
        if (!pointInPolygon(cx, cy, G.map.boundary)) return true;
        if (!pointInPolygon(cx + 16, cy, G.map.boundary) ||
            !pointInPolygon(cx - 16, cy, G.map.boundary) ||
            !pointInPolygon(cx, cy + 16, G.map.boundary) ||
            !pointInPolygon(cx, cy - 16, G.map.boundary)) {
            return true;
        }
    }

    if (Array.isArray(G.map.props)) {
        for (const p of G.map.props) {
            if (!p || !p.solid || p.isBorder) continue;
            if (propBlocksPoint(cx, cy, p, rad)) {
                return true;
            }
            if (p.shape === 'rect') {
                const loc = toLocalProp(cx, cy, p);
                const nx = clamp(loc.x, -p.w / 2, p.w / 2);
                const ny = clamp(loc.y, -p.h / 2, p.h / 2);
                if (Math.hypot(loc.x - nx, loc.y - ny) < rad) {
                    return true;
                }
            } else if (p.shape !== 'compound') {
                if (Math.hypot(cx - p.x, cy - p.y) < rad + p.w / 2) {
                    return true;
                }
            }
        }
    }

    return false;
}

function getMinWallClearance(cx, cy) {
    if (!G.map || !Array.isArray(G.map.props)) return 200;
    let minDist = 200;
    for (const p of G.map.props) {
        if (!p || !p.solid || p.isBorder) continue;
        let d = 200;
        if (p.shape === 'rect') {
            const loc = toLocalProp(cx, cy, p);
            const nx = clamp(loc.x, -p.w / 2, p.w / 2);
            const ny = clamp(loc.y, -p.h / 2, p.h / 2);
            d = Math.hypot(loc.x - nx, loc.y - ny);
        } else if (p.shape === 'compound' && Array.isArray(p.parts)) {
            const locRoot = toLocalProp(cx, cy, p);
            for (const part of p.parts) {
                const ploc = toLocalProp(locRoot.x, locRoot.y, part);
                const hw = (part.w || 40) / 2;
                const hh = (part.h || 40) / 2;
                const nx = clamp(ploc.x, -hw, hw);
                const ny = clamp(ploc.y, -hh, hh);
                d = Math.min(d, Math.hypot(ploc.x - nx, ploc.y - ny));
            }
        } else {
            d = Math.hypot(cx - p.x, cy - p.y) - p.w / 2;
        }
        if (d < minDist) minDist = d;
    }
    return minDist;
}

function ensureNavGrid(botRadius = 24) {
    if (!G.map) return null;
    const propsCount = Array.isArray(G.map.props) ? G.map.props.length : 0;
    const boundaryLen = Array.isArray(G.map.boundary) ? G.map.boundary.length : 0;
    const key = `${G.map.w}x${G.map.h}|p:${propsCount}|b:${boundaryLen}|r:${Math.round(botRadius)}`;

    if (NAV_GRID.key === key && NAV_GRID.walkable) {
        return NAV_GRID;
    }

    const cell = 120;
    const cols = Math.max(4, Math.floor(G.map.w / cell));
    const rows = Math.max(4, Math.floor(G.map.h / cell));
    const total = cols * rows;
    const walkable = new Uint8Array(total);
    const wallPenalty = new Float32Array(total);

    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const wx = (c + 0.5) * cell;
            const wy = (r + 0.5) * cell;
            const idx = r * cols + c;
            if (!isPointBlockedForBot(wx, wy, botRadius, 20)) {
                walkable[idx] = 1;
                const clear = getMinWallClearance(wx, wy);
                wallPenalty[idx] = clear < 105 ? (105 - clear) * 3.0 : 0;
            } else {
                walkable[idx] = 0;
            }
        }
    }

    NAV_GRID.key = key;
    NAV_GRID.cell = cell;
    NAV_GRID.cols = cols;
    NAV_GRID.rows = rows;
    NAV_GRID.walkable = walkable;
    NAV_GRID.wallPenalty = wallPenalty;
    return NAV_GRID;
}

function worldToCell(grid, x, y) {
    const c = clamp(Math.floor(x / grid.cell), 0, grid.cols - 1);
    const r = clamp(Math.floor(y / grid.cell), 0, grid.rows - 1);
    return { c, r };
}

function cellToWorld(grid, c, r) {
    return {
        x: (c + 0.5) * grid.cell,
        y: (r + 0.5) * grid.cell
    };
}

function findNearestWalkableCell(grid, c0, r0) {
    const startIdx = r0 * grid.cols + c0;
    if (grid.walkable[startIdx]) return { c: c0, r: r0 };

    let best = null;
    let bestD2 = Infinity;
    for (let r = 0; r < grid.rows; r++) {
        for (let c = 0; c < grid.cols; c++) {
            if (!grid.walkable[r * grid.cols + c]) continue;
            const d2 = (c - c0) * (c - c0) + (r - r0) * (r - r0);
            if (d2 < bestD2) {
                bestD2 = d2;
                best = { c, r };
            }
        }
    }
    return best;
}

function findAStarPath(b, targetX, targetY) {
    const grid = ensureNavGrid(b.r || 24);
    if (!grid) return [{ x: targetX, y: targetY }];

    const sRaw = worldToCell(grid, b.x, b.y);
    const gRaw = worldToCell(grid, targetX, targetY);
    const start = findNearestWalkableCell(grid, sRaw.c, sRaw.r);
    const goal = findNearestWalkableCell(grid, gRaw.c, gRaw.r);
    if (!start || !goal) return [{ x: targetX, y: targetY }];

    const cols = grid.cols;
    const rows = grid.rows;
    const size = cols * rows;
    const gScore = new Float32Array(size);
    const fScore = new Float32Array(size);
    const cameFrom = new Int32Array(size);
    const closed = new Uint8Array(size);
    const open = [];

    gScore.fill(Infinity);
    fScore.fill(Infinity);
    cameFrom.fill(-1);

    const otherTanks = getAllLivingTanks().filter(t => t !== b);
    const tankPenalty = new Float32Array(size);
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const pt = cellToWorld(grid, c, r);
            let pen = 0;
            for (const other of otherTanks) {
                const d = Math.hypot(pt.x - other.x, pt.y - other.y);
                if (d < 185) {
                    pen += (185 - d) * 0.05;
                }
            }
            if (typeof b._stuckSpotX === 'number' && typeof b._stuckSpotY === 'number') {
                const sd = Math.hypot(pt.x - b._stuckSpotX, pt.y - b._stuckSpotY);
                if (sd < 210) {
                    pen += (210 - sd) * 0.08;
                }
            }
            tankPenalty[r * cols + c] = pen;
        }
    }

    const startIdx = start.r * cols + start.c;
    const goalIdx = goal.r * cols + goal.c;
    gScore[startIdx] = 0;
    fScore[startIdx] = Math.hypot(goal.c - start.c, goal.r - start.r);
    open.push(startIdx);

    const dirs = [
        [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
        [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]
    ];

    let iterations = 0;
    while (open.length > 0 && iterations++ < 2500) {
        let bestPos = 0;
        let cur = open[0];
        let bestF = fScore[cur];
        for (let i = 1; i < open.length; i++) {
            const idx = open[i];
            if (fScore[idx] < bestF) {
                bestF = fScore[idx];
                cur = idx;
                bestPos = i;
            }
        }

        if (cur === goalIdx) {
            const pts = [];
            let trace = cur;
            while (trace !== -1 && trace !== startIdx) {
                const tr = Math.floor(trace / cols);
                const tc = trace % cols;
                pts.push(cellToWorld(grid, tc, tr));
                trace = cameFrom[trace];
            }
            pts.reverse();
            pts.push({ x: targetX, y: targetY });
            return pts;
        }

        open.splice(bestPos, 1);
        closed[cur] = 1;

        const cr = Math.floor(cur / cols);
        const cc = cur % cols;

        for (const [dc, dr, stepCost] of dirs) {
            const nc = cc + dc;
            const nr = cr + dr;
            if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
            const nIdx = nr * cols + nc;
            if (closed[nIdx] || !grid.walkable[nIdx]) continue;

            if (dc !== 0 && dr !== 0) {
                if (!grid.walkable[cr * cols + nc] || !grid.walkable[nr * cols + cc]) continue;
            }

            const tentativeG = gScore[cur] + stepCost + grid.wallPenalty[nIdx] * 0.05 + tankPenalty[nIdx];
            if (tentativeG < gScore[nIdx]) {
                cameFrom[nIdx] = cur;
                gScore[nIdx] = tentativeG;
                const h = Math.hypot(goal.c - nc, goal.r - nr);
                fScore[nIdx] = tentativeG + h;
                if (!open.includes(nIdx)) open.push(nIdx);
            }
        }
    }

    return [{ x: targetX, y: targetY }];
}

function getUnjamHeading(b) {
    let ax = 0;
    let ay = 0;

    const tanks = getAllLivingTanks();
    for (const other of tanks) {
        if (other === b) continue;
        const dx = b.x - other.x;
        const dy = b.y - other.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.001 && d < 145) {
            const w = (145 - d) / 145;
            ax += (dx / d) * w * 1.6;
            ay += (dy / d) * w * 1.6;
        }
    }

    if (G.map && Array.isArray(G.map.props)) {
        for (const p of G.map.props) {
            if (!p || !p.solid || p.isBorder) continue;
            let dx = b.x - p.x;
            let dy = b.y - p.y;
            if (p.shape === 'rect') {
                const loc = toLocalProp(b.x, b.y, p);
                const nx = clamp(loc.x, -p.w / 2, p.w / 2);
                const ny = clamp(loc.y, -p.h / 2, p.h / 2);
                const wOff = toWorldOffset(loc.x - nx || -loc.x, loc.y - ny || -loc.y, p);
                dx = wOff.x;
                dy = wOff.y;
            }
            const d = Math.hypot(dx, dy);
            if (d > 0.001 && d < 135) {
                const w = (135 - d) / 135;
                ax += (dx / d) * w * 1.5;
                ay += (dy / d) * w * 1.5;
            }
        }
    }

    const baseAng = (Math.hypot(ax, ay) > 0.05)
        ? Math.atan2(ay, ax)
        : normAngle((b._botMoveAng || b.angle || 0) + Math.PI * 0.5);

    const fan = [
        baseAng,
        normAngle(baseAng + 0.55),
        normAngle(baseAng - 0.55),
        normAngle(baseAng + 1.05),
        normAngle(baseAng - 1.05),
        normAngle(baseAng + Math.PI)
    ];

    for (const ang of fan) {
        const tx = b.x + Math.cos(ang) * 90;
        const ty = b.y + Math.sin(ang) * 90;
        if (!isPointBlockedForBot(tx, ty, b.r, 12)) {
            return ang;
        }
    }

    return baseAng;
}

function getAllyPool(b) {
    if (G.mode === 'dm') return [];
    const all = [G.player, ...(G.allies || []), ...(G.bots || [])].filter(Boolean);
    return all.filter(t => t !== b && isSameTeam(b, t) && t.alive && !t.dead && (t.spawnTimer || 0) <= 0);
}

function getEnemyPool(b) {
    if (G.mode === 'dm') {
        return [G.player, ...(G.allies || []), ...(G.bots || [])].filter(t => t && t !== b);
    }
    if (b.team === 'bot') {
        return [G.player, ...(G.allies || [])].filter(Boolean);
    }
    return (G.bots || []).filter(Boolean);
}

function findIsidaHealTarget(b) {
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

function getBotRangeRole(gun) {
    if (!gun) return 'mid';
    if (gun.isIsida || gun.isFlame || gun.isFreeze) return 'short';
    const range = gun.range || 700;
    const ideal = gun.ideal || 270;
    if (range >= 1400 || ideal >= 400) return 'long';
    if (range <= 800 || ideal <= 165) return 'short';
    return 'mid';
}

function ensureBotBaseAnchor(b) {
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

function findPriorityEnemyTarget(b, role = 'mid') {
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

function pickRoamGoal(b, role = 'mid') {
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

function choosePointOfInterest(b, enemyTarget, role, baseAnchor) {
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

export function updateBot(b, dt) {
    if (!b.alive || b.dead) return;
    if (b.slowTimer > 0) b.slowTimer = Math.max(0, b.slowTimer - dt);
    if (b._lockTimer > 0) b._lockTimer = Math.max(0, b._lockTimer - dt);
    if (b._poiHoldTimer > 0) b._poiHoldTimer = Math.max(0, b._poiHoldTimer - dt);
    if (b.spawnTimer > 0) return;

    if (typeof b.vx !== 'number') b.vx = 0;
    if (typeof b.vy !== 'number') b.vy = 0;
    if (typeof b._repathTimer !== 'number') b._repathTimer = 0;
    if (typeof b._unjamTimer !== 'number') b._unjamTimer = 0;

    if (b.strafeTimer > 0) {
        b.strafeTimer -= dt;
    } else {
        b.strafe = Math.random() < 0.5 ? 1 : -1;
        b.strafeTimer = 2.8 + Math.random() * 2.0;
    }

    if (typeof b._lastCheckX !== 'number') {
        b._lastCheckX = b.x;
        b._lastCheckY = b.y;
        b._stuckTimer = 0;
    }
    const moved = Math.hypot(b.x - b._lastCheckX, b.y - b._lastCheckY);
    if (moved < 20) {
        b._stuckTimer += dt;
    } else {
        b._lastCheckX = b.x;
        b._lastCheckY = b.y;
        b._stuckTimer = 0;
    }

    const isIsida = !!(b.gun && b.gun.isIsida);
    const role = getBotRangeRole(b.gun);
    const closeGun = role === 'short';
    const baseAnchor = ensureBotBaseAnchor(b);

    if (b._stuckTimer > 0.75) {
        b._stuckSpotX = b.x;
        b._stuckSpotY = b.y;
        b._unjamTimer = 0.85;
        b._unjamAng = getUnjamHeading(b);
        b._path = null;
        b._repathTimer = 0;
        b._stuckTimer = 0;
        b._lastCheckX = b.x;
        b._lastCheckY = b.y;
        b._lockedEnemy = null;
        b._lockTimer = 0;
        if (!b._activeTarget) {
            b._roamGoal = pickRoamGoal(b, role);
        }
    }

    let healTarget = null;
    let enemyTarget = null;

    if (isIsida) {
        healTarget = findIsidaHealTarget(b);
        if (!healTarget) {
            enemyTarget = findPriorityEnemyTarget(b, role);
        }
    } else {
        enemyTarget = findPriorityEnemyTarget(b, role);
    }

    const hasLosFn = (x1, y1, x2, y2) => typeof hasMapLineOfSight === 'function'
        ? hasMapLineOfSight(x1, y1, x2, y2)
        : hasLOS(x1, y1, x2, y2);

    if (enemyTarget && hasLosFn(b.x, b.y, enemyTarget.x, enemyTarget.y)) {
        b._lastKnownEnemyPos = { x: enemyTarget.x, y: enemyTarget.y, timer: 3.0 };
    } else if (b._lastKnownEnemyPos) {
        b._lastKnownEnemyPos.timer -= dt;
        if (b._lastKnownEnemyPos.timer <= 0) {
            b._lastKnownEnemyPos = null;
        }
    }

    choosePointOfInterest(b, enemyTarget, role, baseAnchor);

    const goalObj = (isIsida && healTarget)
        ? healTarget
        : (enemyTarget || b._lastKnownEnemyPos || null);

    if (!goalObj && (!b._roamGoal || Math.hypot(b._roamGoal.x - b.x, b._roamGoal.y - b.y) < 130)) {
        b._roamGoal = pickRoamGoal(b, role);
    }
    const goalPos = goalObj ? { x: goalObj.x, y: goalObj.y } : b._roamGoal;

    b._repathTimer = Math.max(0, b._repathTimer - dt);
     const targetMoved = b._lastGoalPos
        ? Math.hypot(goalPos.x - b._lastGoalPos.x, goalPos.y - b._lastGoalPos.y) > 300
        : true;

    if (!b._path || b._path.length === 0 || b._repathTimer <= 0 || targetMoved) {
        b._path = findAStarPath(b, goalPos.x, goalPos.y);
        b._lastGoalPos = { x: goalPos.x, y: goalPos.y };
        b._repathTimer = 1.5;
    }

    while (b._path && b._path.length > 1) {
        const pt = b._path[0];
        if (Math.hypot(pt.x - b.x, pt.y - b.y) < 85) {
            b._path.shift();
        } else {
            break;
        }
    }

    let mvx = 0;
    let mvy = 0;
    let shouldFire = false;

    if (isIsida && healTarget) {
        const dx = healTarget.x - b.x;
        const dy = healTarget.y - b.y;
        const dist = Math.hypot(dx, dy) || 1;
        const angToAlly = Math.atan2(dy, dx);
        const hasLine = hasLosFn(b.x, b.y, healTarget.x, healTarget.y);
        const maxHealRange = ((b.gun && b.gun.range) ? b.gun.range : 180) + (healTarget.r || 24);
        const cone = (b.gun && b.gun.beamCone) ? b.gun.beamCone * 1.15 : 0.48;

        b._poiX = healTarget.x;
        b._poiY = healTarget.y;
        b._poiHoldTimer = 1.5;

        if (hasLine) {
            if (dist > maxHealRange * 0.78) {
                mvx = dx / dist;
                mvy = dy / dist;
            }
            if (dist <= maxHealRange && angleDiff(b.turretAngle, angToAlly) <= cone) {
                shouldFire = true;
            }
        } else {
            const wp = (b._path && b._path[0]) || healTarget;
            const wdx = wp.x - b.x;
            const wdy = wp.y - b.y;
            const wdist = Math.hypot(wdx, wdy) || 1;
            mvx = wdx / wdist;
            mvy = wdy / wdist;
        }
    } else if (enemyTarget) {
        const dx = enemyTarget.x - b.x;
        const dy = enemyTarget.y - b.y;
        const dist = Math.hypot(dx, dy) || 1;
        const angToEnemy = Math.atan2(dy, dx);
        const hasLine = hasLosFn(b.x, b.y, enemyTarget.x, enemyTarget.y);
        const gunRange = (b.gun && b.gun.range) ? b.gun.range : 700;
        const effectiveMaxRange = gunRange + (enemyTarget.r || 24);

        if (role === 'long') {
            const distFromBase = Math.hypot(b.x - baseAnchor.x, b.y - baseAnchor.y);
            const maxLeashFromBase = 360;

            if (distFromBase > maxLeashFromBase + 45) {
                const toBaseX = baseAnchor.x - b.x;
                const toBaseY = baseAnchor.y - b.y;
                const bDist = Math.hypot(toBaseX, toBaseY) || 1;
                mvx = (toBaseX / bDist) * 0.65;
                mvy = (toBaseY / bDist) * 0.65;
            } else if (hasLine) {
                const dirX = dx / dist;
                const dirY = dy / dist;
                let radial = 0;
                if (dist > effectiveMaxRange * 0.92) radial = 0.25;
                else if (dist < 220) radial = -0.25;

                if (radial !== 0) {
                    mvx = dirX * radial;
                    mvy = dirY * radial;
                }
            } else if (distFromBase > 110) {
                const wp = (b._path && b._path[0]) || baseAnchor;
                const wdx = wp.x - b.x;
                const wdy = wp.y - b.y;
                const wdist = Math.hypot(wdx, wdy) || 1;
                if (wdist > 65) {
                    mvx = (wdx / wdist) * 0.5;
                    mvy = (wdy / wdist) * 0.5;
                }
            }

            if (hasLine && dist <= effectiveMaxRange && angleDiff(b.turretAngle, angToEnemy) <= 0.22) {
                shouldFire = true;
            }
        } else if (closeGun) {
            if (hasLine) {
                const closeTargetDist = Math.min(85, ((b.gun && b.gun.ideal) ? b.gun.ideal * 0.55 : 85));
                const dirX = dx / dist;
                const dirY = dy / dist;

                if (dist > closeTargetDist + 25) {
                    mvx = dirX;
                    mvy = dirY;
                } else if (dist < closeTargetDist - 25) {
                    mvx = -dirX * 0.45;
                    mvy = -dirY * 0.45;
                }

                if (dist <= effectiveMaxRange && angleDiff(b.turretAngle, angToEnemy) <= 0.55) {
                    shouldFire = true;
                }
            } else {
                const wp = (b._path && b._path[0]) || enemyTarget;
                const wdx = wp.x - b.x;
                const wdy = wp.y - b.y;
                const wdist = Math.hypot(wdx, wdy) || 1;
                mvx = wdx / wdist;
                mvy = wdy / wdist;
            }
        } else {
            if (hasLine) {
                const ideal = (b.gun && b.gun.ideal) ? b.gun.ideal : 270;
                const dirX = dx / dist;
                const dirY = dy / dist;
                let radial = 0;
                if (dist > ideal + 115) radial = 0.7;
                else if (dist < ideal - 115) radial = -0.45;

                if (radial !== 0) {
                    mvx = dirX * radial;
                    mvy = dirY * radial;
                }

                if (dist <= effectiveMaxRange && angleDiff(b.turretAngle, angToEnemy) <= 0.24) {
                    shouldFire = true;
                }
            } else {
                const wp = (b._path && b._path[0]) || enemyTarget;
                const wdx = wp.x - b.x;
                const wdy = wp.y - b.y;
                const wdist = Math.hypot(wdx, wdy) || 1;
                mvx = wdx / wdist;
                mvy = wdy / wdist;
            }
        }
    } else {
        const wp = (b._path && b._path[0]) || b._roamGoal || baseAnchor;
        const wdx = wp.x - b.x;
        const wdy = wp.y - b.y;
        const wdist = Math.hypot(wdx, wdy) || 1;
        if (wdist > 60) {
            mvx = wdx / wdist;
            mvy = wdy / wdist;
        }
        shouldFire = false;
    }

    const baseMaxSpeed = (b.hull && b.hull.speed) ? b.hull.speed : 130;
    const turnRate = (b.hull && b.hull.turnRate) ? b.hull.turnRate : 1.8;
    const speedMult = (b.slowTimer > 0 ? 0.4 : 1) * (inWater(b) ? 0.5 : 1);
    const maxSpeed = baseMaxSpeed * speedMult;

    const moveMag = Math.hypot(mvx, mvy);
    let desiredMoveAng = (typeof b._botMoveAng === 'number') ? b._botMoveAng : (b.angle || 0);
    let reverseDrive = false;

    if (b._unjamTimer > 0) {
        b._unjamTimer = Math.max(0, b._unjamTimer - dt);
        desiredMoveAng = b._unjamAng;
    } else if (moveMag > 0.08) {
        desiredMoveAng = Math.atan2(mvy, mvx);
        const forwardDot = Math.cos(b.angle) * (mvx / moveMag) + Math.sin(b.angle) * (mvy / moveMag);
        if (forwardDot < -0.35 && !closeGun) {
            reverseDrive = true;
        }
    }

    if (typeof b._botMoveAng !== 'number') b._botMoveAng = b.angle || 0;
    if (b._unjamTimer > 0 || moveMag > 0.08) {
        const smoothDiff = normAngle(desiredMoveAng - b._botMoveAng);
        b._botMoveAng = normAngle(b._botMoveAng + smoothDiff * (1 - Math.exp(-8.5 * dt)));
    }

    let desiredTurret = b.turretAngle;
    if (typeof b._poiX === 'number' && typeof b._poiY === 'number') {
        const pdx = b._poiX - b.x;
        const pdy = b._poiY - b.y;
        if (Math.hypot(pdx, pdy) > 8) {
            desiredTurret = Math.atan2(pdy, pdx);
        }
    }

    const baseGunTurnRate = (b.gun && typeof b.gun.turnRate === 'number') ? b.gun.turnRate : 2.0;
    const turretSlowMult = (b.slowTimer > 0) ? 0.35 : 1.0;
    const maxBotTurretSpeed = baseGunTurnRate * turretSlowMult;
    const botTurretAccel = maxBotTurretSpeed * 3.2;

    if (typeof stepTurretRotation === 'function') {
        stepTurretRotation(b, desiredTurret, maxBotTurretSpeed, dt, botTurretAccel, 0.015);
    } else {
        if (typeof b.turretTurnVel !== 'number') b.turretTurnVel = 0;
        const turretDelta = normAngle(desiredTurret - b.turretAngle);
        if (Math.abs(turretDelta) > 0.015) {
            const stopSpeed = Math.sqrt(Math.max(0, 2 * botTurretAccel * 0.65 * Math.abs(turretDelta)));
            const targetVel = Math.sign(turretDelta) * Math.min(maxBotTurretSpeed, stopSpeed);
            const maxVelDelta = botTurretAccel * dt;
            b.turretTurnVel += clamp(targetVel - b.turretTurnVel, -maxVelDelta, maxVelDelta);
            b.turretAngle = normAngle(b.turretAngle + b.turretTurnVel * dt);
        } else {
            b.turretTurnVel *= Math.exp(-10 * dt);
        }
    }

    if (shouldFire) {
        fire(b);
    } else if (isIsida) {
        b._isidaFiring = false;
        b._isidaIdleOrb = null;
    }

    if (typeof b.hullTurnVel !== 'number') b.hullTurnVel = 0;
    if (typeof b._botDriveSpeed !== 'number') b._botDriveSpeed = 0;

    const hullTurnMult = (inWater(b) ? 0.7 : 1) * (b.slowTimer > 0 ? 0.5 : 1);
    const effectiveTurnRate = turnRate * hullTurnMult;
    const hasMove = b._unjamTimer > 0 || moveMag > 0.08;

    if (hasMove) {
        const hullTargetAng = reverseDrive ? b.angle : desiredMoveAng;
        const hullDelta = normAngle(hullTargetAng - b.angle);
        const desiredTurnVel = clamp(hullDelta * 4.5, -effectiveTurnRate, effectiveTurnRate);
        const turnAccel = Math.max(3.5, effectiveTurnRate * 5.0);
        b.hullTurnVel += clamp(desiredTurnVel - b.hullTurnVel, -turnAccel * dt, turnAccel * dt);
    } else {
        const turnDecel = Math.max(5.0, effectiveTurnRate * 7.5);
        b.hullTurnVel += clamp(-b.hullTurnVel, -turnDecel * dt, turnDecel * dt);
    }
    b.angle = normAngle(b.angle + b.hullTurnVel * dt);

    if (typeof b._knockbackTimer === 'number' && b._knockbackTimer > 0) {
        b._knockbackTimer = Math.max(0, b._knockbackTimer - dt);
        b.vx *= Math.pow(0.25, dt);
        b.vy *= Math.pow(0.25, dt);
        b._botDriveSpeed = b.vx * Math.cos(b.angle) + b.vy * Math.sin(b.angle);
    } else {
        const alignFactor = reverseDrive ? 1 : Math.max(0.18, Math.cos(normAngle(b._botMoveAng - b.angle)));
        const dirSign = reverseDrive ? -1 : 1;
        const revScale = reverseDrive ? 0.72 : 1.0;
        const targetDriveSpeed = hasMove
            ? dirSign * maxSpeed * (b._unjamTimer > 0 ? 1 : Math.min(1, moveMag)) * revScale * alignFactor
            : 0;

        const driveAccel = hasMove ? (maxSpeed * 3.1) : (maxSpeed * 3.6);
        b._botDriveSpeed += clamp(targetDriveSpeed - b._botDriveSpeed, -driveAccel * dt, driveAccel * dt);

        const targetVx = Math.cos(b.angle) * b._botDriveSpeed;
        const targetVy = Math.sin(b.angle) * b._botDriveSpeed;
        const blend = 1 - Math.exp(-8.0 * dt);
        b.vx += (targetVx - b.vx) * blend;
        b.vy += (targetVy - b.vy) * blend;
    }

    b.x += b.vx * dt;
    b.y += b.vy * dt;

    clampToMap(b);
}

export function moveTowards(b, tx, ty, dt) {
    const dx = tx - b.x;
    const dy = ty - b.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 10) {
        const targetAngle = Math.atan2(dy, dx);
        const turnRate = (b.hull && b.hull.turnRate) ? b.hull.turnRate : 1.8;
        const delta = normAngle(targetAngle - b.angle);
        b.angle = normAngle(b.angle + clamp(delta, -turnRate * 2.2 * dt, turnRate * 2.2 * dt));
        b.x += Math.cos(b.angle) * b.hull.speed * 0.6 * dt;
        b.y += Math.sin(b.angle) * b.hull.speed * 0.6 * dt;
    }
}