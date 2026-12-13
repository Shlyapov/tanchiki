import { G, isDmMode, mouse } from '../state.js';
import { clamp, TAU } from '../utils.js';
import { propBlocksPoint, pointOutsideBoundary, pointInProp } from '../physics.js';
import { screenToWorld } from '../core/camera.js';

// Мировая точка прицеливания: курсор мыши (если включён) или точка перед башней.
export function getAimWorldPos() {
    const p = G.player;
    if (!p || !G.map) return { x: 0, y: 0 };

    if (G.mouseAim) {
        return screenToWorld(mouse.x, mouse.y);
    }

    // Центр башни
    const offX = p.hull.turretOffsetX || 0;
    const tx = p.x + Math.cos(p.angle) * offX;
    const ty = p.y + Math.sin(p.angle) * offX;

    const range = p.gun.range || 700;
    const step = 16;
    const steps = Math.ceil(range / step);
    const cos = Math.cos(p.turretAngle);
    const sin = Math.sin(p.turretAngle);

    for (let i = 1; i <= steps; i++) {
        const wx = tx + cos * (i * step);
        const wy = ty + sin * (i * step);

        if (wx < 0 || wy < 0 || wx > G.map.w || wy > G.map.h) {
            return { x: clamp(wx, 0, G.map.w), y: clamp(wy, 0, G.map.h) };
        }
        for (const prop of G.map.props) {
            if (prop.blocksBullets && pointInProp(wx, wy, prop)) {
                return { x: wx, y: wy };
            }
        }
    }

    return { x: tx + cos * range, y: ty + sin * range };
}

function normalizeAngleDiff(a, b) {
    let d = (a - b) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return Math.abs(d);
}

function getRicochetShellRadius(player) {
    const gunR = player && player.gun && typeof player.gun.shellR === 'number' ? player.gun.shellR : 0;
    return gunR > 0 ? gunR : 5.5;
}

function doesPointBlockAim(x, y, pad = 0) {
    if (!G.map) return false;
    if (pointOutsideBoundary(x, y, G.map)) return true;
    const props = Array.isArray(G.map.props) ? G.map.props : [];
    for (const prop of props) {
        if (!prop || !prop.blocksBullets || prop.isBorder) continue;
        if (propBlocksPoint(x, y, prop, pad)) return true;
    }
    return false;
}

function estimateHitNormal(x, y, dirX, dirY, pad = 0) {
    const eps = 1.5; // точность на углах
    const hitRight = doesPointBlockAim(x + eps, y, pad);
    const hitLeft = doesPointBlockAim(x - eps, y, pad);
    const hitDown = doesPointBlockAim(x, y + eps, pad);
    const hitUp = doesPointBlockAim(x, y - eps, pad);

    let nx = (hitLeft ? 1 : 0) - (hitRight ? 1 : 0);
    let ny = (hitUp ? 1 : 0) - (hitDown ? 1 : 0);
    let len = Math.hypot(nx, ny);

    if (len < 0.001) {
        nx = -dirX;
        ny = -dirY;
        len = Math.hypot(nx, ny) || 1;
    }

    return { x: nx / len, y: ny / len };
}

function traceRayToObstacle(startX, startY, dirX, dirY, maxDist, step = 10, pad = 0) {
    const len = Math.max(0, maxDist);
    let prevX = startX;
    let prevY = startY;

    for (let d = step; d <= len; d += step) {
        const px = startX + dirX * d;
        const py = startY + dirY * d;
        if (doesPointBlockAim(px, py, pad)) {
            let subX = prevX;
            let subY = prevY;
            for (let s = 1; s <= step; s += 2) {
                const sx = prevX + dirX * s;
                const sy = prevY + dirY * s;
                if (doesPointBlockAim(sx, sy, pad)) break;
                subX = sx;
                subY = sy;
            }
            const normal = estimateHitNormal(subX + dirX * 2, subY + dirY * 2, dirX, dirY, pad);
            return {
                x: subX,
                y: subY,
                dist: Math.hypot(subX - startX, subY - startY),
                hit: true,
                normal
            };
        }
        prevX = px;
        prevY = py;
    }

    const endX = startX + dirX * len;
    const endY = startY + dirY * len;
    return {
        x: endX,
        y: endY,
        dist: len,
        hit: false,
        normal: null
    };
}

