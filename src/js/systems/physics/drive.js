// Движение танка: тяга гусениц, боковое скольжение, поворот корпуса.
import { clamp } from '../../utils.js';
import { inWater } from './queries.js';

export function applyTankDriveAndGrip(t, moveInput, turnInput, dt) {
    if (!t) return;
    t._lastMoveInput = moveInput || 0;
    t._lastTurnInput = turnInput || 0;
    const ang = t.angle || 0;
    const fwdX = Math.cos(ang);
    const fwdY = Math.sin(ang);
    const rightX = -fwdY;
    const rightY = fwdX;

    const inWaterNow = inWater(t);
    const speedMult = (t.slowTimer > 0 ? 0.4 : 1) * (inWaterNow ? 0.5 : 1);
    // Чуть спокойнее скорость поворота самого корпуса
    const turnSpeed = ((t.hull && t.hull.turnRate) ? t.hull.turnRate : 2.0) * 0.78 * (inWaterNow ? 0.7 : 1) * (t.slowTimer > 0 ? 0.5 : 1);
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

    if (t._pushedCoastTimer > 0) {
        t._pushedCoastTimer = Math.max(0, t._pushedCoastTimer - dt);
    }

    const input = moveInput || 0;
    const targetFwd = input * maxSpeed;
    // Если танк недавно толкнули и он не жмёт тормоз в противоположную сторону — снижаем торможение в 4 раза
    const isBrakingOpposite = (input > 0 && vFwd < -5) || (input < 0 && vFwd > 5);
    const coastingFromPush = (t._pushedCoastTimer > 0) && !isBrakingOpposite;
    const accelRate = coastingFromPush
        ? maxSpeed * 0.35
        : (input !== 0 ? maxSpeed * 1.35 : maxSpeed * 1.45);

    const pushedFasterForward = input > 0 && vFwd > targetFwd;
    const pushedFasterReverse = input < 0 && vFwd < targetFwd;

    if (pushedFasterForward || pushedFasterReverse) {
        vFwd *= Math.exp(-1.1 * dt);
    } else {
        vFwd += clamp(targetFwd - vFwd, -accelRate * dt, accelRate * dt);
    }

    const gripRate = (t._recoilGripTimer > 0) ? 6.5 : 3.4;
    if (t._recoilGripTimer > 0) {
        t._recoilGripTimer = Math.max(0, t._recoilGripTimer - dt);
    }
    const lateralGrip = Math.exp(-gripRate * dt);
    vSide *= lateralGrip;

    t.vx = fwdX * vFwd + rightX * vSide;
    t.vy = fwdY * vFwd + rightY * vSide;
}
