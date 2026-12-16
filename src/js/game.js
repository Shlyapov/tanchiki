import { GAME_CONFIG, HULLS, GUNS } from './config.js';
import { clamp, angleLerp } from './utils.js';
import { parseMap } from './xml-parser.js';
import { hasLOS, clampToMap, applyTankDriveAndGrip, resolveTankHullProps, collideObbVsObb, getHullCornersWorld, getHullMomentOfInertia } from './physics.js';
import { fire, updateTankWeapons, updateBullets, updateBeams, updateParticles, updateTankStatuses } from './combat.js';
import { updateBot } from './bots.js';
import { makeTank } from './tank.js';
import { soundManager, initGameSounds } from './audio/soundManager.js';
import { G, K, mouse, isDmMode } from './state.js';
import { stepTurretRotation, normAngle } from './geometry.js';
import { W, H } from './core/viewport.js';
import { screenToWorld, MIN_ZOOM, MAX_ZOOM } from './core/camera.js';
import { updateHUD } from './ui/hud.js';
import { getAllTanksList, resolveSpawnPoint, respawnTank } from './core/spawn.js';
import { render, resetMapBackground } from './render/renderer.js';
import { getAimWorldPos, getMouseAimWorldPos } from './render/aim.js';
import { stopRotatingCamera } from './core/input.js';

// Отступ от края экрана, который всегда остаётся между корпусом и рамкой.
const CAMERA_SCREEN_MARGIN = 24;
// Скорость зума клавишами Q/E (единиц зума в секунду).
const ZOOM_KEY_RATE = 0.9;
let prevCA = GAME_CONFIG.cameraAhead;

// Смещение центра камеры от танка в мировых единицах.
// В обычной камере взгляд ведётся в сторону курсора пропорционально его
// удалению от центра экрана; в режиме камеры по башне — по стволу (вверх
// экрана), как раньше. Смещение ограничено так, чтобы корпус танка вместе
// с отступом всегда оставался в кадре при любом зуме и соотношении сторон.
function cameraLookAhead(p, zoom, camAngle, rotating, dt) {
    let sx = 0;
    let sy = 0;
    let wantPx = 0;

    if (rotating && !G.mouseAim || rotating && G.mouseAim) {
        // Экранное направление ствола (R(camAngle) * dir) — как в рендерере.
        const dx = Math.cos(p.turretAngle);
        const dy = Math.sin(p.turretAngle);
        const ca = Math.cos(camAngle);
        const sa = Math.sin(camAngle);
        sx = dx * ca - dy * sa;
        sy = dx * sa + dy * ca;

        const halfW = W * 0.5;
        const halfH = H * 0.5;
        // Расстояние от центра экрана до края вдоль взгляда.
        const edgePx = Math.min(
            Math.abs(sx) > 1e-6 ? halfW / Math.abs(sx) : Infinity,
            Math.abs(sy) > 1e-6 ? halfH / Math.abs(sy) : Infinity
        );
        GAME_CONFIG.cameraAhead = prevCA;
        wantPx = (GAME_CONFIG.cameraAhead || 0) * edgePx;
    } else if (G.mouseAim && !rotating) {
        // Ведём камеру за курсором: направление — от центра экрана к курсору,
        // величина — доля расстояния до курсора (курсор ближе к центру — камера
        // почти по центру танка, дальше — сильнее смещается в его сторону).
        const ux = mouse.x - W * 0.5;
        const uy = mouse.y - H * 0.5;
        const dist = Math.hypot(ux, uy);
        GAME_CONFIG.cameraAhead = prevCA;
        if (dist < 1e-3) return { x: 0, y: 0 };
        sx = ux / dist;
        sy = uy / dist;
        wantPx = (GAME_CONFIG.cameraAhead || 0) * dist;
    } else {
        GAME_CONFIG.cameraAhead = 0;
    }

    const halfW = W * 0.5;
    const halfH = H * 0.5;
    // Радиус описанной окружности корпуса на экране + отступ.
    const hull = p.hull;
    const hullR = hull ? Math.hypot(hull.w, hull.h) * 0.5 : (p.r || 24);
    const keepPx = hullR * zoom + CAMERA_SCREEN_MARGIN;

    // Максимальный вынос, при котором корпус целиком остаётся в кадре.
    const maxPx = Math.min(
        Math.abs(sx) > 1e-6 ? (halfW - keepPx) / Math.abs(sx) : Infinity,
        Math.abs(sy) > 1e-6 ? (halfH - keepPx) / Math.abs(sy) : Infinity
    );
    const aheadPx = Math.max(0, Math.min(wantPx, Math.max(0, maxPx)));
    const aheadWorld = aheadPx / zoom;

    // Экранное направление -> мировое (R(-camAngle) * dir).
    const ca = Math.cos(camAngle);
    const sa = Math.sin(camAngle);
    return {
        x: (sx * ca + sy * sa) * aheadWorld,
        y: (-sx * sa + sy * ca) * aheadWorld
    };
}

