import { GAME_CONFIG } from './config.js';

// Глобальное состояние игры.
// Вынесено из game.js в отдельный модуль, чтобы разорвать циклические импорты
// game.js ⇄ combat.js / bots.js / physics.js / tank.js.
// ВАЖНО: читать G можно только внутри функций, не на верхнем уровне модулей.
export const G = {
    state: 'menu',
    paintImage: null,
    map: null,
    player: null,
    allies: [],
    bots: [],
    bullets: [],
    beams: [],
    particles: [],
    // angle — текущий поворот вида (радианы), rotate — режим «камера по башне» (V).
    cam: { x: 0, y: 0, zoom: 1, targetZoom: 1, angle: 0, rotate: false },
    shake: 0,
    kills: 0,
    deaths: 0,
    botKills: 0,
    scorePlayer: 0,
    scoreEnemy: 0,
    timeLeft: GAME_CONFIG.matchTime,
    mouseAim: true,
    mode: 'tdm'
};

// Зажатые клавиши (коды) и состояние мыши.
export const K = {};
export const mouse = { x: innerWidth / 2, y: innerHeight / 2, down: false };

// Режим «каждый сам за себя».
export function isFreeForAll() {
    return G.mode === 'dm';
}

// Исторический алиас (используется в game.js).
export function isDmMode() {
    return G.mode === 'dm';
}
