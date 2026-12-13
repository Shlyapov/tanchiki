// Геометрия и инерция корпуса танка: углы OBB, масса, импульсы в точке контакта.
import { clamp } from '../../utils.js';

export function rotateVec2(x, y, ang) {
    if (!ang) return { x, y };
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    return {
        x: x * cos - y * sin,
        y: x * sin + y * cos
    };
}

export function getTankHullExtents(t) {
    const hw = ((t.hull && t.hull.w) ? t.hull.w : (t.r || 24) * 1.9) * 0.5;
    const hh = ((t.hull && t.hull.h) ? t.hull.h : (t.r || 24) * 1.5) * 0.5;
    return { hw, hh };
}

// Проверяет пересечение двух ориентированных прямоугольников (OBB) по 4 осям (SAT)
export function getHullCornersWorld(t) {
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

export function getHullMomentOfInertia(t) {
    const { hw, hh } = getTankHullExtents(t);
    const mass = (t.hull && t.hull.weight) ? Math.max(1, t.hull.weight) : 3;
    // Момент инерции прямоугольника: m * (w^2 + h^2) / 12 (масштабируем под 2D-аркаду)
    return Math.max(800, (mass * (4 * hw * hw + 4 * hh * hh)) / 12);
}

// Применяет нормальный импульс в точке контакта (cx, cy) с нормалью (nx, ny)
export function applyContactImpulseAndTorque(t, cx, cy, nx, ny, penetration) {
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

export function getNormalizedHullWeight(t) {
    const rawWeight = (t && t.hull && typeof t.hull.weight === 'number') ? t.hull.weight : 1;
    const base = rawWeight > 15 ? rawWeight / 25 : Math.max(0.4, rawWeight);
    // Смягчаем разницу между лёгкими и тяжёлыми корпусами без порчи исходного weight
    return clamp(Math.pow(base, 0.45), 0.55, 2.2);
}
