// Навигационная сетка и A* для ботов.
import { G } from '../../state.js';
import { clamp } from '../../utils.js';
import { normAngle } from '../../geometry.js';
import { pointInPolygon } from '../../xml-parser.js';
import { toLocalProp, toWorldOffset, propBlocksPoint } from '../../physics.js';

// Мелкая сетка нужна для узких коридоров/карт вроде Ring: на 84 px клетки
// центры попадали в препятствия и сетка распадалась на несвязанные части.
const NAV_CELL = 36;
const NAV_CLEARANCE = 4;
// Мамонт (r≈35) не должен раздувать общую сетку: в узком кольце 100 px
// это сдвигало единственную проходимую колонку за пределы клеток и все
// боты обходили карту только слева. Для навигации берём разумный потолок.
const NAV_MAX_GRID_RADIUS = 30;

const NAV_GRID = {
    key: '',
    mapRef: null,
    cell: NAV_CELL,
    cols: 0,
    rows: 0,
    walkable: null,
    wallPenalty: null,
    nearestWalkable: null,
    comp: null,
    compCount: 0
};

const SCRATCH = {
    size: 0,
    gScore: null,
    fScore: null,
    cameFrom: null,
    state: null,
    heap: null,
    heapPos: null,
    tankPenalty: null,
    heapSize: 0
};

const DIRS = [
    [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]
];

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

function buildNearestWalkable(walkable, cols, rows) {
    const total = cols * rows;
    const nearest = new Int32Array(total);
    nearest.fill(-1);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    for (let i = 0; i < total; i++) {
        if (walkable[i]) {
            nearest[i] = i;
            queue[tail++] = i;
        }
    }

    while (head < tail) {
        const cur = queue[head++];
        const cr = Math.floor(cur / cols);
        const cc = cur % cols;
        const src = nearest[cur];
        for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
                if (dr === 0 && dc === 0) continue;
                const nr = cr + dr;
                const nc = cc + dc;
                if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
                const nIdx = nr * cols + nc;
                if (nearest[nIdx] !== -1) continue;
                nearest[nIdx] = src;
                queue[tail++] = nIdx;
            }
        }
    }

    return nearest;
}

