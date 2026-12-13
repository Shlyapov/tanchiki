import { clamp } from './utils.js';
import { pointInPolygon, closestPointOnSegment } from './xml-parser.js';
import { G } from './state.js';

export function toLocalProp(x, y, p) {
    const dx = x - p.x;
    const dy = y - p.y;
    const ang = p.angle || 0;
    if (!ang) return { x: dx, y: dy };
    const cos = Math.cos(-ang);
    const sin = Math.sin(-ang);
    return {
        x: dx * cos - dy * sin,
        y: dx * sin + dy * cos
    };
}

export function toWorldOffset(lx, ly, p) {
    const ang = p.angle || 0;
    if (!ang) return { x: lx, y: ly };
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    return {
        x: lx * cos - ly * sin,
        y: lx * sin + ly * cos
    };
}

export function pointInProp(x, y, p) {
    if (p.shape === 'rect') {
        const loc = toLocalProp(x, y, p);
        return Math.abs(loc.x) <= p.w / 2 && Math.abs(loc.y) <= p.h / 2;
    }
    return Math.hypot(x - p.x, y - p.y) <= p.w / 2;
}

export function inWater(t) {
    for (const p of G.map.props) {
        if (p.type !== 'water') continue;
        if (pointInProp(t.x, t.y, p)) return true;
    }
    return false;
}

export function hasLOS(x1, y1, x2, y2) {
    const dx = x2 - x1,
        dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    const steps = Math.ceil(dist / 22);
    for (let i = 1; i < steps; i++) {
        const t = i / steps,
            px = x1 + dx * t,
            py = y1 + dy * t;
        for (const p of G.map.props) {
            if (!p.blocksBullets) continue;
            if (pointInProp(px, py, p)) return false;
        }
    }
    return true;
}

export function propBlocksPoint(x, y, p, pad = 0) {
    if (!p) return false;

    if (Array.isArray(p.parts) && p.parts.length > 0) {
        const locRoot = toLocalProp(x, y, p);
        for (const part of p.parts) {
            const sub = {
                ...part,
                x: part.x || 0,
                y: part.y || 0,
                angle: part.angle || 0
            };
            if (propBlocksPoint(locRoot.x, locRoot.y, sub, pad)) {
                return true;
            }
        }
        return false;
    }

    if (p.shape === 'rect') {
        const loc = toLocalProp(x, y, p);
        return Math.abs(loc.x) <= p.w / 2 + pad && Math.abs(loc.y) <= p.h / 2 + pad;
    }

    if (p.shape === 'poly' && Array.isArray(p.points) && p.points.length >= 3) {
        const loc = toLocalProp(x, y, p);
        return pointInPolygon(loc.x, loc.y, p.points);
    }

    const r = (typeof p.r === 'number' ? p.r : (p.w || 0) / 2) + pad;
    return Math.hypot(x - p.x, y - p.y) <= r;
}

export function pointOutsideBoundary(x, y, map = G.map) {
    if (!map) return false;
    if (x < 0 || y < 0 || x > map.w || y > map.h) return true;
    const poly = map.boundary;
    if (poly && poly.length >= 3) {
        return !pointInPolygon(x, y, poly);
    }
    return false;
}

export function blockedAhead(t, dx, dy, dist) {
    const px = t.x + dx * dist,
        py = t.y + dy * dist;
    for (const p of G.map.props) {
        if (!p.solid || p.isBorder) continue;

        if (p.shape === 'compound' && Array.isArray(p.parts) && p.parts.length > 0) {
            for (const part of p.parts) {
                const sub = {
                    ...part,
                    x: (p.x || 0) + (part.x || 0),
                    y: (p.y || 0) + (part.y || 0),
                    angle: (p.angle || 0) + (part.angle || 0)
                };
                if (sub.shape === 'circle') {
                    const pr = sub.r || ((sub.w || 40) / 2);
                    if (Math.hypot(px - sub.x, py - sub.y) < t.r + pr + 8) return true;
                } else {
                    const loc = toLocalProp(px, py, sub);
                    const hw = (sub.w || 40) / 2;
                    const hh = (sub.h || 40) / 2;
                    const nx = clamp(loc.x, -hw, hw);
                    const ny = clamp(loc.y, -hh, hh);
                    if (Math.hypot(loc.x - nx, loc.y - ny) < t.r + 8) return true;
                }
            }
            continue;
        }

        if (p.shape === 'rect') {
            const loc = toLocalProp(px, py, p);
            const nx = clamp(loc.x, -p.w / 2, p.w / 2);
            const ny = clamp(loc.y, -p.h / 2, p.h / 2);
            if (Math.hypot(loc.x - nx, loc.y - ny) < t.r + 8) return true;
        } else {
            if (Math.hypot(px - p.x, py - p.y) < t.r + p.w / 2 + 8) return true;
        }
    }
    return false;
}

