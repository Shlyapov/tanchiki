import { GAME_CONFIG, HULLS, GUNS } from './config.js';
import { MAPS_MANIFEST } from './maps.js';
import { buildMenu, selectedHull, selectedGun } from './menu.js';
import { G, startGame } from './game.js';
import { soundManager } from './audio/soundManager.js';

import { loadAllAssets } from './render/assets.js';
import { loadEffectAssets } from './render/effects.js';

// Ждем загрузки картинок, и только потом строим меню и запускаем игру
// (превью в гараже рисуются из SVG, поэтому меню строится после загрузки ассетов)
Promise.all([loadAllAssets(), loadEffectAssets()]).then(() => {
    buildMenu();
});

const mouseAimToggle = document.getElementById('mouseAimToggle');
if (mouseAimToggle) {
    mouseAimToggle.checked = Boolean(G.mouseAim);
    mouseAimToggle.addEventListener('change', (e) => {
        G.mouseAim = e.target.checked;
        soundManager.play('ui_click');
    });
}

async function loadMapXML(mapId) {
    const mapInfo = MAPS_MANIFEST.find((m) => m.id === mapId);
    if (!mapInfo) return null;

    try {
        const response = await fetch(mapInfo.url);
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        return await response.text();
    } catch (e) {
        console.error('Ошибка загрузки карты:', e);
        alert(
            'Не удалось загрузить карту!\n\n' +
            'Если вы открываете игру двойным кликом (file://), браузер блокирует загрузку файлов.\n' +
            'Запустите игру через локальный сервер (например, npm run dev или Live Server).'
        );
        return null;
    }
}

document.getElementById('startBtn').onclick = async () => {
    soundManager.play('ui_click');
    const mapId = document.getElementById('mapSelect').value;
    const mode = document.getElementById('modeSelect').value;
    const startBtn = document.getElementById('startBtn');

    startBtn.textContent = 'ЗАГРУЗКА...';
    const xmlText = await loadMapXML(mapId);
    startBtn.textContent = 'В БОЙ';

    if (xmlText) {
        startGame(xmlText, selectedHull, selectedGun, mode);
    }
};

document.getElementById('againBtn').onclick = async () => {
    soundManager.play('ui_click');
    const mapId = document.getElementById('mapSelect').value;
    const mode = document.getElementById('modeSelect').value;
    const againBtn = document.getElementById('againBtn');

    againBtn.textContent = '...';
    const xmlText = await loadMapXML(mapId);
    againBtn.textContent = 'ЕЩЁ РАЗ';

    if (xmlText) {
        startGame(xmlText, selectedHull, selectedGun, mode);
    }
};

document.getElementById('menuBtn').onclick = () => {
    soundManager.play('ui_click');
    G.state = 'menu';
    G.map = null;
    document.getElementById('overlay').style.display = 'none';
    document.getElementById('hud').style.display = 'none';
    document.getElementById('menu').style.display = 'flex';
    buildMenu();
};

export { GAME_CONFIG, HULLS, GUNS };