// Реэкспорт для обратной совместимости, пока модули не переведены на новые модули.
export { G, K, mouse, isDmMode, stepTurretRotation, screenToWorld, respawnTank, updateHUD, render, getAimWorldPos };

function updatePlayer(dt) {
    const p = G.player;
    
    if (!p || !p.alive || p.dead) return;

    if (p.slowTimer > 0) p.slowTimer -= dt;

    let moveInput = 0;
    if (K['KeyW'] || K['ArrowUp']) moveInput += 1;
    if (K['KeyS'] || K['ArrowDown']) moveInput -= 1;

    let turnInput = 0;
    if (K['KeyA'] || K['ArrowLeft']) turnInput -= 1;
    if (K['KeyD'] || K['ArrowRight']) turnInput += 1;

    const prevAngle = p.angle;
    applyTankDriveAndGrip(p, moveInput, turnInput, dt);
    const angleChange = p.angle - prevAngle;
    // В режиме вращающейся камеры поворот корпуса не тащит за собой башню,
    // иначе прицел «уезжает» вместе с танком (камера же следует за башней).
    if (!G.mouseAim || (angleChange !== 0 && !G.cam.rotate)) {
        p.turretAngle += angleChange;
    }

    //if (p.slowTimer > 0 && angleChange > 0) p.slowTimer = 0;

    p.x += p.vx * dt;
    p.y += p.vy * dt;

    const turretSlowMult = (p.slowTimer > 0) ? 0.35 : 1.0; 
    const turretTurnRate = ((p.gun && typeof p.gun.turnRate === 'number') ? p.gun.turnRate : 3.5) * turretSlowMult;
    const turretAccel = turretTurnRate * 3.6;

    if (G.mouseAim && G.cam.rotate) {
        // Камера вращается вместе с башней, поэтому прицел относительный:
        // цель угла накапливается из движения мыши (core/input.js), а башня
        // доворачивается с обычной скоростью наведения.
        if (typeof p._aimTargetAngle !== 'number') p._aimTargetAngle = p.turretAngle;
        stepTurretRotation(p, p._aimTargetAngle, turretTurnRate, dt, turretAccel, 0.0005);
    } else if (G.mouseAim) {
        const worldMouse = screenToWorld(mouse.x, mouse.y);
        // Цель наведения — точка под курсором без выноса камеры, иначе камера,
        // идущая к курсору, утаскивает цель и прицел смещается вместе с ней.
        const aimMouse = getMouseAimWorldPos();
        // ДОБАВЛЯЕМ РАСЧЕТ ЦЕНТРА БАШНИ
        const offX = p.hull.turretOffsetX || 0;
        const tx = p.x + Math.cos(p.angle) * offX;
        const ty = p.y + Math.sin(p.angle) * offX;
        
        let desired = Math.atan2(aimMouse.y - ty, aimMouse.x - tx); // <--- Меняем p.y на ty

        const targetPool = isDmMode()
            ? [...(G.bots || []), ...(G.allies || [])]
            : [...(G.bots || [])];
        const enemies = targetPool.filter(e => e && e.alive && !e.dead && e.spawnTimer <= 0);
        let bestEnemy = null;
        let bestCursorDist = 34;
        for (const e of enemies) {
            const dCur = Math.hypot(e.x - worldMouse.x, e.y - worldMouse.y);
            if (dCur < bestCursorDist && hasLOS(tx, ty, e.x, e.y)) { // <--- Меняем p.x на tx
                bestCursorDist = dCur;
                bestEnemy = e;
            }
        }
        if (bestEnemy) {
            const aimAng = Math.atan2(bestEnemy.y - ty, bestEnemy.x - tx); // <--- Меняем p.y на ty
            desired = angleLerp(desired, aimAng, 0.22);
        }

        const effectiveAccel = angleChange !== 0 ? turretAccel * 1.6 : turretAccel;
        // Мёртвая зона почти нулевая: прицел должен реагировать на самые мелкие
        // движения мыши, особенно когда курсор далеко от танка.
        stepTurretRotation(p, desired, turretTurnRate, dt, effectiveAccel, 0.0005);
    } else {
        const leftKey = K['KeyZ'] || K['Comma'];
        const rightKey = K['KeyX'] || K['Period'];
        if (leftKey && !rightKey) {
            stepTurretRotation(p, p.turretAngle - 1, turretTurnRate, dt, turretAccel, 0);
        } else if (rightKey && !leftKey) {
            stepTurretRotation(p, p.turretAngle + 1, turretTurnRate, dt, turretAccel, 0);
        } else if (K['KeyC']) {
            stepTurretRotation(p, p.angle, turretTurnRate, dt, turretAccel, 0.01);
        } else {
            const maxVelDelta = turretAccel * 1.4 * dt;
            p.turretTurnVel = (typeof p.turretTurnVel === 'number') ? p.turretTurnVel : 0;
            p.turretTurnVel += clamp(-p.turretTurnVel, -maxVelDelta, maxVelDelta);
            p.turretAngle += p.turretTurnVel * dt;
        }
    }

    if (K['Space'] || K['KeyF'] || mouse.down) fire(p);
}