function resolveSingleShape(tankPos, part, tankR) {
    const hw = (part.w || 40) / 2;
    const hh = (part.h || 40) / 2;
    const dx = tankPos.x - (part.x || 0);
    const dy = tankPos.y - (part.y || 0);
    const ang = part.angle || 0;

    let lx = dx;
    let ly = dy;
    if (ang) {
        const cos = Math.cos(-ang);
        const sin = Math.sin(-ang);
        lx = dx * cos - dy * sin;
        ly = dx * sin + dy * cos;
    }

    if (part.shape === 'circle') {
        const pr = part.r || hw;
        const d = Math.hypot(lx, ly);
        const min = tankR + pr;
        if (d < min && d > 0.0001) {
            const pen = min - d;
            return { x: (lx / d) * pen, y: (ly / d) * pen };
        }
        return null;
    }

    const nx = clamp(lx, -hw, hw);
    const ny = clamp(ly, -hh, hh);
    const pdx = lx - nx;
    const pdy = ly - ny;
    const d = Math.hypot(pdx, pdy);

    let pushLx = 0;
    let pushLy = 0;

    if (d === 0) {
        const left = lx - (-hw);
        const right = hw - lx;
        const top = ly - (-hh);
        const bot = hh - ly;
        const m = Math.min(left, right, top, bot);
        if (m === left) pushLx = -hw - tankR - lx;
        else if (m === right) pushLx = hw + tankR - lx;
        else if (m === top) pushLy = -hh - tankR - ly;
        else pushLy = hh + tankR - ly;
    } else if (d < tankR) {
        const pen = tankR - d;
        pushLx = (pdx / d) * pen;
        pushLy = (pdy / d) * pen;
    }

    if (pushLx === 0 && pushLy === 0) return null;

    if (!ang) return { x: pushLx, y: pushLy };
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    return {
        x: pushLx * cos - pushLy * sin,
        y: pushLx * sin + pushLy * cos
    };
}

export function resolveProps(t) {
    for (const p of G.map.props) {
        if (!p.solid || p.isBorder) continue;

        if (p.shape === 'compound' && Array.isArray(p.parts) && p.parts.length > 0) {
            const locRoot = toLocalProp(t.x, t.y, p);
            for (const part of p.parts) {
                const pushPart = resolveSingleShape(locRoot, part, t.r);
                if (pushPart) {
                    const worldPush = toWorldOffset(pushPart.x, pushPart.y, p);
                    t.x += worldPush.x;
                    t.y += worldPush.y;
                    locRoot.x += pushPart.x;
                    locRoot.y += pushPart.y;
                }
            }
            continue;
        }

        if (p.shape === 'rect') {
            const hw = p.w / 2,
                hh = p.h / 2;
            const loc = toLocalProp(t.x, t.y, p);
            const nx = clamp(loc.x, -hw, hw);
            const ny = clamp(loc.y, -hh, hh);
            let dx = loc.x - nx,
                dy = loc.y - ny;
            let d = Math.hypot(dx, dy);

            let pushLx = 0;
            let pushLy = 0;

            if (d === 0) {
                const left = loc.x - (-hw);
                const right = hw - loc.x;
                const top = loc.y - (-hh);
                const bot = hh - loc.y;
                const m = Math.min(left, right, top, bot);
                if (m === left) pushLx = -hw - t.r - loc.x;
                else if (m === right) pushLx = hw + t.r - loc.x;
                else if (m === top) pushLy = -hh - t.r - loc.y;
                else pushLy = hh + t.r - loc.y;
            } else if (d < t.r) {
                const pen = t.r - d;
                pushLx = (dx / d) * pen;
                pushLy = (dy / d) * pen;
            }

            if (pushLx !== 0 || pushLy !== 0) {
                const worldPush = toWorldOffset(pushLx, pushLy, p);
                t.x += worldPush.x;
                t.y += worldPush.y;
            }
        } else {
            const dx = t.x - p.x,
                dy = t.y - p.y;
            const d = Math.hypot(dx, dy);
            const min = t.r + p.w / 2;
            if (d < min && d > 0.0001) {
                t.x += dx / d * (min - d);
                t.y += dy / d * (min - d);
            }
        }
    }
}

