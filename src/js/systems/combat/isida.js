// Изида: выбор цели и лечение/вампиризм лучом.
import { G, K, mouse, isFreeForAll } from '../../state.js';
import { angleDiff } from '../../utils.js';
import { soundManager } from '../../audio/soundManager.js';
import { isSameTeam, canDamageTank } from './team.js';
import { hasMapLineOfSight } from './los.js';
import { damageTank, healTank, needsHealing } from './damage.js';
import { spawnHealPlus } from './particles.js';
import { getWorldVolumeScale } from './sounds.js';

export function isIsidaTargetStillValid(t, cand, kind) {
    if (!cand || cand === t || !cand.alive || cand.dead || cand.spawnTimer > 0) return false;
    const g = t.gun;
    const range = g.range || 180;
    const cone = (g.beamCone || 0.42) * 1.15;
    const dx = cand.x - t.x;
    const dy = cand.y - t.y;
    const dist = Math.hypot(dx, dy);

    if (dist > range + cand.r) return false;
    if (kind === 'heal' && (!isSameTeam(t, cand) || !needsHealing(cand))) return false;
    if (kind === 'drain' && !canDamageTank(t, cand)) return false;

    const ang = Math.atan2(dy, dx);
    if (angleDiff(t.turretAngle, ang) > cone) return false;
    return hasMapLineOfSight(t.x, t.y, cand.x, cand.y);
}

export function findIsidaTarget(t) {
    const g = t.gun;
    const range = g.range || 180;
    const cone = g.beamCone || 0.42;
    const isFriendlyTeam = !isFreeForAll() && (t.team === 'player' || t.team === 'ally');
    const alliesList = isFriendlyTeam
        ? [...new Set([G.player, ...(G.allies || [])].filter(Boolean))]
        : [];
    const enemiesList = isFreeForAll()
        ? [G.player, ...(G.bots || []), ...(G.allies || [])].filter(x => x && x !== t)
        : (isFriendlyTeam ? (G.bots || []) : [G.player, ...(G.allies || [])]);

    if (t._isidaLockedTarget && isIsidaTargetStillValid(t, t._isidaLockedTarget, t._isidaLockedKind)) {
        return { tank: t._isidaLockedTarget, kind: t._isidaLockedKind };
    }
    t._isidaLockedTarget = null;
    t._isidaLockedKind = null;

    let best = null;
    let bestScore = Infinity;

    // Сначала ищем союзников, которым действительно нужна помощь
    for (const cand of alliesList) {
        if (!cand || cand === t || !cand.alive || cand.dead || cand.spawnTimer > 0) continue;
        if (!isSameTeam(t, cand) || !needsHealing(cand)) continue;
        const dx = cand.x - t.x,
            dy = cand.y - t.y;
        const dist = Math.hypot(dx, dy);
        if (dist > range + cand.r) continue;
        const ang = Math.atan2(dy, dx);
        const diff = angleDiff(t.turretAngle, ang);
        if (diff <= cone && hasMapLineOfSight(t.x, t.y, cand.x, cand.y)) {
            const score = dist + diff * 140;
            if (score < bestScore) {
                bestScore = score;
                best = { tank: cand, kind: 'heal' };
            }
        }
    }

    // Если нашли цель для лечения, возвращаем её
    if (best) {
        t._isidaLockedTarget = best.tank;
        t._isidaLockedKind = best.kind;
        return best;
    }

    // Ищем врагов для атаки
    for (const cand of enemiesList) {
        if (!canDamageTank(t, cand)) continue;
        const dx = cand.x - t.x,
            dy = cand.y - t.y;
        const dist = Math.hypot(dx, dy);
        if (dist > range + cand.r) continue;
        const ang = Math.atan2(dy, dx);
        const diff = angleDiff(t.turretAngle, ang);
        if (diff <= cone && hasMapLineOfSight(t.x, t.y, cand.x, cand.y)) {
            const score = dist + diff * 160;
            if (score < bestScore) {
                bestScore = score;
                best = { tank: cand, kind: 'drain' };
            }
        }
    }

    if (best) {
        t._isidaLockedTarget = best.tank;
        t._isidaLockedKind = best.kind;
    }

    return best;
}

