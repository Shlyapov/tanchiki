// Импульсы корпуса: попадание снаряда/луча и отдача орудия.
import { clamp } from '../../utils.js';
import { getTankHullExtents, getHullMomentOfInertia, getNormalizedHullWeight } from './hull.js';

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