export function clampToMap(t) {
    const poly = G.map && G.map.boundary;
    const r = t.r || 24;

    if (poly && poly.length >= 3) {
        const corners = getHullCornersWorld(t);
        for (const c of corners) {
            if (!pointInPolygon(c.x, c.y, poly)) {
                let bestPt = null;
                let bestNx = 0;
                let bestNy = 0;
                let bestDist = Infinity;

                for (let i = 0; i < poly.length; i++) {
                    const a = poly[i];
                    const b = poly[(i + 1) % poly.length];
                    const cp = closestPointOnSegment(c.x, c.y, a.x, a.y, b.x, b.y);
                    const d = Math.hypot(c.x - cp.x, c.y - cp.y);
                    const edx = b.x - a.x;
                    const edy = b.y - a.y;
                    const elen = Math.hypot(edx, edy) || 1;
                    let nx = -edy / elen;
                    let ny = edx / elen;
                    if (!pointInPolygon(cp.x + nx * 2, cp.y + ny * 2, poly)) {
                        nx = -nx;
                        ny = -ny;
                    }
                    if (d < bestDist) {
                        bestDist = d;
                        bestPt = cp;
                        bestNx = nx;
                        bestNy = ny;
                    }
                }
                if (bestPt) {
                    applyContactImpulseAndTorque(t, c.x, c.y, bestNx, bestNy, bestDist + 1);
                }
            }
        }
    }

    t.x = clamp(t.x, r, G.map.w - r);
    t.y = clamp(t.y, r, G.map.h - r);
}

export function separateTanks() {
    const all = [G.player, ...G.bots].filter(t => t && t.alive);
    for (let i = 0; i < all.length; i++) {
        for (let j = i + 1; j < all.length; j++) {
            const a = all[i],
                b = all[j];
            let dx = b.x - a.x,
                dy = b.y - a.y;
            const d = Math.hypot(dx, dy);
            const min = a.r + b.r;
            if (d < min && d > 0.001) {
                const push = (min - d) / 2;
                a.x -= dx / d * push;
                a.y -= dy / d * push;
                b.x += dx / d * push;
                b.y += dy / d * push;
            }
        }
    }
}

function rotateVec2(x, y, ang) {
    if (!ang) return { x, y };
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    return {
        x: x * cos - y * sin,
        y: x * sin + y * cos
    };
}

function getTankHullExtents(t) {
    const hw = ((t.hull && t.hull.w) ? t.hull.w : (t.r || 24) * 1.9) * 0.5;
    const hh = ((t.hull && t.hull.h) ? t.hull.h : (t.r || 24) * 1.5) * 0.5;
    return { hw, hh };
}

