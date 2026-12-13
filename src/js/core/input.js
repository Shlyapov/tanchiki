import { G, K, mouse } from '../state.js';
import { clamp } from '../utils.js';
import { canvas } from './viewport.js';
import { MIN_ZOOM, MAX_ZOOM } from './camera.js';

// Клавиатура
addEventListener('keydown', e => { K[e.code] = true; if (e.code === 'Space') e.preventDefault(); });
addEventListener('keyup', e => { K[e.code] = false; });

// Мышь
canvas.addEventListener('mousemove', e => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
});
canvas.addEventListener('mousedown', e => { if (e.button === 0) mouse.down = true; });
// Отпускание кнопки ловим на window: иначе при уходе курсора с канваса стрельба «залипает».
addEventListener('mouseup', e => { if (e.button === 0) mouse.down = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());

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