function getObbContactPoint(a, b, hwA, hhA, hwB, hhB) {
    const contacts = [];

    const collectCornersOfAgainst = (src, target, thw, thh) => {
        const corners = getHullCornersWorld(src);
        const ang = -(target.angle || 0);
        const cos = Math.cos(ang);
        const sin = Math.sin(ang);

        for (const c of corners) {
            const dx = c.x - target.x;
            const dy = c.y - target.y;
            const lx = dx * cos - dy * sin;
            const ly = dx * sin + dy * cos;
            const penX = thw - Math.abs(lx);
            const penY = thh - Math.abs(ly);
            if (penX > -0.5 && penY > -0.5) {
                contacts.push({ x: c.x, y: c.y, depth: Math.min(penX, penY) });
            }
        }
    };

    collectCornersOfAgainst(a, b, hwB, hhB);
    collectCornersOfAgainst(b, a, hwA, hhA);

    if (contacts.length === 0) {
        return { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 };
    }

    // Находим максимальную глубину проникновения
    let maxDepth = -Infinity;
    for (const pt of contacts) {
        if (pt.depth > maxDepth) maxDepth = pt.depth;
    }

    // Усредняем ТОЛЬКО те точки, которые находятся на той же глубине (допуск 0.35px)
    let sumX = 0, sumY = 0, count = 0;
    for (const pt of contacts) {
        if (pt.depth >= maxDepth - 0.35) {
            sumX += pt.x;
            sumY += pt.y;
            count++;
        }
    }

    return { x: sumX / count, y: sumY / count };
}