export function applyTankDriveAndGrip(t, moveInput, turnInput, dt) {
    
    t._lastMoveInput = moveInput || 0;
    if (!t) return;
    const ang = t.angle || 0;
    const fwdX = Math.cos(ang);
    const fwdY = Math.sin(ang);
    const rightX = -fwdY;
    const rightY = fwdX;

    const speedMult = (t.slowTimer > 0 ? 0.4 : 1) * (inWater(t) ? 0.5 : 1);
    // Чуть спокойнее скорость поворота самого корпуса
    const turnSpeed = ((t.hull && t.hull.turnRate) ? t.hull.turnRate : 2.0) * 0.78 * (inWater(t) ? 0.7 : 1) * (t.slowTimer > 0 ? 0.5 : 1);
    const maxSpeed = ((t.hull && t.hull.speed) ? t.hull.speed : 150) * speedMult;

    if (typeof t.hullTurnVel !== 'number') t.hullTurnVel = 0;

    if ((turnInput || 0) !== 0) {
        const targetTurnVel = turnInput * turnSpeed;
        // Плавнее разгон поворота вместо резкого дёргания
        const turnAccel = Math.max(2.6, turnSpeed * 3.2);
        t.hullTurnVel += clamp(targetTurnVel - t.hullTurnVel, -turnAccel * dt, turnAccel * dt);
    } else {
        const passiveDamping = Math.exp(-6.5 * dt);
        t.hullTurnVel *= passiveDamping;
        if (Math.abs(t.hullTurnVel) < 0.01) t.hullTurnVel = 0;
    }

    t.hullTurnVel = clamp(t.hullTurnVel, -turnSpeed * 1.25, turnSpeed * 1.25);
    t.angle += t.hullTurnVel * dt;

    // Продольная тяга + боковое скольжение гусениц
    let vFwd = (t.vx || 0) * fwdX + (t.vy || 0) * fwdY;
    let vSide = (t.vx || 0) * rightX + (t.vy || 0) * rightY;

    const revMult = (moveInput || 0) < 0 ? 0.72 : 1.0;
    const targetFwd = (moveInput || 0) * maxSpeed * revMult;
    // Меньшее ускорение — танк набирает скорость плавнее и тяжелее
    const accelRate = (moveInput || 0) !== 0 ? maxSpeed * 1.65 : maxSpeed * 1.85;
    vFwd += clamp(targetFwd - vFwd, -accelRate * dt, accelRate * dt);

    const gripRate = (t._recoilGripTimer > 0) ? 6.5 : 3.4;
    if (t._recoilGripTimer > 0) {
        t._recoilGripTimer = Math.max(0, t._recoilGripTimer - dt);
    }
    const lateralGrip = Math.exp(-gripRate * dt);
    vSide *= lateralGrip;

    t.vx = fwdX * vFwd + rightX * vSide;
    t.vy = fwdY * vFwd + rightY * vSide;
}

// Проверяет пересечение двух ориентированных прямоугольников (OBB) по 4 осям (SAT)
function getHullCornersWorld(t) {
    const { hw, hh } = getTankHullExtents(t);
    const ang = t.angle || 0;
    const localCorners = [
        { x: -hw, y: -hh },
        { x: hw, y: -hh },
        { x: hw, y: hh },
        { x: -hw, y: hh }
    ];
    return localCorners.map(c => {
        const w = rotateVec2(c.x, c.y, ang);
        return { x: t.x + w.x, y: t.y + w.y };
    });
}

function getHullMomentOfInertia(t) {
    const { hw, hh } = getTankHullExtents(t);
    const mass = (t.hull && t.hull.weight) ? Math.max(1, t.hull.weight) : 3;
    // Момент инерции прямоугольника: m * (w^2 + h^2) / 12 (масштабируем под 2D-аркаду)
    return Math.max(800, (mass * (4 * hw * hw + 4 * hh * hh)) / 12);
}

