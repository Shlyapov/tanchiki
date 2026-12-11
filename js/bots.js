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

function isPointBlockedForBot(cx, cy, r, marginExtra = 20) {
    if (!G.map) return true;
    const rad = (r || 24) + marginExtra;
    const borderPad = rad + 12;

    if (cx < borderPad || cx > G.map.w - borderPad || cy < borderPad || cy > G.map.h - borderPad) {
        return true;
    }

    if (Array.isArray(G.map.boundary) && G.map.boundary.length >= 3 && typeof pointInPolygon === 'function') {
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
            if (!p || !p.solid) continue;
            if (p.shape === 'rect') {
                const loc = typeof toLocalProp === 'function'
                    ? toLocalProp(cx, cy, p)
                    : { x: cx - p.x, y: cy - p.y };
                const nx = clamp(loc.x, -p.w / 2, p.w / 2);
                const ny = clamp(loc.y, -p.h / 2, p.h / 2);
                if (Math.hypot(loc.x - nx, loc.y - ny) < rad) {
                    return true;
                }
            } else {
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
        if (!p || !p.solid) continue;
        let d = 200;
        if (p.shape === 'rect') {
            const loc = typeof toLocalProp === 'function'
                ? toLocalProp(cx, cy, p)
                : { x: cx - p.x, y: cy - p.y };
            const nx = clamp(loc.x, -p.w / 2, p.w / 2);
            const ny = clamp(loc.y, -p.h / 2, p.h / 2);
            d = Math.hypot(loc.x - nx, loc.y - ny);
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
            // Штрафуем точку застревания, чтобы бот не возвращался туда сразу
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

    // Отталкиваемся от ближайших пропов и выбираем направление, где нет преграды впереди на 90px
    if (G.map && Array.isArray(G.map.props)) {
        for (const p of G.map.props) {
            if (!p || !p.solid) continue;
            let dx = b.x - p.x;
            let dy = b.y - p.y;
            if (p.shape === 'rect' && typeof toLocalProp === 'function' && typeof toWorldOffset === 'function') {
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

    // Проверяем веер вокруг выбранного вектора, чтобы не ткнуться в соседний луч крестовины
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
    const all = [G.player, ...(G.allies || []), ...(G.bots || [])].filter(Boolean);
    const sameTeamFn = (typeof isSameTeam === 'function')
        ? (x, y) => isSameTeam(x, y)
        : (x, y) => x.team === y.team;
    return all.filter(t => t !== b && sameTeamFn(b, t) && t.alive && !t.dead && (t.spawnTimer || 0) <= 0);
}

function getEnemyPool(b) {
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
            : (typeof hasLOS === 'function' ? hasLOS(b.x, b.y, a.x, a.y) : true);
        const hpRatio = a.hp / maxHp;

        const score = dist * (los ? 0.6 : 1.1) + hpRatio * 550;
        if (score < bestScore) {
            bestScore = score;
            bestAlly = a;
        }
    }

    return bestAlly;
}

function findPriorityEnemyTarget(b) {
    const enemies = getEnemyPool(b);
    let bestEnemy = null;
    let bestScore = Infinity;

    for (const e of enemies) {
        if (!e || !e.alive || e.dead || e.spawnTimer > 0) continue;
        const dist = Math.hypot(e.x - b.x, e.y - b.y);
        const los = typeof hasMapLineOfSight === 'function'
            ? hasMapLineOfSight(b.x, b.y, e.x, e.y)
            : (typeof hasLOS === 'function' ? hasLOS(b.x, b.y, e.x, e.y) : true);
        const hpFactor = (e.hp || 100) / (e.maxHp || 100);

        const score = dist * (los ? 0.65 : 1.25) + hpFactor * 220;
        if (score < bestScore) {
            bestScore = score;
            bestEnemy = e;
        }
    }

    return bestEnemy;
}

function isCloseRangeGun(gun) {
    if (!gun) return false;
    if (gun.isIsida) return true;
    const r = gun.range || 300;
    return r <= 360 || Boolean(gun.isFlame || gun.isFreeze);
}

function pickRoamGoal(b) {
    const grid = ensureNavGrid(b.r || 24);
    if (!grid) return { x: (G.map?.w || 2000) * 0.5, y: (G.map?.h || 1500) * 0.5 };
    const walkablePts = [];
    for (let r = 0; r < grid.rows; r++) {
        for (let c = 0; c < grid.cols; c++) {
            if (!grid.walkable[r * grid.cols + c]) continue;
            const pt = cellToWorld(grid, c, r);
            if (Math.hypot(pt.x - b.x, pt.y - b.y) > 350) {
                walkablePts.push(pt);
            }
        }
    }
    if (walkablePts.length > 0) {
        return walkablePts[Math.floor(Math.random() * walkablePts.length)];
    }
    return { x: G.map.w * 0.5, y: G.map.h * 0.5 };
}

function updateBot(b, dt) {
    if (!b.alive || b.dead) return;
    if (b.slowTimer > 0) b.slowTimer = Math.max(0, b.slowTimer - dt);
    if (b.spawnTimer > 0) return;

    if (typeof b.vx !== 'number') b.vx = 0;
    if (typeof b.vy !== 'number') b.vy = 0;
    if (typeof b._repathTimer !== 'number') b._repathTimer = 0;
    if (typeof b._unjamTimer !== 'number') b._unjamTimer = 0;

    if (b.strafeTimer > 0) {
        b.strafeTimer -= dt;
    } else {
        b.strafe = Math.random() < 0.5 ? 1 : -1;
        b.strafeTimer = 1.5 + Math.random() * 1.8;
    }

    if (typeof b._lastCheckX !== 'number') {
        b._lastCheckX = b.x;
        b._lastCheckY = b.y;
        b._stuckTimer = 0;
    }
    const moved = Math.hypot(b.x - b._lastCheckX, b.y - b._lastCheckY);
    if (moved < 24) {
        b._stuckTimer += dt;
    } else {
        b._lastCheckX = b.x;
        b._lastCheckY = b.y;
        b._stuckTimer = 0;
    }

    if (b._stuckTimer > 0.5) {
        b._stuckSpotX = b.x;
        b._stuckSpotY = b.y;
        b._unjamTimer = 0.9;
        b._unjamAng = getUnjamHeading(b);
        b._path = null;
        b._repathTimer = 0;
        b._stuckTimer = 0;
        b._lastCheckX = b.x;
        b._lastCheckY = b.y;
        if (!b._activeTarget) {
            b._roamGoal = pickRoamGoal(b);
        }
    }

    const isIsida = !!(b.gun && b.gun.isIsida);
    const closeGun = isCloseRangeGun(b.gun);

    let healTarget = null;
    let enemyTarget = null;

    if (isIsida) {
        healTarget = findIsidaHealTarget(b);
        if (!healTarget) {
            enemyTarget = findPriorityEnemyTarget(b);
        }
    } else {
        enemyTarget = findPriorityEnemyTarget(b);
    }

    const goalObj = (isIsida && healTarget) ? healTarget : enemyTarget;
    if (!goalObj && (!b._roamGoal || Math.hypot(b._roamGoal.x - b.x, b._roamGoal.y - b.y) < 110)) {
        b._roamGoal = pickRoamGoal(b);
    }
    const goalPos = goalObj ? { x: goalObj.x, y: goalObj.y } : b._roamGoal;

    b._repathTimer = Math.max(0, b._repathTimer - dt);
    const targetMoved = b._lastGoalPos
        ? Math.hypot(goalPos.x - b._lastGoalPos.x, goalPos.y - b._lastGoalPos.y) > 160
        : true;

    if (!b._path || b._path.length === 0 || b._repathTimer <= 0 || targetMoved) {
        b._path = findAStarPath(b, goalPos.x, goalPos.y);
        b._lastGoalPos = { x: goalPos.x, y: goalPos.y };
        b._repathTimer = 0.45;
    }

    while (b._path && b._path.length > 1) {
        const pt = b._path[0];
        if (Math.hypot(pt.x - b.x, pt.y - b.y) < 75) {
            b._path.shift();
        } else {
            break;
        }
    }

    let mvx = 0;
    let mvy = 0;
    let aimAngle = null;
    let shouldFire = false;

    const hasLosFn = (x1, y1, x2, y2) => (typeof hasMapLineOfSight === 'function')
        ? hasMapLineOfSight(x1, y1, x2, y2)
        : (typeof hasLOS === 'function' ? hasLOS(x1, y1, x2, y2) : true);

    if (isIsida && healTarget) {
        const dx = healTarget.x - b.x;
        const dy = healTarget.y - b.y;
        const dist = Math.hypot(dx, dy) || 1;
        const angToAlly = Math.atan2(dy, dx);
        const hasLine = hasLosFn(b.x, b.y, healTarget.x, healTarget.y);
        const maxHealRange = ((b.gun && b.gun.range) ? b.gun.range : 180) + (healTarget.r || 24);
        const cone = (b.gun && b.gun.beamCone) ? b.gun.beamCone * 1.15 : 0.48;

        if (hasLine) {
            aimAngle = angToAlly;
            if (dist > maxHealRange * 0.78) {
                mvx = dx / dist;
                mvy = dy / dist;
            } else {
                mvx = -dy / dist * b.strafe * 0.2;
                mvy = dx / dist * b.strafe * 0.2;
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

        if (hasLine) {
            aimAngle = angToEnemy;

            const gunRange = (b.gun && b.gun.range) ? b.gun.range : 700;
            const effectiveMaxRange = gunRange + (enemyTarget.r || 24);
            const ideal = closeGun
                ? Math.min(gunRange * 0.72, (b.gun && b.gun.ideal) ? b.gun.ideal : gunRange * 0.7)
                : ((b.gun && b.gun.ideal) ? b.gun.ideal : 270);

            let radial = 0.35;
            if (dist > ideal + (closeGun ? 25 : 75)) radial = 0.95;
            else if (!closeGun && dist < ideal - 75) radial = -0.65;

            const dirX = dx / dist;
            const dirY = dy / dist;
            const perpX = -dirY * b.strafe * 0.35;
            const perpY = dirX * b.strafe * 0.35;

            const rawX = dirX * radial + perpX;
            const rawY = dirY * radial + perpY;
            const len = Math.hypot(rawX, rawY) || 1;
            mvx = rawX / len;
            mvy = rawY / len;

            const aimTolerance = closeGun ? 0.55 : 0.24;
            if (dist <= effectiveMaxRange && angleDiff(b.turretAngle, angToEnemy) <= aimTolerance) {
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
        const wp = (b._path && b._path[0]) || b._roamGoal || { x: G.map.w * 0.5, y: G.map.h * 0.5 };
        const wdx = wp.x - b.x;
        const wdy = wp.y - b.y;
        const wdist = Math.hypot(wdx, wdy) || 1;
        mvx = wdx / wdist;
        mvy = wdy / wdist;
        shouldFire = false;
    }

    const baseMaxSpeed = (b.hull && b.hull.speed) ? b.hull.speed : 130;
    const turnRate = (b.hull && b.hull.turnRate) ? b.hull.turnRate : 1.8;
    const speedMult = (b.slowTimer > 0 ? 0.4 : 1) * (typeof inWater === 'function' && inWater(b) ? 0.5 : 1);
    const maxSpeed = baseMaxSpeed * speedMult;

    let moveAng;
    if (b._unjamTimer > 0) {
        b._unjamTimer = Math.max(0, b._unjamTimer - dt);
        moveAng = b._unjamAng;
    } else {
        moveAng = Math.atan2(mvy, mvx);
    }

    if (typeof b._botMoveAng !== 'number') b._botMoveAng = moveAng;
    const smoothDiff = normAngle(moveAng - b._botMoveAng);
    b._botMoveAng = normAngle(b._botMoveAng + smoothDiff * (1 - Math.exp(-9 * dt)));

    const desiredTurret = (aimAngle !== null) ? aimAngle : b._botMoveAng;
    const turretTurnSpeed = closeGun ? 14 : 8.5;
    b.turretAngle = angleLerp(b.turretAngle, desiredTurret, 1 - Math.exp(-turretTurnSpeed * dt));

    if (shouldFire && typeof fire === 'function') {
        fire(b);
    } else if (isIsida) {
        b._isidaFiring = false;
        b._isidaIdleOrb = null;
    }

    const hullDelta = normAngle(b._botMoveAng - b.angle);
    const maxTurn = turnRate * 2.6 * dt;
    b.angle = normAngle(b.angle + clamp(hullDelta, -maxTurn, maxTurn));

    const targetVx = Math.cos(b._botMoveAng) * maxSpeed;
    const targetVy = Math.sin(b._botMoveAng) * maxSpeed;

    const blend = 1 - Math.exp(-8.5 * dt);
    if (typeof b._knockbackTimer === 'number' && b._knockbackTimer > 0) {
        b._knockbackTimer = Math.max(0, b._knockbackTimer - dt);
        b.vx *= Math.pow(0.25, dt);
        b.vy *= Math.pow(0.25, dt);
    } else {
        const targetVx = Math.cos(b._botMoveAng) * maxSpeed;
        const targetVy = Math.sin(b._botMoveAng) * maxSpeed;
        const blend = 1 - Math.exp(-8.5 * dt);
        b.vx += (targetVx - b.vx) * blend;
        b.vy += (targetVy - b.vy) * blend;
    }

    b.x += b.vx * dt;
    b.y += b.vy * dt;

    if (typeof clampToMap === 'function') {
        clampToMap(b);
    }
}

function moveTowards(b, tx, ty, dt) {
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