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
    const freeze = clamp(t.freezeProgress || 0, 0, 1);
    const freezeSpeedMult = 1 - freeze * 0.7;
    const freezeTurnMult = 1 - freeze * 0.6;

    const speedMult = freezeSpeedMult * (inWaterNow ? 0.5 : 1);
    const turnSpeedBase = ((t.hull && t.hull.turnRate) ? t.hull.turnRate : 2.0) * 0.78
        * (inWaterNow ? 0.7 : 1) * freezeTurnMult;
    const maxSpeed = ((t.hull && t.hull.speed) ? t.hull.speed : 150) * speedMult;

    let vFwd = (t.vx || 0) * fwdX + (t.vy || 0) * fwdY;
    let vSide = (t.vx || 0) * rightX + (t.vy || 0) * rightY;

    if (t._pushedCoastTimer > 0) {
        t._pushedCoastTimer = Math.max(0, t._pushedCoastTimer - dt);
    }

    const input = moveInput || 0;
    const targetFwd = input * maxSpeed;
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

    // --- Motion factor: current speed + actual acceleration ---
    const prevVFwd = (typeof t._prevVFwd === 'number') ? t._prevVFwd : vFwd;
    const accelMag = dt > 1e-6 ? Math.abs(vFwd - prevVFwd) / dt : 0;
    t._prevVFwd = vFwd;

    const speedRatio = clamp(Math.abs(vFwd) / Math.max(1, maxSpeed), 0, 1);
    const accelRatio = clamp(accelMag / Math.max(1, maxSpeed * 1.6), 0, 1);
    const motionFactor = clamp(Math.max(speedRatio, accelRatio), 0, 1);

    // Less lateral grip while moving/accelerating -> more slide/drift
    const baseGripRate = (t._recoilGripTimer > 0) ? 6.5 : 3.4;
    const gripRate = baseGripRate * (1 - motionFactor * 0.15);

    if (t._recoilGripTimer > 0) {
        t._recoilGripTimer = Math.max(0, t._recoilGripTimer - dt);
    }
    const lateralGrip = Math.exp(-gripRate * dt);
    vSide *= lateralGrip;

    t.vx = fwdX * vFwd + rightX * vSide;
    t.vy = fwdY * vFwd + rightY * vSide;

    if (typeof t.hullTurnVel !== 'number') t.hullTurnVel = 0;

    // Turning is also driven by motion
    const turnSpeed = turnSpeedBase * (1 + motionFactor * 0.12);

    if ((turnInput || 0) !== 0) {
        const targetTurnVel = turnInput * turnSpeed;
        const turnAccel = Math.max(2.6, turnSpeed * 3.2) * (1 + motionFactor * 0.25);
        t.hullTurnVel += clamp(targetTurnVel - t.hullTurnVel, -turnAccel * (dt / 1.5), turnAccel * (dt / 1.5));
    } else {
        // Less grip at speed -> hull rotation coasts longer instead of snapping to 0
        const damping = 12.5 - motionFactor * 4.0;
        t.hullTurnVel *= Math.exp(-damping * (dt/2));
        if (Math.abs(t.hullTurnVel) < 0.01) t.hullTurnVel = 0;
    }

    t.hullTurnVel = clamp(t.hullTurnVel, -turnSpeed * 1.25, turnSpeed * 1.25);
    t.angle += t.hullTurnVel * dt;
}