function buildRicochetPreviewSegments(startX, startY, dirX, dirY, totalRange, maxBounces = 2, shellRadius = 5.5) {
    const segments = [];
    let curX = startX;
    let curY = startY;
    let curDx = dirX;
    let curDy = dirY;
    let remDist = Math.max(40, totalRange);

    for (let b = 0; b <= maxBounces; b++) {
        if (remDist <= 4) break;
        const ray = traceRayToObstacle(curX, curY, curDx, curDy, remDist, 4, shellRadius);
        segments.push({
            x1: curX,
            y1: curY,
            x2: ray.x,
            y2: ray.y,
            hit: ray.hit,
            bounceIndex: b
        });

        if (!ray.hit || !ray.normal || b === maxBounces) break;

        const dot = curDx * ray.normal.x + curDy * ray.normal.y;
        const refX = curDx - 2 * dot * ray.normal.x;
        const refY = curDy - 2 * dot * ray.normal.y;
        const refLen = Math.hypot(refX, refY) || 1;

        curDx = refX / refLen;
        curDy = refY / refLen;

        // Выталкиваем вдоль нормали, а не вдоль луча
        const pushOut = shellRadius + 1.5;
        curX = ray.x + ray.normal.x * pushOut;
        curY = ray.y + ray.normal.y * pushOut;

        remDist = Math.max(0, remDist - ray.dist);
    }

    return segments;
}