export function ensureNavGrid(botRadius = 24) {
    if (!G.map) return null;
    const propsCount = Array.isArray(G.map.props) ? G.map.props.length : 0;
    const boundaryLen = Array.isArray(G.map.boundary) ? G.map.boundary.length : 0;

    // Одна сетка на карту: строим её под самый крупный корпус в бою.
    // Иначе у ботов разных корпусов сетка пересобирается несколько раз в секунду.
    let gridRadius = botRadius;
    for (const t of [...(G.bots || []), ...(G.allies || [])]) {
        if (t && typeof t.r === 'number' && t.r > gridRadius) gridRadius = t.r;
    }
    if (gridRadius > NAV_MAX_GRID_RADIUS) gridRadius = NAV_MAX_GRID_RADIUS;

    const key = `${Math.round(G.map.w)}x${Math.round(G.map.h)}|p:${propsCount}|b:${boundaryLen}|r:${Math.ceil(gridRadius)}`;
    if (NAV_GRID.mapRef === G.map && NAV_GRID.key === key && NAV_GRID.walkable) {
        return NAV_GRID;
    }

    const cell = NAV_CELL;
    const cols = Math.max(4, Math.ceil(G.map.w / cell));
    const rows = Math.max(4, Math.ceil(G.map.h / cell));
    const total = cols * rows;
    const walkable = new Uint8Array(total);
    const wallPenalty = new Float32Array(total);

    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const wx = (c + 0.5) * cell;
            const wy = (r + 0.5) * cell;
            const idx = r * cols + c;
            if (!isPointBlockedForBot(wx, wy, gridRadius, NAV_CLEARANCE)) {
                walkable[idx] = 1;
                const clear = getMinWallClearance(wx, wy);
                wallPenalty[idx] = clear < 105 ? (105 - clear) * 3.0 : 0;
            }
        }
    }

    NAV_GRID.mapRef = G.map;
    NAV_GRID.key = key;
    NAV_GRID.cell = cell;
    NAV_GRID.cols = cols;
    NAV_GRID.rows = rows;
    NAV_GRID.walkable = walkable;
    NAV_GRID.wallPenalty = wallPenalty;
    NAV_GRID.nearestWalkable = buildNearestWalkable(walkable, cols, rows);

    // Метки связности: по ним боты не выбирают цели и точки маршрута
    // в изолированных областях карты (иначе A* возвращал путь в стартовую
    // клетку и бот вечно топтался на месте).
    const comp = new Int32Array(total);
    const queue = new Int32Array(total);
    let compCount = 0;
    for (let i = 0; i < total; i++) {
        if (!walkable[i] || comp[i]) continue;
        compCount++;
        let head = 0;
        let tail = 0;
        queue[tail++] = i;
        comp[i] = compCount;
        while (head < tail) {
            const cur = queue[head++];
            const cr = Math.floor(cur / cols);
            const cc = cur % cols;
            if (cc + 1 < cols) {
                const ni = cur + 1;
                if (walkable[ni] && !comp[ni]) {
                    comp[ni] = compCount;
                    queue[tail++] = ni;
                }
            }
            if (cc > 0) {
                const ni = cur - 1;
                if (walkable[ni] && !comp[ni]) {
                    comp[ni] = compCount;
                    queue[tail++] = ni;
                }
            }
            if (cr + 1 < rows) {
                const ni = cur + cols;
                if (walkable[ni] && !comp[ni]) {
                    comp[ni] = compCount;
                    queue[tail++] = ni;
                }
            }
            if (cr > 0) {
                const ni = cur - cols;
                if (walkable[ni] && !comp[ni]) {
                    comp[ni] = compCount;
                    queue[tail++] = ni;
                }
            }
        }
    }
    NAV_GRID.comp = comp;
    NAV_GRID.compCount = compCount;
    return NAV_GRID;
}

export function getNavComponentAt(grid, x, y) {
    if (!grid || !grid.comp) return 0;
    const cell = grid.cell;
    const c = clamp(Math.floor(x / cell), 0, grid.cols - 1);
    const r = clamp(Math.floor(y / cell), 0, grid.rows - 1);
    let idx = r * grid.cols + c;
    if (!grid.walkable[idx]) {
        idx = grid.nearestWalkable ? grid.nearestWalkable[idx] : -1;
    }
    return idx >= 0 ? grid.comp[idx] : 0;
}

export function isPointReachableForBot(b, x, y) {
    const grid = ensureNavGrid(b.r || 24);
    if (!grid || !grid.comp) return true;
    const a = getNavComponentAt(grid, b.x, b.y);
    const c = getNavComponentAt(grid, x, y);
    if (!a || !c) return true;
    return a === c;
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
    const cols = grid.cols;
    const rows = grid.rows;
    const idx = clamp(r0, 0, rows - 1) * cols + clamp(c0, 0, cols - 1);
    if (grid.walkable[idx]) return { c: c0, r: r0 };

    const nearIdx = grid.nearestWalkable ? grid.nearestWalkable[idx] : -1;
    if (nearIdx < 0) return null;
    return {
        c: nearIdx % cols,
        r: Math.floor(nearIdx / cols)
    };
}

function isSolidPoint(x, y) {
    if (!G.map || !Array.isArray(G.map.props)) return false;
    for (const p of G.map.props) {
        if (!p || !p.solid || p.isBorder) continue;
        if (propBlocksPoint(x, y, p, 0)) return true;
    }
    return false;
}

function isSolidLineClear(x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.001) return !isSolidPoint(x1, y1);
    const steps = Math.max(1, Math.ceil(dist / 20));
    for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        if (isSolidPoint(x1 + dx * t, y1 + dy * t)) return false;
    }
    return true;
}