function separateOverlappingTanks(tanks) {
    for (let iter = 0; iter < 2; iter++) {
        for (let i = 0; i < tanks.length; i++) {
            for (let j = i + 1; j < tanks.length; j++) {
                const a = tanks[i], b = tanks[j];
                if (!a || !b || !a.alive || !b.alive || a.dead || b.dead) continue;

                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const d = Math.hypot(dx, dy);
                const minRad = (a.r || 24) + (b.r || 24) + 12;
                if (d > minRad) continue;

                const hwA = (a.hull?.w || 40) * 0.5;
                const hhA = (a.hull?.h || 30) * 0.5;
                const hwB = (b.hull?.w || 40) * 0.5;
                const hhB = (b.hull?.h || 30) * 0.5;

                const hit = collideObbVsObb(
                    a.x, a.y, hwA, hhA, a.angle || 0,
                    b.x, b.y, hwB, hhB, b.angle || 0
                );
                if (!hit) continue;

                const rawWA = (a.hull && typeof a.hull.weight === 'number') ? Math.max(0.2, a.hull.weight) : 1.0;
                const rawWB = (b.hull && typeof b.hull.weight === 'number') ? Math.max(0.2, b.hull.weight) : 1.0;
                const wA = Math.pow(rawWA, 1.25);
                const wB = Math.pow(rawWB, 1.25);

                const invMassA = 1 / wA;
                const invMassB = 1 / wB;
                const totalInvMass = invMassA + invMassB;

                // 1. Позиционное разведение без джиттера
                const slop = 0.25;
                const pen = Math.max(0, hit.overlap - slop);
                if (pen > 0) {
                    const correction = Math.min(pen * 0.45, 6);
                    a.x += hit.nx * correction * (invMassA / totalInvMass);
                    a.y += hit.ny * correction * (invMassA / totalInvMass);
                    b.x -= hit.nx * correction * (invMassB / totalInvMass);
                    b.y -= hit.ny * correction * (invMassB / totalInvMass);
                }

                // 2. Линейный импульс считаем ТОЛЬКО по поступательной скорости центров (без прыжков при развороте на месте)
                const rvx = (a.vx || 0) - (b.vx || 0);
                const rvy = (a.vy || 0) - (b.vy || 0);
                const velAlongNormal = rvx * hit.nx + rvy * hit.ny;

                if (velAlongNormal < 0) {
                    const normalImpulse = (-velAlongNormal) / totalInvMass;
                    const impX = normalImpulse * hit.nx;
                    const impY = normalImpulse * hit.ny;

                    a.vx = (a.vx || 0) + impX * invMassA;
                    a.vy = (a.vy || 0) + impY * invMassA;
                    b.vx = (b.vx || 0) - impX * invMassB;
                    b.vy = (b.vy || 0) - impY * invMassB;

                    // 3. Плавный и стабильный разворот при упоре в угол (без рывков и джиттера)
                    const tangX = -hit.ny;
                    const tangY = hit.nx;
                    const velAlongTang = rvx * tangX + rvy * tangY;
                    const frictionCoef = 0.3;
                    const jt = clamp((-velAlongTang / totalInvMass) * frictionCoef, -Math.abs(normalImpulse) * frictionCoef, Math.abs(normalImpulse) * frictionCoef);

                    a.vx += jt * invMassA * tangX;
                    a.vy += jt * invMassA * tangY;
                    b.vx -= jt * invMassB * tangX;
                    b.vy -= jt * invMassB * tangY;

                    if (Math.abs(normalImpulse) > 2) {
                        a._pushedCoastTimer = Math.max(a._pushedCoastTimer || 0, 0.55);
                        b._pushedCoastTimer = Math.max(b._pushedCoastTimer || 0, 0.55);
                    }
                }

                if (iter === 0) {
                    const aPushAlign = (Math.cos(a.angle || 0) * (a._lastMoveInput || 0)) * (-hit.nx)
                                     + (Math.sin(a.angle || 0) * (a._lastMoveInput || 0)) * (-hit.ny);
                    const bPushAlign = (Math.cos(b.angle || 0) * (b._lastMoveInput || 0)) * (hit.nx)
                                     + (Math.sin(b.angle || 0) * (b._lastMoveInput || 0)) * (hit.ny);

                    const massRatioA = invMassA / totalInvMass;
                    const massRatioB = invMassB / totalInvMass;

                    // Непрерывная передача тяги при плотном толкании
                    if (aPushAlign > 0.2) {
                        const pushAccel = 220 * aPushAlign * massRatioB * (1 / 60);
                        b.vx = (b.vx || 0) - hit.nx * pushAccel;
                        b.vy = (b.vy || 0) - hit.ny * pushAccel;
                        b._pushedCoastTimer = Math.max(b._pushedCoastTimer || 0, 0.35);
                        b._evadePusherTimer = 0.45;
                        b._pusherX = a.x;
                        b._pusherY = a.y;
                        a._pushingTankTimer = 0.25;
                    }
                    if (bPushAlign > 0.2) {
                        const pushAccel = 220 * bPushAlign * massRatioA * (1 / 60);
                        a.vx = (a.vx || 0) + hit.nx * pushAccel;
                        a.vy = (a.vy || 0) + hit.ny * pushAccel;
                        a._pushedCoastTimer = Math.max(a._pushedCoastTimer || 0, 0.35);
                        a._evadePusherTimer = 0.45;
                        a._pusherX = b.x;
                        a._pusherY = b.y;
                        b._pushingTankTimer = 0.25;
                    }

                    // Плавный разворот при упоре в угол
                    const cp = getObbContactPoint(a, b, hwA, hhA, hwB, hhB);
                    const rAx = cp.x - a.x;
                    const rAy = cp.y - a.y;
                    const rBx = cp.x - b.x;
                    const rBy = cp.y - b.y;

                    const rawLeverA = (rAx * hit.ny - rAy * hit.nx) / Math.max(14, hwA);
                    const rawLeverB = -(rBx * hit.ny - rBy * hit.nx) / Math.max(14, hwB);
                    const leverA = (rAx * hit.ny - rAy * hit.nx) / Math.max(14, hwA);
                    const leverB = -(rBx * hit.ny - rBy * hit.nx) / Math.max(14, hwB);

                    const closingSpeed = Math.max(0, -velAlongNormal);
                    const aDriving = Math.abs(a._lastMoveInput || 0) > 0.05 || Math.abs(a._lastTurnInput || 0) > 0.05;
                    const bDriving = Math.abs(b._lastMoveInput || 0) > 0.05 || Math.abs(b._lastTurnInput || 0) > 0.05;
                    const basePush = (aDriving || bDriving) ? 0.75 : 0.0;
                    const pressure = clamp(Math.max(basePush, closingSpeed / 80), 0, 1.3);

                    if (pressure > 0.001) {
                        const aIsPushing = aPushAlign > bPushAlign + 0.15;
                        const bIsPushing = bPushAlign > aPushAlign + 0.15;

                        const gripMultA = aIsPushing ? 0.2 : (bIsPushing ? 1.5 : 0.85);
                        const gripMultB = bIsPushing ? 0.2 : (aIsPushing ? 1.5 : 0.85);

                        const capA = ((a.hull && a.hull.turnRate) ? a.hull.turnRate : 2.0) * 1.15;
                        const capB = ((b.hull && b.hull.turnRate) ? b.hull.turnRate : 2.0) * 1.15;

                        const targetOmegaA = clamp(leverA * pressure * massRatioA * gripMultA * 5.0, -capA, capA);
                        const targetOmegaB = clamp(leverB * pressure * massRatioB * gripMultB * 5.0, -capB, capB);

                        if (!(Math.abs(a._lastTurnInput || 0) > 0.05 && (a.hullTurnVel || 0) * targetOmegaA < 0)) {
                            a.hullTurnVel = (a.hullTurnVel || 0) + (targetOmegaA - (a.hullTurnVel || 0)) * 0.25;
                            if (Math.abs(targetOmegaA) > 0.08) a._pushedCoastTimer = Math.max(a._pushedCoastTimer || 0, 0.25);
                        }
                        if (!(Math.abs(b._lastTurnInput || 0) > 0.05 && (b.hullTurnVel || 0) * targetOmegaB < 0)) {
                            b.hullTurnVel = (b.hullTurnVel || 0) + (targetOmegaB - (b.hullTurnVel || 0)) * 0.25;
                            if (Math.abs(targetOmegaB) > 0.08) b._pushedCoastTimer = Math.max(b._pushedCoastTimer || 0, 0.25);
                        }
                    }
                }

                // Синхронизируем скорость бота, чтобы ИИ не перезаписывал полученный импульс
                for (const tank of [a, b]) {
                    if (typeof tank._botDriveSpeed === 'number') {
                        tank._botDriveSpeed = tank.vx * Math.cos(tank.angle || 0) + tank.vy * Math.sin(tank.angle || 0);
                    }
                }
            }
        }
    }
}

