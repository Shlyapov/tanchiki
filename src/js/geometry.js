import { clamp, TAU } from './utils.js';

// Нормализация угла в диапазон (-PI, PI].
export function normAngle(a) {
    while (a > Math.PI) a -= TAU;
    while (a < -Math.PI) a += TAU;
    return a;
}

// Точка вращения башни (пивот) в мировых координатах.
// turretOffsetX сдвигает центр башни вдоль корпуса.
export function getTurretPivot(t) {
    if (!t) return { x: 0, y: 0 };
    const offX = (t.hull && t.hull.turretOffsetX) || 0;
    return { x: t.x + Math.cos(t.angle) * offX, y: t.y + Math.sin(t.angle) * offX };
}

// Плавное вращение башни с ускорением/торможением.
export function stepTurretRotation(t, desiredAngle, maxSpeed, dt, accelRate = 12, deadzone = 0.01) {
    if (!t) return;
    if (typeof t.turretTurnVel !== 'number') t.turretTurnVel = 0;

    let delta = (desiredAngle - t.turretAngle) % TAU;
    if (delta > Math.PI) delta -= TAU;
    if (delta < -Math.PI) delta += TAU;

    if (Math.abs(delta) <= deadzone && Math.abs(t.turretTurnVel) < 0.05) {
        t.turretTurnVel = 0;
        return;
    }

    const absDelta = Math.abs(delta);
    const dir = Math.sign(delta);

    const stopSpeed = Math.sqrt(Math.max(0, 2 * accelRate * 0.65 * Math.max(0, absDelta - deadzone)));
    const targetVel = dir * Math.min(maxSpeed, stopSpeed);

    const maxVelDelta = accelRate * dt;
    const velDiff = targetVel - t.turretTurnVel;
    t.turretTurnVel += clamp(velDiff, -maxVelDelta, maxVelDelta);

    let step = t.turretTurnVel * dt;
    if (Math.abs(step) > absDelta && Math.abs(t.turretTurnVel) <= maxSpeed * 0.45) {
        step = delta;
        t.turretTurnVel *= Math.exp(-10 * dt);
    }

    t.turretAngle += step;
}
