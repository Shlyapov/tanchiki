import { G, isDmMode } from '../state.js';

function setHudStatValue(ids, labelText, valueStr) {
    for (const id of ids) {
        const el = document.getElementById(id);
        if (el) {
            el.textContent = valueStr;
            return;
        }
    }
    const hud = document.getElementById('hud');
    if (!hud) return;
    const nodes = hud.querySelectorAll('div, span, p, td, strong, b');
    for (const el of nodes) {
        if (el.children.length === 0 && el.textContent) {
            const clean = el.textContent.trim().toUpperCase().replace('Ё', 'Е');
            if (clean === labelText) {
                const next = el.nextElementSibling;
                if (next) {
                    next.textContent = valueStr;
                    return;
                }
            }
        }
    }
}

export function updateHUD() {
    const p = G.player;
    if (!p) return;

    const sec = Math.max(0, Math.ceil(G.timeLeft || 0));
    const mm = String(Math.floor(sec / 60)).padStart(2, '0');
    const ss = String(sec % 60).padStart(2, '0');

    const timeTxt = document.getElementById('timeTxt');
    if (timeTxt) timeTxt.textContent = `${mm}:${ss}`;

    const scoreTxt = document.getElementById('scoreTxt');
    if (scoreTxt) {
        if (isDmMode()) {
            scoreTxt.textContent = `${G.kills || 0} : ${G.deaths || 0}`; // В DM показываем личный счет
        } else {
            scoreTxt.textContent = `${G.scorePlayer || 0} : ${G.scoreEnemy || 0}`;
        }
    }

    const killsTxt = document.getElementById('killsTxt');
    if (killsTxt) killsTxt.textContent = G.kills || 0;

    const deathsTxt = document.getElementById('deathsTxt');
    if (deathsTxt) deathsTxt.textContent = G.deaths || 0;

    const gunTxt = document.getElementById('gunTxt');
    if (gunTxt) gunTxt.textContent = p.hull.name + ' · ' + p.gun.name;
}