// Подбирает проходимую клетку рядом с точкой так, чтобы между ними не было
// стены/препятствия. Иначе у тонкого препятствия можно выбрать клетку по
// другую сторону.
function findVisibleWalkableCell(grid, x, y) {
    const raw = worldToCell(grid, x, y);
    const cols = grid.cols;
    const rows = grid.rows;
    const rawCenter = cellToWorld(grid, raw.c, raw.r);

    if (grid.walkable[raw.r * cols + raw.c] && isSolidLineClear(x, y, rawCenter.x, rawCenter.y)) {
        return raw;
    }

    for (let ring = 1; ring <= 5; ring++) {
        let best = null;
        let bestD2 = Infinity;
        for (let r = raw.r - ring; r <= raw.r + ring; r++) {
            if (r < 0 || r >= rows) continue;
            for (let c = raw.c - ring; c <= raw.c + ring; c++) {
                if (c < 0 || c >= cols) continue;
                if (Math.max(Math.abs(r - raw.r), Math.abs(c - raw.c)) !== ring) continue;
                if (!grid.walkable[r * cols + c]) continue;
                const wx = (c + 0.5) * grid.cell;
                const wy = (r + 0.5) * grid.cell;
                const d2 = (wx - x) * (wx - x) + (wy - y) * (wy - y);
                if (d2 >= bestD2) continue;
                if (!isSolidLineClear(x, y, wx, wy)) continue;
                bestD2 = d2;
                best = { c, r };
            }
        }
        if (best) return best;
    }

    return findNearestWalkableCell(grid, raw.c, raw.r);
}

export function isSegmentClearForBot(x1, y1, x2, y2, r, margin = 4) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.001) return !isPointBlockedForBot(x1, y1, r, margin);
    const step = Math.max(22, (r || 24) * 1.15);
    const steps = Math.max(1, Math.ceil(dist / step));
    for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        if (isPointBlockedForBot(x1 + dx * t, y1 + dy * t, r, margin)) return false;
    }
    return true;
}

function smoothPath(points, r) {
    if (!points || points.length <= 2) return points;
    const out = [points[0]];
    let anchor = 0;

    while (anchor < points.length - 1) {
        let next = anchor + 1;
        const maxSkip = Math.min(points.length - 1, anchor + 8);
        for (let j = maxSkip; j > anchor + 1; j--) {
            if (isSegmentClearForBot(
                points[anchor].x, points[anchor].y,
                points[j].x, points[j].y,
                r, 4
            )) {
                next = j;
                break;
            }
        }
        out.push(points[next]);
        anchor = next;
    }

    return out;
}

function ensureScratch(size) {
    if (SCRATCH.size === size && SCRATCH.gScore) return SCRATCH;
    SCRATCH.size = size;
    SCRATCH.gScore = new Float32Array(size);
    SCRATCH.fScore = new Float32Array(size);
    SCRATCH.cameFrom = new Int32Array(size);
    SCRATCH.state = new Uint8Array(size);
    SCRATCH.heap = new Int32Array(size);
    SCRATCH.heapPos = new Int32Array(size);
    SCRATCH.tankPenalty = new Float32Array(size);
    SCRATCH.heapSize = 0;
    return SCRATCH;
}

function heapInsertOrDecrease(sc, idx) {
    const heap = sc.heap;
    const heapPos = sc.heapPos;
    const f = sc.fScore;
    let i = heapPos[idx];
    if (i < 0) {
        i = sc.heapSize++;
        heap[i] = idx;
        heapPos[idx] = i;
    }

    const fIdx = f[idx];
    while (i > 0) {
        const p = (i - 1) >> 1;
        const pIdx = heap[p];
        if (f[pIdx] <= fIdx) break;
        heap[i] = pIdx;
        heapPos[pIdx] = i;
        i = p;
    }
    heap[i] = idx;
    heapPos[idx] = i;
}