// Применяет нормальный импульс в точке контакта (cx, cy) с нормалью (nx, ny)
function applyContactImpulseAndTorque(t, cx, cy, nx, ny, penetration) {
    const push = Math.min(Math.max(0, penetration), 14);
    t.x += nx * push;
    t.y += ny * push;

    const rx = cx - t.x;
    const ry = cy - t.y;

    const omega = t.hullTurnVel || 0;
    const vpx = (t.vx || 0) - omega * ry;
    const vpy = (t.vy || 0) + omega * rx;

    const velAlongNormal = vpx * nx + vpy * ny;

    const invMass = 1 / ((t.hull && t.hull.weight) ? Math.max(1, t.hull.weight * 0.4) : 1.6);
    const invInertia = 1 / getHullMomentOfInertia(t);

    if (velAlongNormal < 0) {
        const restitution = 0.02;
        const rCrossN = rx * ny - ry * nx;
        const denom = invMass + rCrossN * rCrossN * invInertia;
        const j = (-(1 + restitution) * velAlongNormal) / (denom || 1);

        t.vx = (t.vx || 0) + j * nx * invMass;
        t.vy = (t.vy || 0) + j * ny * invMass;

        const rawTorqueImpulse = (rx * (j * ny) - ry * (j * nx)) * invInertia;
        if (Math.abs(rawTorqueImpulse) > 0.005) {
            const turnSpeedCap = ((t.hull && t.hull.turnRate) ? t.hull.turnRate : 2.0) * 1.2;
            t.hullTurnVel = clamp((t.hullTurnVel || 0) + rawTorqueImpulse * 0.9, -turnSpeedCap, turnSpeedCap);
        }
    }

    const ang = t.angle || 0;
    const driveSign = (t._lastMoveInput ?? 0) < 0 ? -1 : 1;
    const axisX = Math.cos(ang) * driveSign;
    const axisY = Math.sin(ang) * driveSign;

    const intoWallX = -nx;
    const intoWallY = -ny;
    const perpAlignment = axisX * intoWallX + axisY * intoWallY;
    const hasDrivePush = Math.abs(t._lastMoveInput ?? 0) > 0.05;
    const turnRate = (t.hull && t.hull.turnRate) ? t.hull.turnRate : 2.0;

    // Компенсация скольжения в районе ~45° при упоре углом в стену:
    // угол не соскальзывает легко вбок, а притормаживает и доворачивает
    const around45Weight = 1 - clamp(Math.abs(perpAlignment - 0.707) / 0.28, 0, 1);
    const smooth45 = around45Weight * around45Weight * (3 - 2 * around45Weight);

    if (hasDrivePush && smooth45 > 0.02 && penetration > 0.15) {
        const tangX = -ny;
        const tangY = nx;
        const vTang = (t.vx || 0) * tangX + (t.vy || 0) * tangY;
        const vNorm = (t.vx || 0) * nx + (t.vy || 0) * ny;

        // Притормаживаем скольжение вдоль стены при упоре углом около 45°
        const slideBrake = 1 - smooth45 * 0.65;
        t.vx = nx * vNorm + tangX * vTang * slideBrake;
        t.vy = ny * vNorm + tangY * vTang * slideBrake;

        // Добавляем доворот вокруг упёртого угла в сторону, куда ближе развернуться
        const rLen = Math.hypot(rx, ry) || 1;
        const cornerCross = (rx / rLen) * intoWallY - (ry / rLen) * intoWallX;
        const fallbackCross = axisX * intoWallY - axisY * intoWallX;
        const spinSign = Math.abs(cornerCross) > 0.12 ? Math.sign(cornerCross) : Math.sign(fallbackCross);
        if (spinSign !== 0) {
            const spinImpulse = spinSign * smooth45 * turnRate * 0.12;
            t.hullTurnVel = clamp((t.hullTurnVel || 0) + spinImpulse, -turnRate * 1.2, turnRate * 1.2);
        }
    }

    if (hasDrivePush && perpAlignment > 0.35 && penetration > 0.15) {
        const crossToPerp = axisX * intoWallY - axisY * intoWallX;
        const angleErr = Math.atan2(crossToPerp, perpAlignment);

        const alignStrength = clamp((perpAlignment - 0.35) / 0.65, 0.15, 1) * turnRate * 1.15;
        const desiredSpin = clamp(angleErr * 3.2, -alignStrength, alignStrength);
        t.hullTurnVel = clamp(
            (t.hullTurnVel || 0) + (desiredSpin - (t.hullTurnVel || 0)) * 0.25,
            -turnRate * 1.2,
            turnRate * 1.2
        );
    }
}

