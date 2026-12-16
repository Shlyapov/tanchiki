import { clamp, TAU } from './utils.js';

// Нормализация угла в диапазон (-PI, PI].
export function normAngle(a) {
    while (a > Math.PI) a -= TAU;
    while (a < -Math.PI) a += TAU;
    return a;
}

// Плавное вращение башни с ускорением/торможением.
export function stepTurretRotation(t, desiredAngle, maxSpeed, dt, accelRate = 12, deadzone = 0.01, turretTurnUpRate) {
    if (!t) return;
    if (typeof t.turretTurnVel !== 'number') t.turretTurnVel = 0;

    const gunTurnUpRate = (t.gun && typeof t.gun.turretTurnUpRate === 'number')
        ? t.gun.turretTurnUpRate
        : turretTurnUpRate;
    const turnUpRate = (typeof gunTurnUpRate === 'number') ? gunTurnUpRate : accelRate;

    let delta = (desiredAngle - t.turretAngle) % TAU;
    if (delta > Math.PI) delta -= TAU;
    if (delta < -Math.PI) delta += TAU;

    const absDelta = Math.abs(delta);
    const dir = Math.sign(delta);

    // 1. Instant stop when inside the deadzone
    if (absDelta <= deadzone) {
        if (delta !== 0) t.turretAngle += delta;
        t.turretTurnVel = 0;
        return;
    }

    // 2. Instant stop if the player reverses direction (fixes overturning)
    if (t.turretTurnVel !== 0 && Math.sign(t.turretTurnVel) !== dir) {
        t.turretTurnVel = 0;
    }

    const stopSpeed = Math.sqrt(Math.max(0, 2 * turnUpRate * 0.65 * Math.max(0, absDelta - deadzone)));
    const targetVel = dir * Math.min(maxSpeed, stopSpeed);

    // 3. Asymmetric acceleration: spin up slowly, but clamp down immediately when stopping
    if (Math.abs(targetVel) > Math.abs(t.turretTurnVel)) {
        const maxVelDelta = turnUpRate * dt;
        const velDiff = targetVel - t.turretTurnVel;
        t.turretTurnVel += clamp(velDiff, -maxVelDelta, maxVelDelta);
    } else {
        t.turretTurnVel = targetVel;
    }

    let step = t.turretTurnVel * dt;
    
    // Prevent stepping past desiredAngle on the final frame
    if (Math.abs(step) >= absDelta) {
        t.turretAngle = desiredAngle;
        t.turretTurnVel = 0;
        return;
    }

    t.turretAngle += step;
}