let _wasDriving = false;
let _driveStartDone = false;
let _driveStartTimer = 0.0;
let _driveHoldTimer = 0.0;

function hasPlayerDriveInput() {
    return Boolean(
        K['KeyW'] || K['ArrowUp'] ||
        K['KeyS'] || K['ArrowDown'] ||
        K['KeyA'] || K['ArrowLeft'] ||
        K['KeyD'] || K['ArrowRight']
    );
}

function updatePlayerDriveSound(p, dt = 1 / 60) {
    const active = Boolean(G.state === 'playing' && p && p.alive && !p.dead);
    if (!active) {
        _wasDriving = false;
        _driveStartDone = false;
        _driveStartTimer = 0;
        _driveHoldTimer = 0;
        soundManager.stop('engine_accelerate');
        soundManager.stopLoop('engine_motion');
        soundManager.stopLoop('engine_idle');
        return;
    }

    const z = (G && G.cam && typeof G.cam.zoom === 'number' && G.cam.zoom > 0) ? G.cam.zoom : 1;
    const zoomFactor = clamp(Math.pow(z, 1.2) * 0.75, 0.18, 1.25);

    soundManager.playLoop('engine_idle', {
        volumeScale: 0.08 * zoomFactor
    });

    const maxSpd = (p.hull && p.hull.speed) ? p.hull.speed : 150;
    const maxTrn = (p.hull && p.hull.turnRate) ? p.hull.turnRate : 2.0;
    const speed = Math.hypot(p.vx || 0, p.vy || 0);
    const turnVel = Math.abs(p.hullTurnVel || 0);
    const driveInput = hasPlayerDriveInput();

    // Пониженные пороги + мгновенная реакция на нажатие клавиш езды
    const movingNow = driveInput || speed > 5 || turnVel > 0.08;

    if (movingNow) {
        _driveHoldTimer = 0.02;
    } else {
        _driveHoldTimer = Math.max(0, _driveHoldTimer - dt);
    }

    const isDriving = movingNow || _driveHoldTimer > 0;
    const load = clamp(Math.max(speed / Math.max(1, maxSpd), (turnVel / Math.max(0.5, maxTrn)) * 0.7, driveInput ? 0.02 : 0), 0, 1);

    if (isDriving && !_wasDriving) {
        soundManager.stop('engine_accelerate');
        soundManager.stopLoop('engine_motion');
        _driveStartDone = false;
        _driveStartTimer = 4.5;
        soundManager.play('engine_accelerate', {
            volumeScale: 0.3 * zoomFactor,
            onEnd: () => {
                _driveStartDone = true;
            }
        });
    }

    if (isDriving) {
        if (!_driveStartDone) {
            _driveStartTimer -= dt;
            if (_driveStartTimer <= 0) {
                _driveStartDone = true;
            }
        }

        if (_driveStartDone) {
            const vol = (0.04 + load * 0.22) * zoomFactor;
            soundManager.playLoop('engine_motion', { volumeScale: vol });
        }
    } else if (_wasDriving) {
        _driveStartDone = false;
        _driveStartTimer = 0;
        soundManager.stop('engine_accelerate');
        soundManager.stopLoop('engine_motion');
    }

    _wasDriving = isDriving;
}

