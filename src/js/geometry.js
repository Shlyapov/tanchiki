import { clamp, TAU } from './utils.js';

export function normAngle(a) {
    while (a > Math.PI) a -= TAU;
    while (a < -Math.PI) a += TAU;
    return a;
}

export function stepTurretRotation(t, desiredAngle, maxSpeed, dt, accelRate = 12, deadzone = 0.01, turretTurnUpRate) {
    if (!t) return;
    if (typeof t.turretTurnVel !== 'number') t.turretTurnVel = 0;

    // Заморозка плавно режет и скорость, и ускорение
    const freeze = clamp(t.freezeProgress || 0, 0, 1);
    const freezeMult = 1 - freeze * 0.8;

    const maxSpeedEff = maxSpeed * freezeMult;

    // turretTurnUpRate: приоритет — gun.turretTurnUpRate из config.js,
    // затем переданный 7-й аргумент, затем accelRate.
    const gunTurnUpRate = (t.gun && typeof t.gun.turretTurnUpRate === 'number')
        ? t.gun.turretTurnUpRate
        : undefined;
    const baseTurnUp = (typeof gunTurnUpRate === 'number')
        ? gunTurnUpRate
        : ((typeof turretTurnUpRate === 'number') ? turretTurnUpRate : accelRate);
    const accelEff = baseTurnUp * freezeMult;

    let delta = (desiredAngle - t.turretAngle) % TAU;
    if (delta > Math.PI) delta -= TAU;
    if (delta < -Math.PI) delta += TAU;

    const absDelta = Math.abs(delta);
    const dir = Math.sign(delta);

    // Уже в мёртвой зоне — снап и стоп
    if (absDelta <= deadzone) {
        t.turretAngle = desiredAngle;
        t.turretTurnVel = 0;
        return;
    }

    // Смена направления — мгновенно гасим скорость
    if (t.turretTurnVel !== 0 && Math.sign(t.turretTurnVel) !== dir) {
        t.turretTurnVel = 0;
    }

    // Целевая скорость — сразу полная maxSpeedEff
    const targetVel = dir * maxSpeedEff;

    if (Math.abs(targetVel) > Math.abs(t.turretTurnVel)) {
        // Разгон с темпом turretTurnUpRate (рад/с²)
        const maxVelDelta = accelEff * dt;
        const velDiff = targetVel - t.turretTurnVel;
        t.turretTurnVel += clamp(velDiff, -maxVelDelta, maxVelDelta);
    } else {
        // Если уже быстрее целевой — сбрасываем сразу
        t.turretTurnVel = targetVel;
    }

    const step = t.turretTurnVel * dt;

    // Доехали/перескочили — снап в цель и резкий стоп
    if (Math.abs(step) >= absDelta) {
        t.turretAngle = desiredAngle;
        t.turretTurnVel = 0;
        return;
    }

    t.turretAngle += step;
}