// Прицельная линия, рикошетная траектория и кружок прицела.
export function drawAimIndicator(c, dt = 1 / 60) {
    const p = G.player;
    if (!p || !p.alive || p.dead || p.spawnTimer > 0) return;

    // Центр башни
    const offX = p.hull.turretOffsetX || 0;
    const tx = p.x + Math.cos(p.angle) * offX;
    const ty = p.y + Math.sin(p.angle) * offX;

    const aim = getAimWorldPos();
    const muzzleX = tx + Math.cos(p.turretAngle) * (p.hull.turretR * 0.4 + p.gun.barrel.len);
    const muzzleY = ty + Math.sin(p.turretAngle) * (p.hull.turretR * 0.4 + p.gun.barrel.len);

    const desiredAngle = G.mouseAim
        ? Math.atan2(aim.y - ty, aim.x - tx)
        : p.turretAngle;

    const angleError = normalizeAngleDiff(desiredAngle, p.turretAngle);
    const maxSpreadAngle = 0.65;
    const alignment = clamp(1 - angleError / maxSpreadAngle, 0, 1);
    const isAligned = angleError <= 0.06;

    const aimDist = Math.max(40, Math.hypot(aim.x - tx, aim.y - ty));
    const turretDirX = Math.cos(p.turretAngle);
    const turretDirY = Math.sin(p.turretAngle);

    // Линия блокируется геометрией, но её длина интерполируется плавно
    const blockedRay = traceRayToObstacle(tx, ty, turretDirX, turretDirY, aimDist, 10);
    if (typeof p._aimLineLen !== 'number') {
        p._aimLineLen = blockedRay.dist;
    }
    const smoothFactor = 1 - Math.exp(-18 * clamp(dt, 0.001, 0.05));
    p._aimLineLen += (blockedRay.dist - p._aimLineLen) * smoothFactor;

    const turretLineX = tx + turretDirX * p._aimLineLen;
    const turretLineY = ty + turretDirY * p._aimLineLen;

    const targetPool = isDmMode()
        ? [...(G.bots || []), ...(G.allies || [])]
        : [...(G.bots || [])];
    const enemies = targetPool.filter(t => t && t.alive && !t.dead && t.spawnTimer <= 0);
    let onEnemy = enemies.some(e => Math.hypot(e.x - aim.x, e.y - aim.y) <= e.r + 14);

    if (!onEnemy) {
        const segDx = turretLineX - muzzleX;
        const segDy = turretLineY - muzzleY;
        const segLenSq = segDx * segDx + segDy * segDy || 1;
        for (const e of enemies) {
            const tProj = clamp(((e.x - muzzleX) * segDx + (e.y - muzzleY) * segDy) / segLenSq, 0, 1);
            const px = muzzleX + segDx * tProj;
            const py = muzzleY + segDy * tProj;
            if (Math.hypot(e.x - px, e.y - py) <= e.r + 12) {
                onEnemy = true;
                break;
            }
        }
    }

    const statusColor = isAligned
        ? (onEnemy ? '#7cf59b' : '#9be7ff')
        : (alignment > 0.55 ? '#ffd15c' : '#ff8a65');

    c.save();

    // Основная линия прицела (от дула до сглаженной точки упора в геометрию)
    c.globalAlpha = isAligned ? 0.45 : 0.28;
    c.strokeStyle = statusColor;
    c.lineWidth = isAligned ? 2 : 1.4;
    c.beginPath();
    c.moveTo(muzzleX, muzzleY);
    c.lineTo(turretLineX, turretLineY);
    c.stroke();

    // Точка на конце линии прицела (упирается в стену или идёт к цели)
    c.globalAlpha = isAligned ? 0.85 : 0.65;
    c.fillStyle = statusColor;
    c.beginPath();
    c.arc(turretLineX, turretLineY, isAligned ? 4.2 : 3.2, 0, TAU);
    c.fill();

    // Прицел рикошета на 2 отскока
    const isRicochet = p.gunId === 'ricochet' || Boolean(p.gun && p.gun.bounces > 0);
    if (isRicochet) {
        const totalRange = p.gun && p.gun.range ? p.gun.range : 600;
        const shellRadius = getRicochetShellRadius(p);
        const bounces = buildRicochetPreviewSegments(muzzleX, muzzleY, turretDirX, turretDirY, totalRange, 2, shellRadius);

        c.save();
        for (let i = 0; i < bounces.length; i++) {
            const seg = bounces[i];
            const alpha = i === 0 ? 0.28 : (i === 1 ? 0.42 : 0.28);
            c.globalAlpha = alpha;
            c.strokeStyle = i === 0 ? statusColor : '#7cf59b';
            c.lineWidth = i === 0 ? 1.3 : 1.6;
            c.setLineDash([6, 6]);
            c.beginPath();
            c.moveTo(seg.x1, seg.y1);
            c.lineTo(seg.x2, seg.y2);
            c.stroke();
            c.setLineDash([]);

            if (seg.hit) {
                c.globalAlpha = 0.72;
                c.fillStyle = '#7cf59b';
                c.beginPath();
                c.arc(seg.x2, seg.y2, 3.5, 0, TAU);
                c.fill();
            }
        }
        c.restore();
    }

    // Незаблокированный пунктир до реального курсора/цели
    if (!isAligned || blockedRay.hit) {
        c.globalAlpha = 0.2;
        c.strokeStyle = '#dce6e0';
        c.lineWidth = 1.2;
        c.setLineDash([4, 6]);
        c.beginPath();
        c.moveTo(turretLineX, turretLineY);
        c.lineTo(aim.x, aim.y);
        c.stroke();
        c.setLineDash([]);
    }

    // Сам прицельный кружок на курсоре/точке прицеливания
    const baseR = onEnemy ? 13 : 9;
    const outerR = baseR + 6 + (1 - alignment) * 14;

    c.globalAlpha = isAligned ? 0.85 : 0.55;
    c.strokeStyle = statusColor;
    c.lineWidth = isAligned ? 2.2 : 1.8;

    if (!isAligned && alignment > 0.02) {
        const startA = -Math.PI / 2;
        const sweep = TAU * alignment;
        c.beginPath();
        c.arc(aim.x, aim.y, outerR, startA, startA + sweep);
        c.stroke();
    } else if (isAligned) {
        c.beginPath();
        c.arc(aim.x, aim.y, baseR + 4, 0, TAU);
        c.stroke();
    }

    c.globalAlpha = onEnemy ? 0.75 : 0.42;
    c.strokeStyle = isAligned ? statusColor : '#dce6e0';
    c.lineWidth = onEnemy ? 2 : 1.5;

    c.beginPath();
    c.arc(aim.x, aim.y, baseR, 0, TAU);
    c.stroke();

    const tickOuter = baseR + 4;
    const tickInner = baseR - 2;
    c.beginPath();
    c.moveTo(aim.x - tickOuter, aim.y);
    c.lineTo(aim.x - tickInner, aim.y);
    c.moveTo(aim.x + tickInner, aim.y);
    c.lineTo(aim.x + tickOuter, aim.y);
    c.moveTo(aim.x, aim.y - tickOuter);
    c.lineTo(aim.x, aim.y - tickInner);
    c.moveTo(aim.x, aim.y + tickInner);
    c.lineTo(aim.x, aim.y + tickOuter);
    c.stroke();

    c.restore();
}