export function update(dt) {
    G._lastDt = dt;
    if (G.state !== 'playing') return;

    G.timeLeft = (G.timeLeft ?? GAME_CONFIG.matchTime) - dt;
    if (G.timeLeft <= 0) {
        G.timeLeft = 0;
        const won = isDmMode()
            ? ((G.kills || 0) > (G.botKills || 0))
            : ((G.scorePlayer || 0) >= (G.scoreEnemy || 0));
        endGame(won);
        return;
    }

    const allRaw = [G.player, ...G.allies, ...G.bots].filter(Boolean);
    const pendingRespawns = [];

    for (const t of allRaw) {
        if (t.spawnTimer > 0) {
            t.spawnTimer = Math.max(0, t.spawnTimer - dt);
        }
        if (t.dead) {
            t.deathTimer -= dt;
            if (t.deathTimer <= 0) {
                t.dead = false;
                t.alive = false;
                t.respawnTimer = GAME_CONFIG.respawnTime || 4.0;
            }
        } else if (!t.alive) {
            t.respawnTimer = (t.respawnTimer || 0) - dt;
            if (t.respawnTimer <= 0) {
                pendingRespawns.push(t);
            }
        }
        updateTankWeapons(t, dt);
    }

    for (const t of pendingRespawns) {
        respawnTank(t, pendingRespawns.map(x => ({ x: x.x, y: x.y, r: x.r || 24, tank: x })));
    }

    updatePlayer(dt);
    updatePlayerDriveSound(G.player, dt);
    for (const b of G.bots) updateBot(b, dt);
    for (const a of G.allies) updateBot(a, dt);

    const all = allRaw.filter(t => t.alive && !t.dead);
    separateOverlappingTanks(all);

    for (const t of all) {
        resolveTankHullProps(t);
        clampToMap(t);
    }

    updateBullets(dt);
    updateBeams(dt);
    updateParticles(dt);
    updateTankStatuses(dt);

    const p = G.player;
    if (p) {
       if (typeof G.cam.zoom !== 'number') G.cam.zoom = 1;
       if (typeof G.cam.targetZoom !== 'number') G.cam.targetZoom = G.cam.zoom;
    
       // Клавиши Q/E — плавный зум (Q приближает, E отдаляет).
       const zoomDir = (K['KeyE'] ? 1 : 0) - (K['KeyQ'] ? 1 : 0);
       if (zoomDir !== 0) {
           G.cam.targetZoom = clamp(G.cam.targetZoom + zoomDir * ZOOM_KEY_RATE * dt, MIN_ZOOM, MAX_ZOOM);
       }

       const zoomK = 1 - Math.exp(-20 * dt);
       G.cam.zoom += (G.cam.targetZoom - G.cam.zoom) * zoomK;
    
       const z = G.cam.zoom;
       // Поворот вида: в режиме «камера по башне» доворачиваем мир так,
       // чтобы ствол смотрел вверх экрана. Угол считаем до позиции камеры,
       // чтобы ограничение «танк в кадре» работало с тем же поворотом,
       // которым мир будет отрисован.
       if (typeof G.cam.angle !== 'number') G.cam.angle = 0;
       const camTargetAngle = G.cam.rotate ? (-Math.PI / 2 - p.turretAngle) : 0;
       const camAngleDelta = normAngle(camTargetAngle - G.cam.angle);
       G.cam.angle += camAngleDelta/4 * (1 - Math.exp(-16 * dt));
       if (Math.abs(camAngleDelta) < 1e-4) G.cam.angle = camTargetAngle;

       // В обычном режиме камера следует за курсором, в режиме камеры по
       // башне — за стволом. Сдвиг цели под курсором компенсируется в
       // getMouseAimWorldPos(), поэтому прицел не зависит от выноса камеры.
       const ahead = cameraLookAhead(p, z, G.cam.angle, Boolean(G.cam.rotate));
       G.cam.x = p.x + ahead.x - (W / z) * 0.5;
       G.cam.y = p.y + ahead.y - (H / z) * 0.5;
    }
    G.shake = Math.max(0, G.shake - 40 * dt);
}

