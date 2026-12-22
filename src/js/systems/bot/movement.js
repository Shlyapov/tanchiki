// Движение бота: руление, привод, башня, стрельба.
import { clamp, angleDiff } from '../../utils.js';
import { inWater, clampToMap, hasLOS } from '../../physics.js';
import { hasMapLineOfSight, fire } from '../../combat.js';
import { normAngle, stepTurretRotation } from '../../geometry.js';
import { getUnjamHeading, findAStarPath, isPointBlockedForBot } from './navGrid.js';
import { getAllyPool, ensureBotBaseAnchor, pickRoamGoal, findIsidaHealTarget, findPriorityEnemyTarget, choosePointOfInterest } from './targeting.js';
import { getBotProfile } from './profile.js';
import { getBotDanger } from '../combat/threat.js';
import { G } from '../../state.js';

function hasBotLOS(x1, y1, x2, y2) {
    return typeof hasMapLineOfSight === 'function'
        ? hasMapLineOfSight(x1, y1, x2, y2)
        : hasLOS(x1, y1, x2, y2);
}

export function updateBot(b, dt) {
    if (!b.alive || b.dead) return;
    if (b.slowTimer > 0) b.slowTimer = Math.max(0, b.slowTimer - dt);
    if (b._lockTimer > 0) b._lockTimer = Math.max(0, b._lockTimer - dt);
    if (b._poiHoldTimer > 0) b._poiHoldTimer = Math.max(0, b._poiHoldTimer - dt);
    
    const freeze = clamp(b.freezeProgress || 0, 0, 1);
    const freezeSpeedMult = 1 - freeze * 0.7;   // скорость хода
    const freezeTurnMult = 1 - freeze * 0.6;    // поворот корпуса

    if (typeof b.vx !== 'number') b.vx = 0;
    if (typeof b.vy !== 'number') b.vy = 0;
    if (typeof b._repathTimer !== 'number') b._repathTimer = 0;
    if (typeof b._unjamTimer !== 'number') b._unjamTimer = 0;
    if (typeof b._retreatTimer !== 'number') b._retreatTimer = 0;
    if (typeof b._retreatCooldown !== 'number') b._retreatCooldown = 0;
    if (b._retreatCooldown > 0) b._retreatCooldown = Math.max(0, b._retreatCooldown - dt);

    if (b.strafeTimer > 0) {
        b.strafeTimer -= dt;
    } else {
        b.strafe = Math.random() < 0.5 ? 1 : -1;
        b.strafeTimer = 2.8 + Math.random() * 2.0;
    }
    // Направление обхода цели фиксируем на жизнь танка, чтобы бот не менял
    // его каждые пару секунд и не ездил туда-сюда.
    if (typeof b._orbitSign !== 'number') {
        b._orbitSign = Math.random() < 0.5 ? 1 : -1;
    }

    const isIsida = !!(b.gun && b.gun.isIsida);
    const profile = getBotProfile(b);
    const role = profile.role;
    const closeGun = role === 'short';
    const baseAnchor = ensureBotBaseAnchor(b);

    if (typeof b._lastCheckX !== 'number') {
        b._lastCheckX = b.x;
        b._lastCheckY = b.y;
        b._stuckTimer = 0;
    }

    // «Застрял» считаем только когда бот действительно пытался ехать.
    // Иначе бот, который держит дистанцию и стреляет с места, каждые 0.75 с
    // сбрасывал бы цель/путь и начинал дёргаться на месте.
    const moved = Math.hypot(b.x - b._lastCheckX, b.y - b._lastCheckY);
    const tryingToMove = b._wantedMove === true;
    if (moved >= 16) {
        b._lastCheckX = b.x;
        b._lastCheckY = b.y;
        b._stuckTimer = 0;
    } else if (tryingToMove) {
        b._stuckTimer += dt;
    } else {
        b._lastCheckX = b.x;
        b._lastCheckY = b.y;
        b._stuckTimer = 0;
    }

    const hpRatio = b.hp / (b.maxHp || 100);
    const healedEnough = hpRatio >= Math.min(0.95, profile.retreatThreshold + 0.15);
    if (isIsida) {
        // Изида не убегает с линии лечения из-за низкого HP:
        // решение о бое/лечении принимается по оценке угрозы.
        b._retreating = false;
        b._retreatTimer = 0;
    } else if (profile.retreatThreshold <= 0) {
        // Тяжёлый корпус с ближним орудием (джаггернаут) не отступает.
        b._retreating = false;
        b._retreatTimer = 0;
    } else if (b._retreating) {
        b._retreatTimer += dt;
        if (healedEnough) {
            b._retreating = false;
            b._retreatTimer = 0;
            b._retreatCooldown = 0;
        }
    } else if (hpRatio <= profile.retreatThreshold && b._retreatCooldown <= 0) {
        b._retreating = true;
        b._retreatTimer = 0;
    }

    if (b._pushingTankTimer > 0) {
        b._pushingTankTimer = Math.max(0, b._pushingTankTimer - dt);
        b._stuckTimer = 0;
        b._lastCheckX = b.x;
        b._lastCheckY = b.y;
    }

    const stuckLimit = profile.hullClass === 'heavy' ? 0.95 : 0.8;
    if (b._stuckTimer > stuckLimit) {
        b._stuckSpotX = b.x;
        b._stuckSpotY = b.y;
        b._unjamTimer = profile.hullClass === 'heavy' ? 0.7 : 0.85;
        b._unjamAng = getUnjamHeading(b);
        b._path = null;
        b._repathTimer = 0;
        b._stuckTimer = 0;
        b._lastCheckX = b.x;
        b._lastCheckY = b.y;
        if (!b._lockedEnemy && !b._activeTarget) {
            b._roamGoal = pickRoamGoal(b, role);
        }
    }

    let healTarget = null;
    let enemyTarget = null;

    const danger = getBotDanger(b, b._lockedEnemy);
    const underDanger = danger.underDanger;
    b._underDanger = underDanger;

    if (isIsida) {
        if (underDanger) {
            enemyTarget = findPriorityEnemyTarget(b, role);
            if (!enemyTarget) {
                healTarget = findIsidaHealTarget(b);
            }
        } else {
            // Вне опасности Изида всегда в приоритете лечит союзников.
            healTarget = findIsidaHealTarget(b);
            if (!healTarget) {
                enemyTarget = findPriorityEnemyTarget(b, role);
            }
        }
    } else {
        enemyTarget = findPriorityEnemyTarget(b, role);
    }

    let enemyHasLine = false;
    if (enemyTarget) {
        enemyHasLine = hasBotLOS(b.x, b.y, enemyTarget.x, enemyTarget.y);
    }

    if (enemyTarget && enemyHasLine) {
        b._lastKnownEnemyPos = { x: enemyTarget.x, y: enemyTarget.y, timer: 3.0 };
    } else if (b._lastKnownEnemyPos) {
        b._lastKnownEnemyPos.timer -= dt;
        if (b._lastKnownEnemyPos.timer <= 0) {
            b._lastKnownEnemyPos = null;
        }
    }

    const healHasLine = healTarget
        ? hasBotLOS(b.x, b.y, healTarget.x, healTarget.y)
        : false;

    choosePointOfInterest(b, enemyTarget || healTarget, role, baseAnchor);

    let retreatAnchor = baseAnchor;
    if (b._retreating && !isIsida) {
        const allies = getAllyPool(b);
        const friendlyIsida = allies.find(a => a.gun && a.gun.isIsida);
        if (friendlyIsida) {
            retreatAnchor = friendlyIsida;
        }
        const anchorDist = Math.hypot(retreatAnchor.x - b.x, retreatAnchor.y - b.y);
        // Не даём раненому боту навсегда застрять на базе, если его никто
        // не лечит: дошёл до базы без медика или слишком долго отступал —
        // возвращается в бой после короткой паузы.
        if ((!friendlyIsida && anchorDist < 140) || b._retreatTimer > 5.0) {
            b._retreating = false;
            b._retreatTimer = 0;
            b._retreatCooldown = 5.0;
        }
    }

    let goalObj = null;
    if (b._retreating) {
        goalObj = retreatAnchor;
    } else if (isIsida && healTarget && !enemyTarget) {
        goalObj = healTarget;
    } else if (enemyTarget) {
        goalObj = enemyTarget;
    } else if (b._lastKnownEnemyPos) {
        goalObj = b._lastKnownEnemyPos;
    }

    if (!goalObj) {
        if (!b._roamGoal || Math.hypot(b._roamGoal.x - b.x, b._roamGoal.y - b.y) < 130) {
            b._roamGoal = pickRoamGoal(b, role);
        }
        goalObj = b._roamGoal;
    }

    const goalPos = { x: goalObj.x, y: goalObj.y };
    b._repathTimer = Math.max(0, b._repathTimer - dt);
    const targetMoved = b._lastGoalPos
        ? Math.hypot(goalPos.x - b._lastGoalPos.x, goalPos.y - b._lastGoalPos.y) > 240
        : true;
    const targetChanged = b._lastGoalRef !== goalObj;

    if (!b._path || b._path.length === 0 || b._path.unreachable || b._repathTimer <= 0 || targetMoved || targetChanged) {
        let path = findAStarPath(b, goalPos.x, goalPos.y);
        if (path.unreachable) {
            // Цель в отрезанной области/за непроходимым препятствием:
            // сбрасываем её и выбираем достижимую точку в своей компоненте,
            // иначе бот вечно топчется у последней клетки маршрута.
            const unreachableGoal = goalObj;
            if (unreachableGoal === enemyTarget) {
                enemyTarget = null;
                if (b._lockedEnemy === unreachableGoal) {
                    b._lockedEnemy = null;
                    b._lockTimer = 0;
                }
                b._cachedEnemyTarget = null;
                b._enemyScanAt = 0;
            }
            if (unreachableGoal === b._lastKnownEnemyPos) {
                b._lastKnownEnemyPos = null;
            }
            if (unreachableGoal === healTarget) {
                healTarget = null;
                b._cachedHealTarget = null;
                b._healScanAt = 0;
            }
            if (b._retreating) {
                b._retreating = false;
                b._retreatTimer = 0;
                b._retreatCooldown = 5.0;
                retreatAnchor = baseAnchor;
            }

            const fallbackGoal = pickRoamGoal(b, role);
            b._roamGoal = fallbackGoal;
            const fallbackPath = findAStarPath(b, fallbackGoal.x, fallbackGoal.y);
            if (fallbackPath.unreachable) {
                path = [{ x: b.x, y: b.y }];
                path.reached = true;
            } else {
                path = fallbackPath;
            }
            goalObj = fallbackGoal;
        }
        b._path = path;
        b._lastGoalPos = { x: goalObj.x, y: goalObj.y };
        b._lastGoalRef = goalObj;
        b._repathTimer = profile.repathInterval;
    }

    const wpRadius = profile.waypointRadius;
    while (b._path && b._path.length > 1) {
        const pt = b._path[0];
        if (Math.hypot(pt.x - b.x, pt.y - b.y) < wpRadius) {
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
        const hasLine = healHasLine;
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
    } else if (enemyTarget) {
        const dx = enemyTarget.x - b.x;
        const dy = enemyTarget.y - b.y;
        const dist = Math.hypot(dx, dy) || 1;
        const angToEnemy = Math.atan2(dy, dx);
        const hasLine = enemyHasLine;
        const gunRange = (b.gun && b.gun.range) ? b.gun.range : 700;
        const effectiveMaxRange = gunRange + (enemyTarget.r || 24);
        const fireCone = profile.fireCone;

        if (b._retreating) {
            const wp = (b._path && b._path[0]) || retreatAnchor;
            const wdx = wp.x - b.x;
            const wdy = wp.y - b.y;
            const wdist = Math.hypot(wdx, wdy);

            if (wdist > 55) {
                mvx = wdx / wdist;
                mvy = wdy / wdist;
            } else if (hasLine && dist < effectiveMaxRange * 0.9) {
                const away = profile.hullClass === 'heavy' ? 0.55 : 0.85;
                mvx = (-dx / dist) * away;
                mvy = (-dy / dist) * away;
            }

            if (hasLine && dist <= effectiveMaxRange && angleDiff(b.turretAngle, angToEnemy) <= fireCone) {
                shouldFire = true;
            }
        } else if (!hasLine) {
            // Цель за укрытием — идём по A*-маршруту.
            const wp = (b._path && b._path[0]) || enemyTarget;
            const wdx = wp.x - b.x;
            const wdy = wp.y - b.y;
            const wdist = Math.hypot(wdx, wdy) || 1;
            if (wdist > 14) {
                mvx = wdx / wdist;
                mvy = wdy / wdist;
            } else {
                const ang = getUnjamHeading(b);
                mvx = Math.cos(ang) * 0.6;
                mvy = Math.sin(ang) * 0.6;
            }
        } else {
            const dirX = dx / dist;
            const dirY = dy / dist;
            const engageRange = profile.engageRange;
            const tol = profile.rangeTol;

            let radial = 0;
            if (dist > engageRange + tol) {
                radial = 1;
            } else if (dist < engageRange - tol) {
                radial = -profile.backoff;
            }

            let tangential = profile.orbit;
            if (tangential > 0) {
                if (radial > 0) tangential *= 0.5;
                else if (radial < 0) tangential *= 0.4;
                const s = b._orbitSign || 1;
                mvx = dirX * radial + (-dirY) * s * tangential;
                mvy = dirY * radial + dirX * s * tangential;
            } else {
                mvx = dirX * radial;
                mvy = dirY * radial;
            }

            if (Math.hypot(mvx, mvy) < 0.08) {
                mvx = 0;
                mvy = 0;
            }

            if (dist <= effectiveMaxRange && angleDiff(b.turretAngle, angToEnemy) <= fireCone) {
                shouldFire = true;
            }
        }
    } else {
        const wp = (b._path && b._path[0]) || b._roamGoal || baseAnchor;
        const wdx = wp.x - b.x;
        const wdy = wp.y - b.y;
        const wdist = Math.hypot(wdx, wdy) || 1;
        const stopDist = Math.max(14, wpRadius * 0.55);
        if (wdist > stopDist) {
            mvx = wdx / wdist;
            mvy = wdy / wdist;
        }
        shouldFire = false;
    }

    const baseMaxSpeed = (b.hull && b.hull.speed) ? b.hull.speed : 130;
    const turnRate = (b.hull && b.hull.turnRate) ? b.hull.turnRate : 1.8;
    const inWaterNow = inWater(b);
    const speedMult = freezeSpeedMult * (inWaterNow ? 0.5 : 1);
    const maxSpeed = baseMaxSpeed * speedMult;

    // Короткий объезд стены/препятствия по курсу (особенно важно при
    // маневрировании вокруг цели, когда бот едет не строго по A*-точкам).
    let moveMag = Math.hypot(mvx, mvy);
    if (moveMag > 0.06) {
        const probeDist = (b.r || 24) + 34;
        const ang0 = Math.atan2(mvy, mvx);
        if (isPointBlockedForBot(
            b.x + Math.cos(ang0) * probeDist,
            b.y + Math.sin(ang0) * probeDist,
            b.r || 24, 2
        )) {
            const side = b._orbitSign || 1;
            const offsets = [0.55, -0.55, 1.0, -1.0, 1.5, -1.5];
            for (const off of offsets) {
                const ang = ang0 + off * side;
                if (!isPointBlockedForBot(
                    b.x + Math.cos(ang) * probeDist,
                    b.y + Math.sin(ang) * probeDist,
                    b.r || 24, 2
                )) {
                    mvx = Math.cos(ang) * moveMag;
                    mvy = Math.sin(ang) * moveMag;
                    break;
                }
            }
        }
    }

    // Объезд танков: только те, кто реально мешает движению впереди.
    // Раньше боты отталкивались от всех союзников в радиусе ~190 px, из-за
    // чего на спавне они кружили друг вокруг друга и не могли уехать.
    let avoidingTank = false;
    moveMag = Math.hypot(mvx, mvy);
    if (moveMag > 0.06) {
        const dirX = mvx / moveMag;
        const dirY = mvy / moveMag;
        let avoidX = 0;
        let avoidY = 0;

        const allTanks = [G.player, ...(G.allies || []), ...(G.bots || [])];
        for (const other of allTanks) {
            if (!other || other === b || !other.alive || other.dead || (other.spawnTimer || 0) > 0) continue;

            const ox = other.x - b.x;
            const oy = other.y - b.y;
            const dist = Math.hypot(ox, oy);
            const sumR = (b.r || 24) + (other.r || 24);
            const isMeleeTarget = (other === enemyTarget && closeGun);
            const minGap = isMeleeTarget ? 8 : 26;
            const look = sumR + minGap + 44;
            if (dist > look) continue;

            const along = ox * dirX + oy * dirY;
            if (along < -6) continue;

            const cross = dirX * oy - dirY * ox; // >0 — танк слева по курсу
            const sideClear = Math.abs(cross);
            const clearance = sumR + minGap;
            if (along > sumR * 0.45 && sideClear > clearance + 8) continue;
            if (dist >= clearance && sideClear > clearance) continue;

            let sideSign = cross >= 0 ? 1 : -1; // уходим вправо от танка слева
            let sideX = dirY * sideSign;
            let sideY = -dirX * sideSign;
            if (isPointBlockedForBot(b.x + sideX * (sumR + 30), b.y + sideY * (sumR + 30), b.r || 24, 4)) {
                sideSign = -sideSign;
                sideX = dirY * sideSign;
                sideY = -dirX * sideSign;
                if (isPointBlockedForBot(b.x + sideX * (sumR + 30), b.y + sideY * (sumR + 30), b.r || 24, 4)) {
                    continue;
                }
            }

            const urgency = clamp(1 - Math.max(0, along) / look, 0.2, 1);
            const closeness = clamp(1 - dist / look, 0.25, 1);
            const weight = Math.max(urgency, closeness) * 0.9;
            const backWeight = dist < clearance ? 0.35 : 0.08;
            avoidX += sideX * weight - dirX * backWeight;
            avoidY += sideY * weight - dirY * backWeight;
            avoidingTank = true;
        }

        if (avoidingTank) {
            const al = Math.hypot(avoidX, avoidY);
            if (al > 1) {
                avoidX /= al;
                avoidY /= al;
            }
            mvx = dirX * 0.85 + avoidX * 0.9;
            mvy = dirY * 0.85 + avoidY * 0.9;
            moveMag = Math.hypot(mvx, mvy);
        }
    }

    // Если нас толкают сбоку или сзади — уходим вбок от толкающего.
    if (!avoidingTank && b._evadePusherTimer > 0) {
        b._evadePusherTimer = Math.max(0, b._evadePusherTimer - dt);

        if (typeof b._pusherX === 'number' && typeof b._pusherY === 'number') {
            const awayX = b.x - b._pusherX;
            const awayY = b.y - b._pusherY;
            const awayDist = Math.hypot(awayX, awayY) || 1;
            const nx = awayX / awayDist;
            const ny = awayY / awayDist;

            const leftX = -ny, leftY = nx;
            const s = b.strafe || 1;

            mvx = leftX * s * 0.85 + nx * 0.45;
            mvy = leftY * s * 0.85 + ny * 0.45;
            moveMag = Math.hypot(mvx, mvy);
        }
    } else if (b._evadePusherTimer > 0) {
        b._evadePusherTimer = Math.max(0, b._evadePusherTimer - dt);
    }

    moveMag = Math.hypot(mvx, mvy);
    let desiredMoveAng = (typeof b._botMoveAng === 'number') ? b._botMoveAng : (b.angle || 0);
    let reverseDrive = false;

    if (b._unjamTimer > 0) {
        b._unjamTimer = Math.max(0, b._unjamTimer - dt);
        desiredMoveAng = b._unjamAng;
    } else if (moveMag > 0.08) {
        desiredMoveAng = Math.atan2(mvy, mvx);
        const forwardDot = Math.cos(b.angle) * (mvx / moveMag) + Math.sin(b.angle) * (mvy / moveMag);
        const allowReverse = !closeGun || b._retreating || (isIsida && healTarget);
        if (forwardDot < -0.35 && !avoidingTank && !b._evadePusherTimer && allowReverse) {
            reverseDrive = true;
        }
    }

    if (typeof b._botMoveAng !== 'number') b._botMoveAng = b.angle || 0;
    if (b._unjamTimer > 0 || moveMag > 0.08) {
        const smoothDiff = normAngle(desiredMoveAng - b._botMoveAng);
        const smoothRate = profile.hullClass === 'heavy' ? 6.5 : 8.5;
        b._botMoveAng = normAngle(b._botMoveAng + smoothDiff * (1 - Math.exp(-smoothRate * dt)));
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
    const maxBotTurretSpeed = baseGunTurnRate;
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

    // --- Motion factor для бота: скорость + текущее ускорение ---
    const curSpeed = Math.hypot(b.vx || 0, b.vy || 0);
    const prevSpeed = (typeof b._prevBotSpeed === 'number') ? b._prevBotSpeed : curSpeed;
    const accelMag = dt > 1e-6 ? Math.abs(curSpeed - prevSpeed) / dt : 0;
    b._prevBotSpeed = curSpeed;

    const speedRatio = clamp(curSpeed / Math.max(1, maxSpeed), 0, 1);
    const accelRatio = clamp(accelMag / Math.max(1, maxSpeed * 1.6), 0, 1);
    const motionFactor = clamp(Math.max(speedRatio, accelRatio), 0, 1);

    const hullTurnMult = (inWaterNow ? 0.7 : 1) * freezeTurnMult;
    const effectiveTurnRate = turnRate * hullTurnMult * (1 + motionFactor * 0.12);
    const hasMove = b._unjamTimer > 0 || moveMag > 0.08;
    b._wantedMove = hasMove;

    // Сообщаем физике столкновений, что бот сейчас активно едет сам
    b._lastMoveInput = hasMove ? (reverseDrive ? -1 : 1) : 0;

    if ((b._pushedCoastTimer || 0) > 0 && !(b._evadePusherTimer > 0)) {
        // Не сопротивляемся развороту от толчка, если бот не выполняет манёвр объезда
        b.hullTurnVel *= Math.exp(-3.0 * dt);
    } else if (hasMove) {
        const hullTargetAng = reverseDrive ? normAngle(desiredMoveAng + Math.PI) : desiredMoveAng;
        const hullDelta = normAngle(hullTargetAng - b.angle);
        const desiredTurnVel = clamp(hullDelta * 4.5, -effectiveTurnRate, effectiveTurnRate);
        const turnAccel = Math.max(3.5, effectiveTurnRate * 5.0) * (1 + motionFactor * 0.25);
        b.hullTurnVel += clamp(desiredTurnVel - b.hullTurnVel, -turnAccel * (dt/1.5), turnAccel * (dt/1.5));
    } else {
        // На скорости меньше «сцепление» — корпус дольше докручивается по инерции
        const damping = 12.5 - motionFactor * 4.0;
        b.hullTurnVel *= Math.exp(-damping * (dt/2));
        if (Math.abs(b.hullTurnVel) < 0.01) b.hullTurnVel = 0;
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
        const blendBase = (b._pushedCoastTimer || 0) > 0 ? (1 - Math.exp(-3.0 * dt)) : (1 - Math.exp(-8.0 * dt));
        // На скорости бот хуже «держит» целевой вектор — больше инерции/скольжения
        const blend = blendBase * (1 - motionFactor * 0.25);
        b.vx += (targetVx - b.vx) * blend;
        b.vy += (targetVy - b.vy) * blend;
    }

    b.x += b.vx * dt;
    b.y += b.vy * dt;

    clampToMap(b);
}