// Импульс + доворот корпуса от попадания снаряда/луча в точку (hitX, hitY)
export function applyProjectileHullImpact(t, hitX, hitY, impulseX, impulseY, torqueScale = 1) {
    if (!t) return;

    const { hw, hh } = getTankHullExtents(t);
    const ix = impulseX || 0;
    const iy = impulseY || 0;
    const impLen = Math.hypot(ix, iy);
    if (impLen < 0.0001) return;

    const cx = typeof hitX === 'number' ? hitX : (t.x - (ix / impLen) * hw * 0.6);
    const cy = typeof hitY === 'number' ? hitY : (t.y - (iy / impLen) * hh * 0.6);

    const rx = cx - t.x;
    const ry = cy - t.y;

    const normWeight = getNormalizedHullWeight(t);
    const invMass = 1 / (normWeight * 1.25);

    const hullAng = t.angle || 0;
    const fwdX = Math.cos(hullAng);
    const fwdY = Math.sin(hullAng);
    const rightX = -fwdY;
    const rightY = fwdX;

    const impFwd = ix * fwdX + iy * fwdY;
    const impSide = ix * rightX + iy * rightY;

    // Вдоль гусениц катится свободнее, поперёк гусениц боковое сцепление сопротивляется
    const sideGripScale = 0.4;
    t.vx = (t.vx || 0) + fwdX * impFwd * invMass + rightX * impSide * invMass * sideGripScale;
    t.vy = (t.vy || 0) + fwdY * impFwd * invMass + rightY * impSide * invMass * sideGripScale;

    const invInertia = 1 / getHullMomentOfInertia(t);
    const torqueImpulse = (rx * iy - ry * ix) * invInertia * torqueScale;
    const turnRate = (t.hull && t.hull.turnRate) ? t.hull.turnRate : 2.0;
    const maxImpactSpin = turnRate * 1.2;

    t.hullTurnVel = clamp(
        (t.hullTurnVel || 0) + torqueImpulse * 1.05,
        -maxImpactSpin,
        maxImpactSpin
    );
}

export function collideObbVsObb(ax, ay, ahw, ahh, aAng, bx, by, bhw, bhh, bAng) {
    const aAxisX = { x: Math.cos(aAng), y: Math.sin(aAng) };
    const aAxisY = { x: -Math.sin(aAng), y: Math.cos(aAng) };
    const bAxisX = { x: Math.cos(bAng), y: Math.sin(bAng) };
    const bAxisY = { x: -Math.sin(bAng), y: Math.cos(bAng) };

    const axes = [aAxisX, aAxisY, bAxisX, bAxisY];
    const dx = bx - ax;
    const dy = by - ay;

    let minOverlap = Infinity;
    let smallestAxis = null;

    for (const axis of axes) {
        const projA = ahw * Math.abs(axis.x * aAxisX.x + axis.y * aAxisX.y) +
                      ahh * Math.abs(axis.x * aAxisY.x + axis.y * aAxisY.y);
        const projB = bhw * Math.abs(axis.x * bAxisX.x + axis.y * bAxisX.y) +
                      bhh * Math.abs(axis.x * bAxisY.x + axis.y * bAxisY.y);
        const dist = Math.abs(dx * axis.x + dy * axis.y);
        const overlap = projA + projB - dist;

        if (overlap <= 0) return null;
        if (overlap < minOverlap) {
            minOverlap = overlap;
            smallestAxis = axis;
        }
    }

    let nx = smallestAxis.x;
    let ny = smallestAxis.y;
    if (dx * nx + dy * ny > 0) {
        nx = -nx;
        ny = -ny;
    }

    return {
        nx,
        ny,
        overlap: minOverlap
    };
}

function resolveHullAgainstWorldRect(t, rx, ry, rw, rh, rAng) {
    const { hw, hh } = getTankHullExtents(t);
    const hit = collideObbVsObb(
        t.x, t.y, hw, hh, t.angle || 0,
        rx, ry, rw * 0.5, rh * 0.5, rAng || 0
    );
    if (!hit) return false;

    // Ищем угол корпуса танка, который глубже всего залез в препятствие, чтобы взять реальную точку контакта
    const corners = getHullCornersWorld(t);
    let bestCorner = { x: t.x - hit.nx * hw, y: t.y - hit.ny * hh };
    let maxDepth = -Infinity;

    for (const c of corners) {
        const rel = rotateVec2(c.x - rx, c.y - ry, -(rAng || 0));
        const dx = Math.abs(rel.x) - rw * 0.5;
        const dy = Math.abs(rel.y) - rh * 0.5;
        if (dx < 0 && dy < 0) {
            const depth = Math.min(-dx, -dy);
            if (depth > maxDepth) {
                maxDepth = depth;
                bestCorner = c;
            }
        }
    }

    applyContactImpulseAndTorque(t, bestCorner.x, bestCorner.y, hit.nx, hit.ny, hit.overlap);
    return true;
}