function heapPop(sc) {
    const heap = sc.heap;
    const heapPos = sc.heapPos;
    const f = sc.fScore;
    const top = heap[0];
    heapPos[top] = -1;
    sc.heapSize--;

    if (sc.heapSize > 0) {
        const last = heap[sc.heapSize];
        let i = 0;
        while (true) {
            const left = i * 2 + 1;
            if (left >= sc.heapSize) break;
            const right = left + 1;
            let child = left;
            if (right < sc.heapSize && f[heap[right]] < f[heap[left]]) child = right;
            if (f[last] <= f[heap[child]]) break;
            heap[i] = heap[child];
            heapPos[heap[i]] = i;
            i = child;
        }
        heap[i] = last;
        heapPos[last] = i;
    }

    return top;
}

export function findAStarPath(b, targetX, targetY) {
    const grid = ensureNavGrid(b.r || 24);
    if (!grid) {
        const direct = [{ x: targetX, y: targetY }];
        direct.reached = true;
        return direct;
    }
    const radius = b.r || 24;

    // Если до цели можно доехать по прямой — не строим маршрут по сетке.
    if (!isPointBlockedForBot(targetX, targetY, radius, 4) &&
        isSegmentClearForBot(b.x, b.y, targetX, targetY, radius, 4)) {
        const direct = [{ x: targetX, y: targetY }];
        direct.reached = true;
        return direct;
    }

    const start = findVisibleWalkableCell(grid, b.x, b.y);
    const goal = findVisibleWalkableCell(grid, targetX, targetY);
    if (!start || !goal) {
        const empty = [];
        empty.reached = false;
        empty.unreachable = true;
        return empty;
    }

    const cols = grid.cols;
    const rows = grid.rows;
    const size = cols * rows;
    const startIdx0 = start.r * cols + start.c;
    const goalIdx0 = goal.r * cols + goal.c;
    if (grid.comp && grid.comp[startIdx0] !== grid.comp[goalIdx0]) {
        const empty = [];
        empty.reached = false;
        empty.unreachable = true;
        return empty;
    }
    const sc = ensureScratch(size);
    const { gScore, fScore, cameFrom, state, heap, heapPos, tankPenalty } = sc;

    gScore.fill(Infinity);
    fScore.fill(Infinity);
    cameFrom.fill(-1);
    state.fill(0);
    heapPos.fill(-1);
    tankPenalty.fill(0);
    sc.heapSize = 0;

    const cell = grid.cell;

    // Штрафы за близость к другим танкам считаем только в локальных
    // окрестностях танков, а не перебором каждой клетки карты.
    const allTanks = [G.player, ...(G.allies || []), ...(G.bots || [])];
    for (const other of allTanks) {
        if (!other || other === b || !other.alive || other.dead || (other.spawnTimer || 0) > 0) continue;
        const rad = 185;
        const minC = Math.max(0, Math.floor((other.x - rad) / cell));
        const maxC = Math.min(cols - 1, Math.floor((other.x + rad) / cell));
        const minR = Math.max(0, Math.floor((other.y - rad) / cell));
        const maxR = Math.min(rows - 1, Math.floor((other.y + rad) / cell));
        for (let rr = minR; rr <= maxR; rr++) {
            const wy = (rr + 0.5) * cell;
            const ddy = wy - other.y;
            for (let cc = minC; cc <= maxC; cc++) {
                const wx = (cc + 0.5) * cell;
                const d = Math.hypot(wx - other.x, ddy);
                if (d < rad) tankPenalty[rr * cols + cc] += (rad - d) * 0.05;
            }
        }
    }

    if (typeof b._stuckSpotX === 'number' && typeof b._stuckSpotY === 'number') {
        const rad = 210;
        const minC = Math.max(0, Math.floor((b._stuckSpotX - rad) / cell));
        const maxC = Math.min(cols - 1, Math.floor((b._stuckSpotX + rad) / cell));
        const minR = Math.max(0, Math.floor((b._stuckSpotY - rad) / cell));
        const maxR = Math.min(rows - 1, Math.floor((b._stuckSpotY + rad) / cell));
        for (let rr = minR; rr <= maxR; rr++) {
            const wy = (rr + 0.5) * cell;
            const ddy = wy - b._stuckSpotY;
            for (let cc = minC; cc <= maxC; cc++) {
                const wx = (cc + 0.5) * cell;
                const d = Math.hypot(wx - b._stuckSpotX, ddy);
                if (d < rad) tankPenalty[rr * cols + cc] += (rad - d) * 0.08;
            }
        }
    }

    const startIdx = start.r * cols + start.c;
    const goalIdx = goal.r * cols + goal.c;
    gScore[startIdx] = 0;
    fScore[startIdx] = Math.hypot(goal.c - start.c, goal.r - start.r);
    state[startIdx] = 1;
    heap[0] = startIdx;
    heapPos[startIdx] = 0;
    sc.heapSize = 1;

    let iterations = 0;
    const maxIterations = Math.min(Math.max(size * 2, 600), 8000);
    let foundGoal = startIdx === goalIdx;
    let bestIdx = startIdx;
    let bestH = fScore[startIdx];

    while (sc.heapSize > 0 && iterations++ < maxIterations) {
        const cur = heapPop(sc);
        state[cur] = 2;

        if (cur === goalIdx) {
            foundGoal = true;
            bestIdx = cur;
            break;
        }

        const cr = Math.floor(cur / cols);
        const cc = cur % cols;
        const curH = Math.hypot(goal.c - cc, goal.r - cr);
        if (curH < bestH) {
            bestH = curH;
            bestIdx = cur;
        }

        for (let di = 0; di < DIRS.length; di++) {
            const dir = DIRS[di];
            const dc = dir[0];
            const dr = dir[1];
            const nc = cc + dc;
            const nr = cr + dr;
            if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
            const nIdx = nr * cols + nc;
            if (state[nIdx] === 2 || !grid.walkable[nIdx]) continue;

            if (dc !== 0 && dr !== 0) {
                if (!grid.walkable[cr * cols + nc] || !grid.walkable[nr * cols + cc]) continue;
            }

            const tentativeG = gScore[cur] + dir[2] +
                grid.wallPenalty[nIdx] * 0.05 + tankPenalty[nIdx];
            if (tentativeG < gScore[nIdx]) {
                cameFrom[nIdx] = cur;
                gScore[nIdx] = tentativeG;
                fScore[nIdx] = tentativeG + Math.hypot(goal.c - nc, goal.r - nr);
                if (state[nIdx] === 0) state[nIdx] = 1;
                heapInsertOrDecrease(sc, nIdx);
            }
        }
    }

    const pts = [];
    let trace = foundGoal ? goalIdx : bestIdx;
    while (trace !== -1 && trace !== startIdx) {
        const tr = Math.floor(trace / cols);
        const tc = trace % cols;
        pts.push(cellToWorld(grid, tc, tr));
        trace = cameFrom[trace];
    }
    pts.reverse();

    if (pts.length === 0) {
        // Стартовая клетка уже ближайшая достижимая — возвращаем её центр,
        // чтобы бот не толкался в стену по прямой к недостижимой цели.
        pts.push(cellToWorld(grid, start.c, start.r));
    }

    const smoothed = smoothPath(pts, radius);
    const last = smoothed[smoothed.length - 1];
    if (Math.hypot(last.x - targetX, last.y - targetY) > 1 &&
        !isPointBlockedForBot(targetX, targetY, radius, 4) &&
        isSegmentClearForBot(last.x, last.y, targetX, targetY, radius, 4)) {
        smoothed.push({ x: targetX, y: targetY });
    }
    smoothed.reached = foundGoal;
    smoothed.unreachable = !foundGoal;
    return smoothed;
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
        if (!isPointBlockedForBot(tx, ty, b.r, 4)) {
            return ang;
        }
    }

    return baseAng;
}
