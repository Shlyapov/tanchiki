// Навигационная сетка и A* для ботов.
import { G } from '../../state.js';
import { clamp } from '../../utils.js';
import { normAngle } from '../../geometry.js';
import { pointInPolygon } from '../../xml-parser.js';
import { toLocalProp, toWorldOffset, propBlocksPoint } from '../../physics.js';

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

export function ensureNavGrid(botRadius = 24) {
    if (!G.map) return null;
    const propsCount = Array.isArray(G.map.props) ? G.map.props.length : 0;
    const boundaryLen = Array.isArray(G.map.boundary) ? G.map.boundary.length : 0;

    // Одна сетка на карту: строим её под самый крупный корпус в бою.
    // Иначе у ботов разных корпусов сетка пересобирается несколько раз в секунду.
    let gridRadius = botRadius;
    for (const t of [ ...(G.bots || []), ...(G.allies || []) ]) {
        if (t && typeof t.r === 'number' && t.r > gridRadius) gridRadius = t.r;
    }

    const key = `${G.map.w}x${G.map.h}|p:${propsCount}|b:${boundaryLen}|r:${Math.ceil(gridRadius)}`;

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
            if (!isPointBlockedForBot(wx, wy, gridRadius, 20)) {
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

export function cellToWorld(grid, c, r) {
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

export function findAStarPath(b, targetX, targetY) {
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

export function getUnjamHeading(b) {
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