export function startGame(mapXml, hullId, gunId, mode) {
    resetMapBackground();
    _simAccumulator = 0;
    G.map = (mapXml && typeof mapXml === 'object' && !Array.isArray(mapXml) && Array.isArray(mapXml.boundary)) ? mapXml : parseMap(mapXml);
    G.mode = mode;
    G.scorePlayer = 0;
    G.scoreEnemy = 0;
    G.kills = 0;
    G.deaths = 0;
    G.botKills = 0;
    G.timeLeft = GAME_CONFIG.matchTime;
    G.player = null;
    G.allies = [];
    G.bots = [];
    G.bullets = [];
    G.beams = [];
    G.particles = [];

    const reservedSpawns = [];
    const pHull = HULLS[hullId];
    const pRadius = pHull ? Math.max(pHull.w, pHull.h) * 0.45 : 24;
    const pSpawn = resolveSpawnPoint('player', G.mode, null, pRadius, reservedSpawns);
    reservedSpawns.push({ x: pSpawn.x, y: pSpawn.y, r: pRadius });
    G.player = makeTank(pSpawn.x, pSpawn.y, 'player', hullId, gunId);

    const botHulls = ['wasp', 'hornet', 'hunter', 'viking', 'mammoth'];
    const botGuns = Object.keys(GUNS);

    for (const sp of G.map.spawns) {
        const h = botHulls[Math.floor(Math.random() * botHulls.length)];
        const g = botGuns[Math.floor(Math.random() * botGuns.length)];
        const r = HULLS[h] ? Math.max(HULLS[h].w, HULLS[h].h) * 0.45 : 24;
        if (sp.team === 'bot') {
            const s = resolveSpawnPoint('bot', G.mode, sp, r, reservedSpawns);
            reservedSpawns.push({ x: s.x, y: s.y, r });
            G.bots.push(makeTank(s.x, s.y, 'bot', h, g));
        }
        if (sp.team === 'ally') {
            const s = resolveSpawnPoint('ally', G.mode, sp, r, reservedSpawns);
            reservedSpawns.push({ x: s.x, y: s.y, r });
            G.allies.push(makeTank(s.x, s.y, 'ally', h, g));
        }
    }

    separateOverlappingTanks(getAllTanksList());
    for (const t of getAllTanksList()) {
        resolveTankHullProps(t);
        clampToMap(t);
    }

    const initZoom = G.cam.zoom || 1;
    G.cam.zoom = initZoom;
    G.cam.targetZoom = initZoom;
    G.cam.angle = G.cam.rotate ? (-Math.PI / 2 - G.player.turretAngle) : 0;
    const initAhead = cameraLookAhead(G.player, initZoom, G.cam.angle, Boolean(G.cam.rotate));
    G.cam.x = G.player.x + initAhead.x - (W / initZoom) * 0.5;
    G.cam.y = G.player.y + initAhead.y - (H / initZoom) * 0.5;

    G.state = 'playing';
    initGameSounds();

    updateHUD();
    document.getElementById('menu').style.display = 'none';
    document.getElementById('overlay').style.display = 'none';
    document.getElementById('hud').style.display = 'block';
}

