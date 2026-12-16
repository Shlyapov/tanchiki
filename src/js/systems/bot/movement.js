// Движение бота: руление, привод, башня, стрельба.
import { clamp, angleDiff } from '../../utils.js';
import { inWater, clampToMap, hasLOS } from '../../physics.js';
import { hasMapLineOfSight, fire } from '../../combat.js';
import { normAngle, stepTurretRotation } from '../../geometry.js';
import { getUnjamHeading, findAStarPath } from './navGrid.js';
import { getAllyPool, getBotRangeRole, ensureBotBaseAnchor, pickRoamGoal, findIsidaHealTarget, findPriorityEnemyTarget, choosePointOfInterest } from './targeting.js';
import { G } from '../../state.js';
export function updateBot(b, dt) {
    if (!b.alive || b.dead) return;
    if (b.slowTimer > 0) b.slowTimer = Math.max(0, b.slowTimer - dt);
    if (b._lockTimer > 0) b._lockTimer = Math.max(0, b._lockTimer - dt);
    if (b._poiHoldTimer > 0) b._poiHoldTimer = Math.max(0, b._poiHoldTimer - dt);

    if (typeof b.vx !== 'number') b.vx = 0;
    if (typeof b.vy !== 'number') b.vy = 0;
    if (typeof b._repathTimer !== 'number') b._repathTimer = 0;
    if (typeof b._unjamTimer !== 'number') b._unjamTimer = 0;

    if (b.strafeTimer > 0) {
        b.strafeTimer -= dt;
    } else {
        b.strafe = Math.random() < 0.5 ? 1 : -1;
        b.strafeTimer = 2.8 + Math.random() * 2.0;
    }

    if (typeof b._lastCheckX !== 'number') {
        b._lastCheckX = b.x;
        b._lastCheckY = b.y;
        b._stuckTimer = 0;
    }
    const moved = Math.hypot(b.x - b._lastCheckX, b.y - b._lastCheckY);
    if (moved < 20) {
        b._stuckTimer += dt;
    } else {
        b._lastCheckX = b.x;
        b._lastCheckY = b.y;
        b._stuckTimer = 0;
    }

    const isIsida = !!(b.gun && b.gun.isIsida);
    const role = getBotRangeRole(b.gun);
    const closeGun = role === 'short';
    const baseAnchor = ensureBotBaseAnchor(b);

    const hpRatio = b.hp / (b.maxHp || 100);
    if (hpRatio <= 0.30) {
        b._retreating = true;
    } else if (hpRatio >= 0.45) {
        b._retreating = false;
    }

    if (b._pushingTankTimer > 0) {
        b._pushingTankTimer = Math.max(0, b._pushingTankTimer - dt);
        b._stuckTimer = 0;
        b._lastCheckX = b.x;
        b._lastCheckY = b.y;
    }

    if (b._stuckTimer > 0.75) {
        b._stuckSpotX = b.x;
        b._stuckSpotY = b.y;
        b._unjamTimer = 0.85;
        b._unjamAng = getUnjamHeading(b);
        b._path = null;
        b._repathTimer = 0;
        b._stuckTimer = 0;
        b._lastCheckX = b.x;
        b._lastCheckY = b.y;
        b._lockedEnemy = null;
        b._lockTimer = 0;
        if (!b._activeTarget) {
            b._roamGoal = pickRoamGoal(b, role);
        }
    }

    let healTarget = null;
    let enemyTarget = null;

    const hasLosFn = (x1, y1, x2, y2) => typeof hasMapLineOfSight === 'function'
        ? hasMapLineOfSight(x1, y1, x2, y2)
        : hasLOS(x1, y1, x2, y2);

    if (isIsida) {
        const selfLowHp = (b.hp / (b.maxHp || 100)) < 0.5;
        const gunRange = (b.gun && b.gun.range) ? b.gun.range : 180;

        if (selfLowHp) {
            enemyTarget = findPriorityEnemyTarget(b, role);
            if (!enemyTarget) {
                healTarget = findIsidaHealTarget(b);
            }
        } else {
            healTarget = findIsidaHealTarget(b);

            if (healTarget) {
                const distToAlly = Math.hypot(healTarget.x - b.x, healTarget.y - b.y);
                const allyInDirectHealZone = distToAlly <= (gunRange * 1.6 + (healTarget.r || 24))
                    && hasLosFn(b.x, b.y, healTarget.x, healTarget.y);

                if (!allyInDirectHealZone) {
                    const oppEnemy = findPriorityEnemyTarget(b, role);
                    if (oppEnemy) {
                        const distToEnemy = Math.hypot(oppEnemy.x - b.x, oppEnemy.y - b.y);
                        if (distToEnemy <= gunRange * 1.45 + (oppEnemy.r || 24)) {
                            enemyTarget = oppEnemy;
                        }
                    }
                }
            } else {
                enemyTarget = findPriorityEnemyTarget(b, role);
            }
        }
    } else {
        enemyTarget = findPriorityEnemyTarget(b, role);
    }

    if (enemyTarget && hasLosFn(b.x, b.y, enemyTarget.x, enemyTarget.y)) {
        b._lastKnownEnemyPos = { x: enemyTarget.x, y: enemyTarget.y, timer: 3.0 };
    } else if (b._lastKnownEnemyPos) {
        b._lastKnownEnemyPos.timer -= dt;
        if (b._lastKnownEnemyPos.timer <= 0) {
            b._lastKnownEnemyPos = null;
        }
    }

    choosePointOfInterest(b, enemyTarget || healTarget, role, baseAnchor);

    let retreatAnchor = baseAnchor;
    if (b._retreating && !isIsida) {
        const allies = getAllyPool(b);
        const friendlyIsida = allies.find(a => a.gun && a.gun.isIsida);
        if (friendlyIsida) {
            retreatAnchor = friendlyIsida;
        }
    }

    const goalObj = b._retreating
        ? retreatAnchor
        : ((isIsida && healTarget)
            ? healTarget
            : (enemyTarget || b._lastKnownEnemyPos || null));

    if (!goalObj && (!b._roamGoal || Math.hypot(b._roamGoal.x - b.x, b._roamGoal.y - b.y) < 130)) {
        b._roamGoal = pickRoamGoal(b, role);
    }
    const goalPos = goalObj ? { x: goalObj.x, y: goalObj.y } : b._roamGoal;

    b._repathTimer = Math.max(0, b._repathTimer - dt);
    const targetMoved = b._lastGoalPos
        ? Math.hypot(goalPos.x - b._lastGoalPos.x, goalPos.y - b._lastGoalPos.y) > 300
        : true;

    if (!b._path || b._path.length === 0 || b._repathTimer <= 0 || targetMoved) {
        b._path = findAStarPath(b, goalPos.x, goalPos.y);
        b._lastGoalPos = { x: goalPos.x, y: goalPos.y };
        b._repathTimer = 1.5;
    }

    while (b._path && b._path.length > 1) {
        const pt = b._path[0];
        if (Math.hypot(pt.x - b.x, pt.y - b.y) < 85) {
            b._path.shift();
        } else {
            break;
        }
    }

    let mvx = 0;
    let mvy = 0;
    let shouldFire = false;

    if (isIsida && healTarget && !enemyTarget && !b._retreating) {
        const dx = healTarget.x - b.x;
        const dy = healTarget.y - b.y;
        const dist = Math.hypot(dx, dy) || 1;
        const angToAlly = Math.atan2(dy, dx);
        const hasLine = hasLosFn(b.x, b.y, healTarget.x, healTarget.y);
        const maxHealRange = ((b.gun && b.gun.range) ? b.gun.range : 180) + (healTarget.r || 24);
        const cone = (b.gun && b.gun.beamCone) ? b.gun.beamCone * 1.15 : 0.48;

        b._poiX = healTarget.x;
        b._poiY = healTarget.y;
        b._poiHoldTimer = 1.5;

        if (hasLine) {
            if (dist > maxHealRange * 0.78) {
                mvx = dx / dist;
                mvy = dy / dist;
            }
            if (dist <= maxHealRange && angleDiff(b.turretAngle, angToAlly) <= cone) {
                shouldFire = true;
            }
        } else {
            const wp = (b._path && b._path[0]) || healTarget;
            const wdx = wp.x - b.x;
            const wdy = wp.y - b.y;
            const wdist = Math.hypot(wdx, wdy) || 1;
            mvx = wdx / wdist;
            mvy = wdy / wdist;
        }
    } else if (isIsida && healTarget && enemyTarget && !b._retreating) {
        const wp = (b._path && b._path[0]) || healTarget;
        const wdx = wp.x - b.x;
        const wdy = wp.y - b.y;
        const wdist = Math.hypot(wdx, wdy) || 1;
        mvx = wdx / wdist;
        mvy = wdy / wdist;

        const edx = enemyTarget.x - b.x;
        const edy = enemyTarget.y - b.y;
        const edist = Math.hypot(edx, edy) || 1;
        const angToEnemy = Math.atan2(edy, edx);
        const gunRange = (b.gun && b.gun.range) ? b.gun.range : 180;
        const effectiveMaxRange = gunRange + (enemyTarget.r || 24);

        b._poiX = enemyTarget.x;
        b._poiY = enemyTarget.y;
        b._poiHoldTimer = 1.0;

        if (hasLosFn(b.x, b.y, enemyTarget.x, enemyTarget.y) && edist <= effectiveMaxRange && angleDiff(b.turretAngle, angToEnemy) <= 0.55) {
            shouldFire = true;
        }
    } else if (enemyTarget) {
        const dx = enemyTarget.x - b.x;
        const dy = enemyTarget.y - b.y;
        const dist = Math.hypot(dx, dy) || 1;
        const angToEnemy = Math.atan2(dy, dx);
        const hasLine = hasLosFn(b.x, b.y, enemyTarget.x, enemyTarget.y);
        const gunRange = (b.gun && b.gun.range) ? b.gun.range : 700;
        const effectiveMaxRange = gunRange + (enemyTarget.r || 24);

        if (b._retreating) {
            const wp = (b._path && b._path[0]) || retreatAnchor;
            const wdx = wp.x - b.x;
            const wdy = wp.y - b.y;
            const wdist = Math.hypot(wdx, wdy);

            if (wdist > 55) {
                mvx = wdx / wdist;
                mvy = wdy / wdist;
            } else if (hasLine && dist < effectiveMaxRange * 0.9) {
                mvx = -dx / dist;
                mvy = -dy / dist;
            }

            const fireCone = closeGun ? 0.55 : 0.24;
            if (hasLine && dist <= effectiveMaxRange && angleDiff(b.turretAngle, angToEnemy) <= fireCone) {
                shouldFire = true;
            }
        } else if (role === 'long') {
            const distFromBase = Math.hypot(b.x - baseAnchor.x, b.y - baseAnchor.y);
            const maxLeashFromBase = 360;

            if (distFromBase > maxLeashFromBase + 45) {
                const toBaseX = baseAnchor.x - b.x;
                const toBaseY = baseAnchor.y - b.y;
                const bDist = Math.hypot(toBaseX, toBaseY) || 1;
                mvx = (toBaseX / bDist) * 0.65;
                mvy = (toBaseY / bDist) * 0.65;
            } else if (hasLine) {
                const dirX = dx / dist;
                const dirY = dy / dist;
                let radial = 0;
                if (dist > effectiveMaxRange * 0.92) radial = 0.25;
                else if (dist < 220) radial = -0.25;

                if (radial !== 0) {
                    mvx = dirX * radial;
                    mvy = dirY * radial;
                }
            } else if (distFromBase > 110) {
                const wp = (b._path && b._path[0]) || baseAnchor;
                const wdx = wp.x - b.x;
                const wdy = wp.y - b.y;
            const wdist = Math.hypot(wdx, wdy) || 1;
                if (wdist > 65) {
                    mvx = (wdx / wdist) * 0.5;
                    mvy = (wdy / wdist) * 0.5;
                }
            }

            if (hasLine && dist <= effectiveMaxRange && angleDiff(b.turretAngle, angToEnemy) <= 0.22) {
                shouldFire = true;
            }
        } else if (closeGun) {
            if (hasLine) {
                const closeTargetDist = Math.min(85, ((b.gun && b.gun.ideal) ? b.gun.ideal * 0.55 : 85));
                const dirX = dx / dist;
                const dirY = dy / dist;

                if (dist > closeTargetDist + 25) {
                    mvx = dirX;
                    mvy = dirY;
                } else if (dist < closeTargetDist - 25) {
                    mvx = -dirX * 0.45;
                    mvy = -dirY * 0.45;
                }

                if (dist <= effectiveMaxRange && angleDiff(b.turretAngle, angToEnemy) <= 0.55) {
                    shouldFire = true;
                }
            } else {
                const wp = (b._path && b._path[0]) || enemyTarget;
                const wdx = wp.x - b.x;
                const wdy = wp.y - b.y;
                const wdist = Math.hypot(wdx, wdy) || 1;
                mvx = wdx / wdist;
                mvy = wdy / wdist;
            }
        } else {
            if (hasLine) {
                const ideal = (b.gun && b.gun.ideal) ? b.gun.ideal : 270;
                const dirX = dx / dist;
                const dirY = dy / dist;
                let radial = 0;
                if (dist > ideal + 115) radial = 0.7;
                else if (dist < ideal - 115) radial = -0.45;

                if (radial !== 0) {
                    mvx = dirX * radial;
                    mvy = dirY * radial;
                }

                if (dist <= effectiveMaxRange && angleDiff(b.turretAngle, angToEnemy) <= 0.24) {
                    shouldFire = true;
                }
            } else {
                const wp = (b._path && b._path[0]) || enemyTarget;
                const wdx = wp.x - b.x;
                const wdy = wp.y - b.y;
                const wdist = Math.hypot(wdx, wdy) || 1;
                mvx = wdx / wdist;
                mvy = wdy / wdist;
            }
        }
    } else {
        const wp = (b._path && b._path[0]) || b._roamGoal || baseAnchor;
        const wdx = wp.x - b.x;
        const wdy = wp.y - b.y;
        const wdist = Math.hypot(wdx, wdy) || 1;
        if (wdist > 60) {
            mvx = wdx / wdist;
            mvy = wdy / wdist;
        }
        shouldFire = false;
    }

    const baseMaxSpeed = (b.hull && b.hull.speed) ? b.hull.speed : 130;
    const turnRate = (b.hull && b.hull.turnRate) ? b.hull.turnRate : 1.8;
    const inWaterNow = inWater(b);
    const speedMult = (b.slowTimer > 0 ? 0.4 : 1) * (inWaterNow ? 0.5 : 1);
    const maxSpeed = baseMaxSpeed * speedMult;

        // Проактивный и контактный объезд танков (включая боковое удержание дистанции, чтобы не притираться)
    const allTanks = [G.player, ...(G.allies || []), ...(G.bots || [])];
    const fwdX = Math.cos(b.angle || 0);
    const fwdY = Math.sin(b.angle || 0);
    let avoidingTank = false;

    for (const other of allTanks) {
        if (!other || other === b || !other.alive || other.dead || (other.spawnTimer || 0) > 0) continue;

        const ox = other.x - b.x;
        const oy = other.y - b.y;
        const dist = Math.hypot(ox, oy);
        const isMeleeTarget = (other === enemyTarget && closeGun);
        const avoidRadius = isMeleeTarget
            ? ((b.r || 24) + (other.r || 24) + 34)
            : ((b.r || 24) + (other.r || 24) + 140);

        if (dist > 1 && dist < avoidRadius) {
            const dirX = ox / dist;
            const dirY = oy / dist;
            const aheadDot = fwdX * dirX + fwdY * dirY;

            // Реагируем на танки спереди И сбоку (aheadDot > -0.25), чтобы бот не доворачивал обратно в тебя при объезде!
            if (aheadDot > -0.25) {
                avoidingTank = true;
                const cross = fwdX * dirY - fwdY * dirX;

                // Правило правой руки при встрече лоб-в-лоб
                let turnSide = Math.abs(cross) < 0.25 ? 1 : (cross > 0 ? -1 : 1);

                let sideX = -fwdY * turnSide;
                let sideY = fwdX * turnSide;
                if (!hasLosFn(b.x, b.y, b.x + sideX * 75, b.y + sideY * 75)) {
                    turnSide = -turnSide;
                    sideX = -fwdY * turnSide;
                    sideY = fwdX * turnSide;
                }

                const urgency = clamp(1 - (dist / avoidRadius), 0.25, 1.0);

                // Выворачиваем руль строго в сторону и отталкиваем вектор от корпуса (БЕЗ заднего хода, чтобы нос уходил от цели)
                const keepForward = clamp(1 - urgency * 1.4, 0, 1);
                mvx = mvx * keepForward + sideX * urgency * 2.2 - dirX * urgency * 0.85;
                mvy = mvy * keepForward + sideY * urgency * 2.2 - dirY * urgency * 0.85;

                b._botMoveAng = Math.atan2(mvy, mvx);
            }
        }
    }


    // Если нас толкают сбоку или сзади (когда танк не в переднем секторе) — уходим вбок от толкающего
    if (!avoidingTank && b._evadePusherTimer > 0) {
        b._evadePusherTimer = Math.max(0, b._evadePusherTimer - dt);

        if (typeof b._pusherX === 'number' && typeof b._pusherY === 'number') {
            const awayX = b.x - b._pusherX;
            const awayY = b.y - b._pusherY;
            const awayDist = Math.hypot(awayX, awayY) || 1;
            const nx = awayX / awayDist;
            const ny = awayY / awayDist;

            const leftX = -ny, leftY = nx;
            const rightX = ny, rightY = -nx;
            const s = b.strafe || 1;

            mvx = leftX * s * 0.85 + nx * 0.45;
            mvy = leftY * s * 0.85 + ny * 0.45;
        }
    } else if (b._evadePusherTimer > 0) {
        b._evadePusherTimer = Math.max(0, b._evadePusherTimer - dt);
    }

    const moveMag = Math.hypot(mvx, mvy);
    let desiredMoveAng = (typeof b._botMoveAng === 'number') ? b._botMoveAng : (b.angle || 0);
    let reverseDrive = false;

    if (b._unjamTimer > 0) {
        b._unjamTimer = Math.max(0, b._unjamTimer - dt);
        desiredMoveAng = b._unjamAng;
    } else if (moveMag > 0.08) {
        desiredMoveAng = Math.atan2(mvy, mvx);
        const forwardDot = Math.cos(b.angle) * (mvx / moveMag) + Math.sin(b.angle) * (mvy / moveMag);
        if (forwardDot < -0.35 && !avoidingTank && !b._evadePusherTimer && (!closeGun || b._retreating)) {
            reverseDrive = true;
        }
    }

    if (typeof b._botMoveAng !== 'number') b._botMoveAng = b.angle || 0;
    if (b._unjamTimer > 0 || moveMag > 0.08) {
        const smoothDiff = normAngle(desiredMoveAng - b._botMoveAng);
        b._botMoveAng = normAngle(b._botMoveAng + smoothDiff * (1 - Math.exp(-8.5 * dt)));
    }

    let desiredTurret = b.turretAngle;
    if (typeof b._poiX === 'number' && typeof b._poiY === 'number') {
        const pdx = b._poiX - b.x;
        const pdy = b._poiY - b.y;
        if (Math.hypot(pdx, pdy) > 8) {
            desiredTurret = Math.atan2(pdy, pdx);
        }
    }

    const baseGunTurnRate = (b.gun && typeof b.gun.turnRate === 'number') ? b.gun.turnRate : 2.0;
    const turretSlowMult = (b.slowTimer > 0) ? 0.35 : 1.0;
    const maxBotTurretSpeed = baseGunTurnRate * turretSlowMult;
    const botTurretAccel = maxBotTurretSpeed * 3.2;

    if (typeof stepTurretRotation === 'function') {
        stepTurretRotation(b, desiredTurret, maxBotTurretSpeed, dt, botTurretAccel, 0.015);
    } else {
        if (typeof b.turretTurnVel !== 'number') b.turretTurnVel = 0;
        const turretDelta = normAngle(desiredTurret - b.turretAngle);
        if (Math.abs(turretDelta) > 0.015) {
            const stopSpeed = Math.sqrt(Math.max(0, 2 * botTurretAccel * 0.65 * Math.abs(turretDelta)));
            const targetVel = Math.sign(turretDelta) * Math.min(maxBotTurretSpeed, stopSpeed);
            const maxVelDelta = botTurretAccel * dt;
            b.turretTurnVel += clamp(targetVel - b.turretTurnVel, -maxVelDelta, maxVelDelta);
            b.turretAngle = normAngle(b.turretAngle + b.turretTurnVel * dt);
        } else {
            b.turretTurnVel *= Math.exp(-10 * dt);
        }
    }

    if (shouldFire) {
        fire(b);
    } else if (isIsida) {
        b._isidaFiring = false;
        b._isidaIdleOrb = null;
    }

    if (typeof b.hullTurnVel !== 'number') b.hullTurnVel = 0;
    if (typeof b._botDriveSpeed !== 'number') b._botDriveSpeed = 0;

    const hullTurnMult = (inWaterNow ? 0.7 : 1) * (b.slowTimer > 0 ? 0.5 : 1);
    const effectiveTurnRate = turnRate * hullTurnMult;
    const hasMove = b._unjamTimer > 0 || moveMag > 0.08;

    // Сообщаем физике столкновений, что бот сейчас активно едет сам
    b._lastMoveInput = hasMove ? (reverseDrive ? -1 : 1) : 0;

    if ((b._pushedCoastTimer || 0) > 0 && !(b._evadePusherTimer > 0)) {
        // Не сопротивляемся развороту от толчка, если бот не выполняет манёвр объезда
        b.hullTurnVel *= Math.exp(-3.0 * dt);
    } else if (hasMove) {
        const hullTargetAng = reverseDrive ? normAngle(desiredMoveAng + Math.PI) : desiredMoveAng;
        const hullDelta = normAngle(hullTargetAng - b.angle);
        const desiredTurnVel = clamp(hullDelta * 4.5, -effectiveTurnRate, effectiveTurnRate);
        const turnAccel = Math.max(3.5, effectiveTurnRate * 5.0);
        b.hullTurnVel += clamp(desiredTurnVel - b.hullTurnVel, -turnAccel * dt, turnAccel * dt);
    } else {
        const turnDecel = Math.max(5.0, effectiveTurnRate * 7.5);
        b.hullTurnVel += clamp(-b.hullTurnVel, -turnDecel * dt, turnDecel * dt);
    }
    b.angle = normAngle(b.angle + b.hullTurnVel * dt);

    

    if (typeof b._knockbackTimer === 'number' && b._knockbackTimer > 0) {
        b._knockbackTimer = Math.max(0, b._knockbackTimer - dt);
        b.vx *= Math.pow(0.25, dt);
        b.vy *= Math.pow(0.25, dt);
        b._botDriveSpeed = b.vx * Math.cos(b.angle) + b.vy * Math.sin(b.angle);
    } else {
        if (typeof b._pushedCoastTimer === 'number' && b._pushedCoastTimer > 0) {
            b._pushedCoastTimer = Math.max(0, b._pushedCoastTimer - dt);
        }

        const alignFactor = reverseDrive
            ? Math.max(0.18, -Math.cos(normAngle(b._botMoveAng - b.angle)))
            : Math.max(0.18, Math.cos(normAngle(b._botMoveAng - b.angle)));
        const dirSign = reverseDrive ? -1 : 1;
        const revScale = reverseDrive ? 0.72 : 1.0;
        const targetDriveSpeed = hasMove
            ? dirSign * maxSpeed * (b._unjamTimer > 0 ? 1 : Math.min(1, moveMag)) * revScale * alignFactor
            : 0;

        // Если бота толкнули быстрее его текущей скорости в ту же сторону — даём катиться по инерции, не тормозя двигателем
        const pushedFaster = (b._pushedCoastTimer || 0) > 0 && (
            (targetDriveSpeed >= 0 && b._botDriveSpeed > targetDriveSpeed) ||
            (targetDriveSpeed <= 0 && b._botDriveSpeed < targetDriveSpeed)
        );

        if (pushedFaster) {
            b._botDriveSpeed *= Math.exp(-1.5 * dt);
        } else {
            const driveAccel = hasMove ? (maxSpeed * 3.1) : (maxSpeed * 3.6);
            b._botDriveSpeed += clamp(targetDriveSpeed - b._botDriveSpeed, -driveAccel * dt, driveAccel * dt);
        }

        const targetVx = Math.cos(b.angle) * b._botDriveSpeed;
        const targetVy = Math.sin(b.angle) * b._botDriveSpeed;
        const blend = (b._pushedCoastTimer || 0) > 0 ? (1 - Math.exp(-3.0 * dt)) : (1 - Math.exp(-8.0 * dt));
        b.vx += (targetVx - b.vx) * blend;
        b.vy += (targetVy - b.vy) * blend;
    }

    b.x += b.vx * dt;
    b.y += b.vy * dt;

    clampToMap(b);
}