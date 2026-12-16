import { G, K, mouse } from '../state.js';
import { clamp } from '../utils.js';
import { canvas } from './viewport.js';
import { MIN_ZOOM, MAX_ZOOM } from './camera.js';

// Чувствительность относительного наведения (радиан на пиксель движения мыши).
const AIM_SENSITIVITY = 0.0025;

// Режим вращающейся камеры + относительный прицел (курсор захвачен).
function rotatingAim() {
    return Boolean(G.cam && G.cam.rotate && G.mouseAim && G.state === 'playing');
}

// Выход из захвата по нашей инициативе не должен выключать вращающуюся камеру
// (иначе M в режиме V сбрасывал бы ещё и камеру).
let _lockExitRequested = false;

function requestCameraLock() {
    if (!canvas.requestPointerLock) return;
    if (document.pointerLockElement === canvas) return;
    const req = canvas.requestPointerLock();
    if (req && typeof req.catch === 'function') req.catch(() => {});
}

function exitCameraLock() {
    if (document.pointerLockElement !== canvas) return;
    _lockExitRequested = true;
    document.exitPointerLock?.();
}

function setRotatingCamera(on) {
    if (!G.cam) return;
    G.cam.rotate = Boolean(on);

    // Относительный прицел стартует с текущего угла башни — без рывка.
    if (on && G.player) G.player._aimTargetAngle = G.player.turretAngle;

    // Относительное наведение работает только с захваченным курсором.
    if (G.mouseAim) {
        if (on) requestCameraLock();
        else exitCameraLock();
    }
}

// Переключение мышиного управления (в бою — клавиша M).
function setMouseAim(on) {
    G.mouseAim = Boolean(on);

    // Галочка в гараже должна отражать режим, выбранный в бою.
    const cb = document.getElementById('mouseAimToggle');
    if (cb) cb.checked = G.mouseAim;

    // Относительный прицел стартует с текущего угла башни — без рывка.
    if (G.mouseAim && G.player && G.cam && G.cam.rotate) {
        G.player._aimTargetAngle = G.player.turretAngle;
    }

    if (G.cam && G.cam.rotate) {
        if (G.mouseAim) requestCameraLock();
        else exitCameraLock();
    }
}

// Вернуть обычную камеру (конец боя, потеря захвата курсора).
export function stopRotatingCamera() {
    if (G.cam) G.cam.rotate = false;
    exitCameraLock();
}

// Клавиатура
addEventListener('keydown', e => {
    K[e.code] = true;
    if (e.code === 'Space') e.preventDefault();

    // V — переключение режима камеры в бою.
    if (e.code === 'KeyV' && !e.repeat && G.state === 'playing') {
        setRotatingCamera(!(G.cam && G.cam.rotate));
    }
    // M — переключение мышиного управления (мышь / клавиши Z-X-C) в бою.
    if (e.code === 'KeyM' && !e.repeat && G.state === 'playing') {
        setMouseAim(!G.mouseAim);
    }
});
addEventListener('keyup', e => { K[e.code] = false; });

// Мышь
canvas.addEventListener('mousemove', e => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;

    // В режиме вращающейся камеры прицел относительный: движение мыши
    // доворачивает башню, а вид следует за ней.
    const p = G.player;
    if (rotatingAim() && p && p.alive && !p.dead && p.spawnTimer <= 0) {
        if (typeof p._aimTargetAngle !== 'number') p._aimTargetAngle = p.turretAngle;
        p._aimTargetAngle += (e.movementX || 0) * AIM_SENSITIVITY;
    }
});
canvas.addEventListener('mousedown', e => { if (e.button === 0) mouse.down = true; });
// Отпускание кнопки ловим на window: иначе при уходе курсора с канваса стрельба «залипает».
addEventListener('mouseup', e => { if (e.button === 0) mouse.down = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());

// Если захват курсора снят (Escape, смена вкладки) — возвращаем обычную камеру,
// иначе относительному прицелу нечем управлять.
let _hadPointerLock = false;
document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === canvas;
    if (locked) _lockExitRequested = false;
    if (!locked && _hadPointerLock) {
        // Захват снят пользователем (Escape, смена вкладки) — возвращаем
        // обычную камеру. Свой собственный выход режим не выключает.
        if (_lockExitRequested) _lockExitRequested = false;
        else if (G.cam) G.cam.rotate = false;
    }
    _hadPointerLock = locked;
});
document.addEventListener('pointerlockerror', () => {
    if (G.cam) G.cam.rotate = false;
    _hadPointerLock = false;
});

// Сброс зажатых клавиш при потере фокуса (иначе танк продолжает ехать/стрелять).
function resetHeldInput() {
    for (const code of Object.keys(K)) K[code] = false;
    if (mouse) mouse.down = false;
}
addEventListener('blur', resetHeldInput);
document.addEventListener('visibilitychange', () => {
    if (document.hidden) resetHeldInput();
});

// Зум колесом
canvas.addEventListener('wheel', e => {
    if (G.state !== 'playing') return;
    e.preventDefault();

    const step = e.deltaY < 0 ? 0.12 : -0.12;
    const curTarget = G.cam.targetZoom ?? G.cam.zoom ?? 1;
    G.cam.targetZoom = clamp(Number((curTarget + step).toFixed(3)), MIN_ZOOM, MAX_ZOOM);
}, { passive: false });