export function endGame(win) {
    if (G.state !== 'playing') return;
    G.state = 'ended';
    stopRotatingCamera();
    _wasDriving = false;
    soundManager.stopAllLoops();
    document.getElementById('overlay').style.display = 'flex';
    const title = document.getElementById('ovTitle');
    title.textContent = win ? 'ПОБЕДА' : 'ПОРАЖЕНИЕ';
    title.style.color = win ? '#8fe89c' : '#e05656';
    if (isDmMode()) {
        document.getElementById('ovSub').textContent = `K/D: ${G.kills || 0} / ${G.deaths || 0} · Фраги ботов: ${G.botKills || 0}`;
    } else {
        const myScore = G.scorePlayer || 0;
        const enScore = G.scoreEnemy || 0;
        document.getElementById('ovSub').textContent = `Счёт: ${myScore} : ${enScore} · Ваши фраги: ${G.kills}`;
    }
}

// Замени функцию gameLoop на эту:
let _fpsFrames = 0;
let _fpsLastTime = performance.now();
const fpsEl = document.getElementById('fpsCounter');

// Фиксированный шаг симуляции: скорость игры не зависит от FPS пользователя.
const FIXED_DT = 1 / 60;
const MAX_SUBSTEPS = 8;
const MAX_FRAME_DT = FIXED_DT * MAX_SUBSTEPS; // ~0.133 c — защита от «спирали смерти»
let _simAccumulator = 0;

function gameLoop(ts) {
    const frameDt = Math.min(MAX_FRAME_DT, (ts - (gameLoop._last || ts)) / 1000);
    gameLoop._last = ts;

    // Считаем FPS для HTML-элемента (раз в секунду)
    _fpsFrames++;
    const now = performance.now();
    if (now - _fpsLastTime >= 1000) {
        if (fpsEl) fpsEl.textContent = `FPS: ${_fpsFrames}`;
        _fpsFrames = 0;
        _fpsLastTime = now;
    }

    if (G.state === 'playing') {
        _simAccumulator += frameDt;

        let steps = 0;
        while (_simAccumulator >= FIXED_DT - 1e-4 && steps < MAX_SUBSTEPS) {
            update(FIXED_DT);
            _simAccumulator -= FIXED_DT;
            steps++;
            if (G.state !== 'playing') break;
        }

        // Если не успели догнать — не копим долг, чтобы игра не «дёргалась».
        if (steps >= MAX_SUBSTEPS || G.state !== 'playing') {
            _simAccumulator = Math.min(_simAccumulator, FIXED_DT);
        }

        G._lastDt = frameDt; // сглаживание прицела по реальному кадру
        updateHUD();
    } else {
        _simAccumulator = 0;
    }

    if (G.state === 'playing' || G.state === 'ended') {
        render();
    }
    requestAnimationFrame(gameLoop);
}

requestAnimationFrame(gameLoop);