export function updateIsida(t, dt, active = null) {
    const g = t.gun;
    if (!t._uid) {
        t._uid = `${t.team || 't'}_${Math.random().toString(36).slice(2, 8)}`;
    }
    const loopKey = `isida_loop_${t._uid}`;
    // При вызове из updateTankWeapons сюда передаётся готовое состояние луча
    // (с учётом боезапаса). Прямой вызов без аргумента работает по-старому.
    if (typeof active !== 'boolean') {
        active = (t === G.player)
            ? Boolean(K['Space'] || K['KeyF'] || (mouse && mouse.down))
            : Boolean(t._isidaFiring);
    }

    if (!active) {
        t._isidaFiring = false;
        t._isidaLockedTarget = null;
        t._isidaLockedKind = null;
        t._isidaIdleOrb = null;
        t._isidaVisual = null; // <--- ДОБАВИТЬ ЭТО
        soundManager.stopLoop(loopKey);
        if (t === G.player) soundManager.stopLoop('isida_loop');
        return;
    }

    if (t !== G.player) {
        t._isidaFiring = false;
    }

    const r = t.hull.turretR;
    const offX = t.hull.turretOffsetX || 0;
    const anchorX = t.x + Math.cos(t.angle) * offX;
    const anchorY = t.y + Math.sin(t.angle) * offX;
    const tipDist = r * 0.2 + g.barrel.len * 0.85;
    const mx = anchorX + Math.cos(t.turretAngle) * tipDist;
    const my = anchorY + Math.sin(t.turretAngle) * tipDist;

    const vol = getWorldVolumeScale(mx, my, 1250);
    if (vol > 0) {
        soundManager.playLoop(loopKey, { soundId: 'isida_loop', volumeScale: vol });
    } else {
        soundManager.stopLoop(loopKey);
    }

    const found = findIsidaTarget(t);

    if (!found) {
        t._isidaIdleOrb = { x: mx, y: my, r: 4.2 };
        t._isidaVisual = null;
        return;
    }

    t._isidaIdleOrb = null;
    const target = found.tank;
    const isHeal = (found.kind === 'heal');
    const stepDt = Math.min(dt, g.tickRate || 0.08);
    if (isHeal) {
        healTank(target, (g.healPerSec || 36) * stepDt, false);
        // Лечение постепенно снимает горение и заморозку с союзника.
        const cleanse = 0.35 * dt;
        if (target.heatProgress > 0) target.heatProgress = Math.max(0, target.heatProgress - cleanse);
        if (target.freezeProgress > 0) target.freezeProgress = Math.max(0, target.freezeProgress - cleanse);
        if (Math.random() < 0.22) spawnHealPlus(target);
    } else {
        const prevHp = target.hp;
        const dmg = (g.dps || 46) * stepDt;
        damageTank(target, dmg, t);
        const actualDealt = Math.max(0, prevHp - target.hp);
        const leechAmt = actualDealt * (g.leechRatio ?? 0.5);
        healTank(t, leechAmt, true);
    }

    const dx = target.x - mx;
    const dy = target.y - my;
    const dist = Math.hypot(dx, dy);

    // Вычисляем конечную точку с привязкой к краю танка
    const maxBeamLen = g.range || 180;
    const targetR = target.r || 24;
    const dirX = dist > 0 ? dx / dist : 1;
    const dirY = dist > 0 ? dy / dist : 0;
    
    // Сдвигаем точку к центру танка на его радиус (0.8 для небольшого нахлеста)
    const clampedDist = Math.min(dist, maxBeamLen + targetR);
    const endX = mx + dirX * clampedDist;
    const endY = my + dirY * clampedDist;

    const beamColor = isHeal ? '#0fff1b' : '#ff1111';

    t._isidaVisual = { startX: mx, startY: my, endX, endY, color: beamColor };

    G.beams.push({
        x1: mx, y1: my, x2: endX, y2: endY,
        life: 0.01, maxLife: 0.04,
        color: beamColor, isIsida: true, kind: found.kind
    });
}
