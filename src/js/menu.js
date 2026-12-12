import { HULLS, GUNS } from './config.js';
import { MAPS_MANIFEST } from './maps.js';
import { TAU } from './utils.js';
import { drawTracksAssembly, traceHullShape, drawHullDetails, drawTurretAndGun } from './tank.js';

export let selectedHull = 'hunter';
export let selectedGun = 'smokey';
export let paintImage = null;

export function setSelectedHull(hullId) {
    selectedHull = hullId;
}

export function setSelectedGun(gunId) {
    selectedGun = gunId;
}

export function drawHullPreview(cvs, hullId) {
    const c = cvs.getContext('2d');
    c.clearRect(0, 0, cvs.width, cvs.height);
    const hull = HULLS[hullId],
        pal = hull.pal;

    c.save();
    c.translate(cvs.width / 2, cvs.height / 2);

    if (typeof drawTracksAssembly === 'function' && typeof traceHullShape === 'function') {
        drawTracksAssembly(c, hull, pal, hullId);
        traceHullShape(c, hull, hullId);
        c.fillStyle = pal.body;
        c.fill();
        if (typeof drawHullDetails === 'function') {
            drawHullDetails(c, hull, pal, hullId);
        }
        traceHullShape(c, hull, hullId);
        c.strokeStyle = pal.edge;
        c.lineWidth = 2;
        c.stroke();
    }

    if (typeof drawTurretAndGun === 'function') {
        c.save();
        c.translate(hull.turretOffsetX || 0, 0);
        drawTurretAndGun(c, 'smokey', GUNS.smokey, pal, hull.turretR, false);
        c.restore();
    }
    c.restore();
}

export function drawGunPreview(cvs, gunId) {
    const c = cvs.getContext('2d');
    c.clearRect(0, 0, cvs.width, cvs.height);
    const gun = GUNS[gunId];
    const pal = {
        body: '#4f6f8f',
        light: '#7aa3c9',
        edge: '#2a3c4e',
        turret: '#41607c',
        gunDark: '#232826',
        gunLight: '#5e6b65'
    };

    c.save();
    c.translate(cvs.width / 2 - 8, cvs.height / 2);

    if (typeof drawTurretAndGun === 'function') {
        drawTurretAndGun(c, gunId, gun, pal, 13, false);
    }

    if (!gun.isIsida && !gun.isHitscan) {
        c.shadowBlur = 10;
        c.shadowColor = gun.color;
        c.fillStyle = gun.color;
        c.beginPath();
        c.arc(gun.barrel.len * 0.72 + 12, 0, gun.shellR, 0, TAU);
        c.fill();
    }
    c.restore();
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
            o.value = mapInfo.id;
            o.textContent = mapInfo.name;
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

import { setPaintImage } from './tank.js';

const paintUploadEl = document.getElementById('paintUpload');
if (paintUploadEl) {
    paintUploadEl.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) {
            setPaintImage(null);
            return;
        }

        const reader = new FileReader();
        reader.onload = (event) => {
            const img = new Image();
            img.onload = () => {
                setPaintImage(img);
            };
            img.onerror = () => {
                setPaintImage(null);
            };
            img.src = event.target.result;
        };
        reader.onerror = () => {
            setPaintImage(null);
        };
        reader.readAsDataURL(file);
    });
}