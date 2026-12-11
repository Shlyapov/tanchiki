buildMenu();

const mouseAimToggle = document.getElementById('mouseAimToggle');
if (mouseAimToggle) {
    mouseAimToggle.checked = Boolean(G.mouseAim);
    mouseAimToggle.addEventListener('change', (e) => {
        G.mouseAim = e.target.checked;
    });
}

async function loadMapXML(mapId) {
    const mapInfo = MAPS_MANIFEST.find(m => m.id === mapId);
    if (!mapInfo) return null;

    try {
        const response = await fetch(mapInfo.url);
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        const text = await response.text();
        return text;
    } catch (e) {
        console.error("Ошибка загрузки карты:", e);
        alert("Не удалось загрузить карту!\n\nЕсли вы открываете игру двойным кликом (file://), браузер блокирует загрузку файлов.\nЗапустите игру через локальный сервер (например, расширение Live Server в VS Code).");
        return null;
    }
}

document.getElementById('startBtn').onclick = async() => {
    const mapId = document.getElementById('mapSelect').value;
    const mode = document.getElementById('modeSelect').value;

    document.getElementById('startBtn').textContent = 'ЗАГРУЗКА...';
    const xmlText = await loadMapXML(mapId);
    document.getElementById('startBtn').textContent = 'В БОЙ';

    if (xmlText) {
        startGame(xmlText, selectedHull, selectedGun, mode);
    }
};

document.getElementById('againBtn').onclick = async() => {
    const mapId = document.getElementById('mapSelect').value;
    const mode = document.getElementById('modeSelect').value;

    document.getElementById('againBtn').textContent = '...';
    const xmlText = await loadMapXML(mapId);
    document.getElementById('againBtn').textContent = 'ЕЩЁ РАЗ';

    if (xmlText) {
        startGame(xmlText, selectedHull, selectedGun, mode);
    }
};

document.getElementById('menuBtn').onclick = () => {
    G.state = 'menu';
    G.map = null;
    document.getElementById('overlay').style.display = 'none';
    document.getElementById('hud').style.display = 'none';
    document.getElementById('menu').style.display = 'flex';
    buildMenu();
};