export function resolveTankHullProps(t) {
    if (!t || !G.map || !Array.isArray(G.map.props)) return;

    for (const p of G.map.props) {
        if (!p || !p.solid || p.isBorder) continue;

        if (p.shape === 'compound' && Array.isArray(p.parts) && p.parts.length > 0) {
            for (const part of p.parts) {
                const subX = (p.x || 0) + (part.x || 0);
                const subY = (p.y || 0) + (part.y || 0);
                const subAng = (p.angle || 0) + (part.angle || 0);
                if (part.shape === 'circle') {
                    const pr = part.r || ((part.w || 40) / 2);
                    resolveHullAgainstWorldRect(t, subX, subY, pr * 2, pr * 2, 0);
                } else {
                    resolveHullAgainstWorldRect(t, subX, subY, part.w || 40, part.h || 40, subAng);
                }
            }
            continue;
        }

        if (p.shape === 'rect') {
            resolveHullAgainstWorldRect(t, p.x, p.y, p.w, p.h, p.angle || 0);
        } else {
            const pr = (typeof p.r === 'number' ? p.r : (p.w || 0) / 2);
            resolveHullAgainstWorldRect(t, p.x, p.y, pr * 2, pr * 2, 0);
        }
    }
}

function getNormalizedHullWeight(t) {
    const rawWeight = (t && t.hull && typeof t.hull.weight === 'number') ? t.hull.weight : 1;
    const base = rawWeight > 15 ? rawWeight / 25 : Math.max(0.4, rawWeight);
    // Смягчаем разницу между лёгкими и тяжёлыми корпусами без порчи исходного weight
    return clamp(Math.pow(base, 0.45), 0.55, 2.2);
}

export function applyGunRecoil(t, turretAngle, force, torqueScale = 0.75) {
    if (!t || typeof t.vx !== 'number' || typeof t.vy !== 'number') return;

    const f = force || 0;
    if (Math.abs(f) < 0.001) return;

    const gunAng = typeof turretAngle === 'number' ? turretAngle : (t.turretAngle ?? t.angle ?? 0);
    const recX = -Math.cos(gunAng) * f;
    const recY = -Math.sin(gunAng) * f;

    const hullAng = t.angle || 0;
    const fwdX = Math.cos(hullAng);
    const fwdY = Math.sin(hullAng);
    const rightX = -fwdY;
    const rightY = fwdX;

    const recFwd = recX * fwdX + recY * fwdY;
    const recSide = recX * rightX + recY * rightY;

    const normWeight = getNormalizedHullWeight(t);
    const invMass = 1 / normWeight;

    // Вдоль гусениц — откат по инерции, поперёк — сцепление гусениц гасит боковой снос
    const lateralResist = 0.22;
    const dvFwd = recFwd * invMass;
    const dvSide = recSide * invMass * lateralResist;

    t.vx += fwdX * dvFwd + rightX * dvSide;
    t.vy += fwdY * dvFwd + rightY * dvSide;
    t._recoilGripTimer = 0.18;

    const { hw } = getTankHullExtents(t);
    const leverX = Math.cos(gunAng) * (hw * 0.55);
    const leverY = Math.sin(gunAng) * (hw * 0.55);
    const invInertia = 1 / getHullMomentOfInertia(t);
    const torqueImpulse = (leverX * recY - leverY * recX) * invInertia * torqueScale;

    const turnRate = (t.hull && t.hull.turnRate) ? t.hull.turnRate : 2.0;
    const maxSpin = turnRate * 1.15;
    t.hullTurnVel = clamp((t.hullTurnVel || 0) + torqueImpulse * 1.25, -maxSpin, maxSpin);
}