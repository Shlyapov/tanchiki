import { HULLS, GUNS } from './config.js';
import { MAPS_MANIFEST } from './maps.js';
import { drawTurretAndGun } from './render/renderGun.js';
import { G } from './state.js';
import { SVGs, clearPaintCache } from './render/assets.js'; // Импортируем текст SVG

export let selectedHull = 'hunter';
export let selectedGun = 'smokey';
export let paintImage = null;

export function setSelectedHull(hullId) { selectedHull = hullId; }
export function setSelectedGun(gunId) { selectedGun = gunId; }

export function drawHullPreview(cvs, hullId) {
    const c = cvs.getContext('2d');
    c.clearRect(0, 0, cvs.width, cvs.height);
    
    const baseHull = HULLS[hullId];
    const hull = { ...baseHull };
    
    const dims = SVGs[`hull_${hullId}_dims`];
    if (dims) {
        hull.h = Math.round(hull.w * (dims.h / dims.w));
    }
    
    const pal = hull.pal;
    const svgHull = SVGs[`hull_${hullId}`];
    
    if (svgHull) {
        const coloredHull = svgHull.replace(/currentColor/g, pal.body);
        const blob = new Blob([coloredHull], { type: 'image/svg+xml' });
        const url = URL.createObjectURL(blob);
        const img = new Image();
        
        img.onload = () => {
            const scale = 1.6; 
            const drawW = hull.w * scale;
            const drawH = hull.h * scale;
            const cx = cvs.width / 2;
            const cy = cvs.height / 2;

            c.drawImage(img, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
            URL.revokeObjectURL(url);

        };
        img.src = url;
    }
}

export function drawGunPreview(cvs, gunId) {
    const c = cvs.getContext('2d');
    c.clearRect(0, 0, cvs.width, cvs.height);
    const gun = GUNS[gunId];
    const pal = {
        body: '#4f6f8f',
        light: '#7aa3c9',
        edge: '#2a3c4e',
        turret: '#888888', 
        gunDark: '#232826',
        gunLight: '#5e6b65'
    };

    const svgText = SVGs[`gun_${gunId}`];
    const dims = SVGs[`gun_${gunId}_dims`];
    
    if (svgText) {
        const coloredSvg = svgText.replace(/currentColor/g, pal.turret);
        const blob = new Blob([coloredSvg], { type: 'image/svg+xml' });
        const url = URL.createObjectURL(blob);
        const img = new Image();
        
        img.onload = () => {
            // Центр холста в меню (сдвигаем чуть влево, чтобы длинные стволы помещались)
            const cx = cvs.width / 2 - 25; 
            const cy = cvs.height / 2;
            
            // Коэффициент масштабирования для меню
            const scale = 2; 
            const drawW = gun.w * scale;
            const drawH = gun.h * scale;

            c.save();
            c.translate(cx, cy);
            
            // Рисуем так же, как в игре — с учетом смещения viewBox
            if (dims) {
                const scaleX = drawW / dims.w;
                const scaleY = drawH / dims.h;
                const dx = dims.x * scaleX;
                const dy = dims.y * scaleY;
                
                c.drawImage(img, dx, dy, drawW, drawH);
            } else {
                c.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
            }
            
            c.restore();
            URL.revokeObjectURL(url);

        };
        img.src = url;
    } else {
        // Фоллбек, если SVG не загрузился
        c.save();
        c.translate(cvs.width / 2, cvs.height / 2);
        if (typeof drawTurretAndGun === 'function') {
            drawTurretAndGun(c, gunId, gun, pal, 13, false);
        }
        c.restore();
    }
}

export function buildMenu() {
    const hl = document.getElementById('hullList');
    hl.innerHTML = '';
    for (const [id, h] of Object.entries(HULLS)) {
        const card = document.createElement('div');
        card.className = 'card' + (id === selectedHull ? ' sel' : '');
        card.dataset.id = id;

        const cvs = document.createElement('canvas');
        cvs.width = 140;
        cvs.height = 80;
        card.appendChild(cvs);

        const nm = document.createElement('div');
        nm.className = 'nm';
        nm.textContent = h.name;
        const ds = document.createElement('div');
        ds.className = 'ds';
        ds.textContent = h.desc;
        card.appendChild(nm);
        card.appendChild(ds);

        card.onclick = () => {
            setSelectedHull(id);
            buildMenu();
        };
        hl.appendChild(card);
        drawHullPreview(cvs, id);
    }

    const gl = document.getElementById('gunList');
    gl.innerHTML = '';
    for (const [id, g] of Object.entries(GUNS)) {
        const card = document.createElement('div');
        card.className = 'card' + (id === selectedGun ? ' sel' : '');
        card.dataset.id = id;

        const cvs = document.createElement('canvas');
        cvs.width = 140;
        cvs.height = 80;
        card.appendChild(cvs);

        const nm = document.createElement('div');
        nm.className = 'nm';
        nm.textContent = g.name;
        const ds = document.createElement('div');
        ds.className = 'ds';
        ds.textContent = g.desc;
        card.appendChild(nm);
        card.appendChild(ds);

        card.onclick = () => {
            setSelectedGun(id);
            buildMenu();
        };
        gl.appendChild(card);
        drawGunPreview(cvs, id);
    }

    const ms = document.getElementById('mapSelect');
    if (ms && ms.options.length === 0) {
        for (const mapInfo of MAPS_MANIFEST) {
            const o = document.createElement('option');
            let mapType = "";
            o.value = mapInfo.id;
            switch (mapInfo.mapType) {
                case 0:
                    mapType = "(test)";
                    break;
                case 1:
                    mapType = "";
                    break;
                case 2:
                    mapType = "(beta)";
                    break;
                default:
                    mapType = "(dev)";
                    break;
            }

            o.textContent = mapInfo.name + " " + mapType;
            ms.appendChild(o);
        }
        if (MAPS_MANIFEST.some(m => m.id === 'sectioned_complex')) {
            ms.value = 'sectioned_complex';
        }
    }

    const mouseAimToggle = document.getElementById('mouseAimToggle');
    if (mouseAimToggle && typeof G !== 'undefined') {
        mouseAimToggle.checked = Boolean(G.mouseAim);
    }
}

const paintUploadEl = document.getElementById('paintUpload');
if (paintUploadEl) {
    paintUploadEl.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) {
            G.paintImage = null;
            clearPaintCache();
            return;
        }

        const reader = new FileReader();
        reader.onload = (event) => {
            const img = new Image();
            img.onload = () => {
                G.paintImage = img;
                clearPaintCache(); // Очищаем кэш игры, чтобы применилась новая краска
            };
            img.onerror = () => {
                G.paintImage = null;
                clearPaintCache();
            };
            img.src = event.target.result;
        };
        reader.onerror = () => {
            G.paintImage = null;
            clearPaintCache();
        };
        reader.readAsDataURL(file);
    });
}