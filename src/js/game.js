import { GAME_CONFIG, HULLS, GUNS } from './config.js';
import { clamp, angleLerp } from './utils.js';
import { parseMap } from './xml-parser.js';
import { hasLOS, clampToMap, applyTankDriveAndGrip, resolveTankHullProps, collideObbVsObb } from './physics.js';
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

function separateOverlappingTanks(tanks) {
    for (let iter = 0; iter < 2; iter++) {
        for (let i = 0; i < tanks.length; i++) {
            for (let j = i + 1; j < tanks.length; j++) {
                const a = tanks[i], b = tanks[j];
                
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const d = Math.hypot(dx, dy);
                const minRad = (a.r || 24) + (b.r || 24) + 10;
                
                if (d > minRad) continue; 

                const hwA = (a.hull.w || 40) / 2;
                const hhA = (a.hull.h || 30) / 2;
                const hwB = (b.hull.w || 40) / 2;
                const hhB = (b.hull.h || 30) / 2;

                const hit = collideObbVsObb(
                    a.x, a.y, hwA, hhA, a.angle,
                    b.x, b.y, hwB, hhB, b.angle
                );

                if (hit) {
                    // ОГРАНИЧИВАЕМ СДВИГ, чтобы не было телепортации
                    const maxPush = 0.5; 
                    const push = Math.min(hit.overlap / 2, -maxPush); 
                    
                    a.x -= hit.nx * push;
                    a.y -= hit.ny * push;
                    b.x += hit.nx * push;
                    b.y += hit.ny * push;

                    // Гасим скорость, чтобы они не отскакивали как мячики
                    if (a.vx || a.vy) {
                        a.vx *= .9; a.vy *= .9;
                    }
                    if (b.vx || b.vy) {
                        b.vx *= .9; b.vy *= .9;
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