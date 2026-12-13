import { GAME_CONFIG, HULLS, GUNS } from './config.js';
import { clamp, TAU, angleLerp } from './utils.js';
import { parseMap } from './xml-parser.js';
import { pointInProp, hasLOS, clampToMap, applyTankDriveAndGrip, resolveTankHullProps, propBlocksPoint, pointOutsideBoundary, collideObbVsObb } from './physics.js';
import { fire, updateTankWeapons, updateBullets, updateBeams, updateParticles, stopTankStreamLoops, updateTankStatuses } from './combat.js';
import { isPointBlockedForBot, updateBot } from './bots.js';
import { makeTank, drawTank } from './tank.js';
import { drawMapProp } from './render/renderProp.js';
import { soundManager, initGameSounds } from './audio/soundManager.js';
import { getTintedImage } from './render/assets.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let mapBgCanvas = null;
let W = 0,
    H = 0;

function resize() {
    W = canvas.width = innerWidth;
    H = canvas.height = innerHeight;
}
addEventListener('resize', resize);
resize();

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
    cam: { x: 0, y: 0, zoom: 1, targetZoom: 1 },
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

export const K = {};
export const mouse = { x: innerWidth / 2, y: innerHeight / 2, down: false };

export function isDmMode() {
    return G.mode === 'dm';
}

function isFriendlySpawnTeam(team) {
    return team === 'player' || team === 'ally';
}

function getAllTanksList() {
    return [G.player, ...(G.allies || []), ...(G.bots || [])].filter(Boolean);
}

function isSpawnClearOfTanks(x, y, tankRadius = 24, minClearance = 40, reservedSpawns = null, ignoreTank = null) {
    const tanks = getAllTanksList();
    for (const t of tanks) {
        if (ignoreTank && t === ignoreTank) continue;
        if (!t.alive) continue;
        const otherR = t.r || 24;
        const safeDist = tankRadius + otherR + minClearance;
        if (Math.hypot(t.x - x, t.y - y) < safeDist) {
            return false;
        }
    }
    if (Array.isArray(reservedSpawns)) {
        for (const r of reservedSpawns) {
            if (!r || typeof r.x !== 'number' || typeof r.y !== 'number') continue;
            if (ignoreTank && r.tank === ignoreTank) continue;
            const otherR = r.r || 24;
            const safeDist = tankRadius + otherR + minClearance;
            if (Math.hypot(r.x - x, r.y - y) < safeDist) {
                return false;
            }
        }
    }
    return true;
}

function collectCandidatePoints(pool, tankRadius) {
    const pts = [];
    const seen = new Set();
    const addPt = (x, y) => {
        if (typeof x !== 'number' || typeof y !== 'number') return;
        const key = `${Math.round(x)},${Math.round(y)}`;
        if (seen.has(key)) return;
        seen.add(key);
        pts.push({ x, y });
    };

    if (Array.isArray(pool)) {
        for (const s of pool) {
            if (s) addPt(s.x, s.y);
        }
    }

    const mapW = (G.map && G.map.w) || 1200;
    const mapH = (G.map && G.map.h) || 1000;
    const step = Math.max(70, Math.round(tankRadius * 3.2));
    for (let y = 110; y <= mapH - 110; y += step) {
        for (let x = 110; x <= mapW - 110; x += step) {
            addPt(x, y);
        }
    }

    return pts;
}

function pickRandomWalkableSpawn(pool, tankRadius = 24, reservedSpawns = null, ignoreTank = null) {
    const validPool = (Array.isArray(pool) ? pool : []).filter(
        s => s && typeof s.x === 'number' && typeof s.y === 'number'
    );
    const isWalkable = (x, y) => !isPointBlockedForBot(x, y, tankRadius, 8);

    const shuffledSpawns = [...validPool].sort(() => Math.random() - 0.5);
    const clearances = [56, 28, 12, 0];

    for (const pad of clearances) {
        for (const sp of shuffledSpawns) {
            if (isWalkable(sp.x, sp.y) && isSpawnClearOfTanks(sp.x, sp.y, tankRadius, pad, reservedSpawns, ignoreTank)) {
                return { x: sp.x, y: sp.y };
            }
        }
    }

    const candidates = collectCandidatePoints(validPool, tankRadius).sort(() => Math.random() - 0.5);
    for (const pad of [56, 28, 12, 0]) {
        for (const pt of candidates) {
            if (isWalkable(pt.x, pt.y) && isSpawnClearOfTanks(pt.x, pt.y, tankRadius, pad, reservedSpawns, ignoreTank)) {
                return { x: pt.x, y: pt.y };
            }
        }
    }

    let bestPt = shuffledSpawns[0] || candidates[0] || { x: 200, y: 200 };
    let bestMinDist = -1;
    const blockers = [
        ...getAllTanksList().filter(t => t !== ignoreTank && t.alive).map(t => ({ x: t.x, y: t.y, r: t.r || 24 })),
        ...(Array.isArray(reservedSpawns) ? reservedSpawns.filter(r => r && r.tank !== ignoreTank) : [])
    ];

    for (const pt of candidates) {
        if (!isWalkable(pt.x, pt.y)) continue;
        let minD = Infinity;
        for (const bl of blockers) {
            const d = Math.hypot(pt.x - bl.x, pt.y - bl.y) - (tankRadius + (bl.r || 24));
            if (d < minD) minD = d;
        }
        if (minD > bestMinDist) {
            bestMinDist = minD;
            bestPt = pt;
        }
    }

    return { x: bestPt.x, y: bestPt.y };
}

export function getAimWorldPos() {
    const p = G.player;
    if (!p || !G.map) return { x: 0, y: 0 };

    if (G.mouseAim) {
        return screenToWorld(mouse.x, mouse.y);
    }

    // ДОБАВЛЯЕМ РАСЧЕТ ЦЕНТРА БАШНИ
    const offX = p.hull.turretOffsetX || 0;
    const tx = p.x + Math.cos(p.angle) * offX;
    const ty = p.y + Math.sin(p.angle) * offX;

    const range = p.gun.range || 700;
    const step = 16;
    const steps = Math.ceil(range / step);
    const cos = Math.cos(p.turretAngle);
    const sin = Math.sin(p.turretAngle);

    for (let i = 1; i <= steps; i++) {
        const wx = tx + cos * (i * step); // <--- Меняем p.x на tx
        const wy = ty + sin * (i * step); // <--- Меняем p.y на ty

        if (wx < 0 || wy < 0 || wx > G.map.w || wy > G.map.h) {
            return { x: clamp(wx, 0, G.map.w), y: clamp(wy, 0, G.map.h) };
        }
        for (const prop of G.map.props) {
            if (prop.blocksBullets && pointInProp(wx, wy, prop)) {
                return { x: wx, y: wy };
            }
        }
    }

    return { x: tx + cos * range, y: ty + sin * range }; // <--- И тут
}

function resolveSpawnPoint(team, mode, fallbackSpawn = null, tankRadius = 24, reservedSpawns = null, ignoreTank = null) {
    const allSpawns = (G.map && Array.isArray(G.map.spawns)) ? G.map.spawns : [];

    if (mode === 'dm') {
        const picked = pickRandomWalkableSpawn(allSpawns, tankRadius, reservedSpawns, ignoreTank);
        if (picked) return picked;
    } else if (isFriendlySpawnTeam(team)) {
        const friendlySpawns = allSpawns.filter(s => isFriendlySpawnTeam(s.team));
        const pool = friendlySpawns.length > 0 ? friendlySpawns : allSpawns;
        const picked = pickRandomWalkableSpawn(pool, tankRadius, reservedSpawns, ignoreTank);
        if (picked) return picked;
    } else {
        const candidates = allSpawns.filter(s => s.team === team);
        const pool = candidates.length > 0 ? candidates : allSpawns;
        const picked = pickRandomWalkableSpawn(pool, tankRadius, reservedSpawns, ignoreTank);
        if (picked) return picked;
    }

    if (fallbackSpawn && typeof fallbackSpawn.x === 'number' && typeof fallbackSpawn.y === 'number') {
        if (isSpawnClearOfTanks(fallbackSpawn.x, fallbackSpawn.y, tankRadius, 12, reservedSpawns, ignoreTank)) {
            return { x: fallbackSpawn.x, y: fallbackSpawn.y };
        }
    }

    const mapW = (G.map && G.map.w) || 1200;
    const mapH = (G.map && G.map.h) || 1000;
    return {
        x: 140 + Math.random() * Math.max(100, mapW - 280),
        y: 140 + Math.random() * Math.max(100, mapH - 280)
    };
}

addEventListener('keydown', e => { K[e.code] = true; if (e.code === 'Space') e.preventDefault(); });
addEventListener('keyup', e => { K[e.code] = false; });
canvas.addEventListener('mousemove', e => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
});
canvas.addEventListener('mousedown', e => { if (e.button === 0) mouse.down = true; });
canvas.addEventListener('mouseup', e => { if (e.button === 0) mouse.down = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());

const MIN_ZOOM = 0.45;
const MAX_ZOOM = 1.65;

canvas.addEventListener('wheel', e => {
    if (G.state !== 'playing') return;
    e.preventDefault();

    const step = e.deltaY < 0 ? 0.12 : -0.12;
    const curTarget = G.cam.targetZoom ?? G.cam.zoom ?? 1;
    G.cam.targetZoom = clamp(Number((curTarget + step).toFixed(3)), MIN_ZOOM, MAX_ZOOM);
}, { passive: false });

function isInCameraView(x, y, pad = 120) {
    const z = G.cam.zoom || 1;
    const left = G.cam.x - pad;
    const top = G.cam.y - pad;
    const right = G.cam.x + W / z + pad;
    const bottom = G.cam.y + H / z + pad;
    return x >= left && x <= right && y >= top && y <= bottom;
}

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

function updatePlayer(dt) {
    const p = G.player;
    if (!p || !p.alive || p.dead || p.spawnTimer > 0) return;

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
    if (!G.mouseAim || angleChange !== 0) {
        p.turretAngle += angleChange;
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;

    const turretSlowMult = (p.slowTimer > 0) ? 0.35 : 1.0; 
    const turretTurnRate = ((p.gun && typeof p.gun.turnRate === 'number') ? p.gun.turnRate : 3.5) * turretSlowMult;
    const turretAccel = turretTurnRate * 3.6;

    if (G.mouseAim) {
        const worldMouse = screenToWorld(mouse.x, mouse.y);
        // ДОБАВЛЯЕМ РАСЧЕТ ЦЕНТРА БАШНИ
        const offX = p.hull.turretOffsetX || 0;
        const tx = p.x + Math.cos(p.angle) * offX;
        const ty = p.y + Math.sin(p.angle) * offX;
        
        let desired = Math.atan2(worldMouse.y - ty, worldMouse.x - tx); // <--- Меняем p.y на ty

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
        stepTurretRotation(p, desired, turretTurnRate, dt, effectiveAccel, 0.01);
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

function normalizeAngleDiff(a, b) {
    let d = (a - b) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return Math.abs(d);
}

function getRicochetShellRadius(player) {
    const gunR = player && player.gun && typeof player.gun.shellR === 'number' ? player.gun.shellR : 0;
    return gunR > 0 ? gunR : 5.5;
}

function doesPointBlockAim(x, y, pad = 0) {
    if (!G.map) return false;
    if (pointOutsideBoundary(x, y, G.map)) return true;
    const props = Array.isArray(G.map.props) ? G.map.props : [];
    for (const prop of props) {
        if (!prop || !prop.blocksBullets || prop.isBorder) continue;
        if (propBlocksPoint(x, y, prop, pad)) return true;
    }
    return false;
}

function estimateHitNormal(x, y, dirX, dirY, pad = 0) {
    const eps = 1.5; // <--- УМЕНЬШИЛИ С 6 ДО 1.5 ДЛЯ ТОЧНОСТИ НА УГЛАХ
    const hitRight = doesPointBlockAim(x + eps, y, pad);
    const hitLeft = doesPointBlockAim(x - eps, y, pad);
    const hitDown = doesPointBlockAim(x, y + eps, pad);
    const hitUp = doesPointBlockAim(x, y - eps, pad);

    let nx = (hitLeft ? 1 : 0) - (hitRight ? 1 : 0);
    let ny = (hitUp ? 1 : 0) - (hitDown ? 1 : 0);
    let len = Math.hypot(nx, ny);

    if (len < 0.001) {
        nx = -dirX;
        ny = -dirY;
        len = Math.hypot(nx, ny) || 1;
    }

    return { x: nx / len, y: ny / len };
}

function traceRayToObstacle(startX, startY, dirX, dirY, maxDist, step = 10, pad = 0) {
    const len = Math.max(0, maxDist);
    let prevX = startX;
    let prevY = startY;

    for (let d = step; d <= len; d += step) {
        const px = startX + dirX * d;
        const py = startY + dirY * d;
        if (doesPointBlockAim(px, py, pad)) {
            let subX = prevX;
            let subY = prevY;
            for (let s = 1; s <= step; s += 2) {
                const sx = prevX + dirX * s;
                const sy = prevY + dirY * s;
                if (doesPointBlockAim(sx, sy, pad)) break;
                subX = sx;
                subY = sy;
            }
            const normal = estimateHitNormal(subX + dirX * 2, subY + dirY * 2, dirX, dirY, pad);
            return {
                x: subX,
                y: subY,
                dist: Math.hypot(subX - startX, subY - startY),
                hit: true,
                normal
            };
        }
        prevX = px;
        prevY = py;
    }

    const endX = startX + dirX * len;
    const endY = startY + dirY * len;
    return {
        x: endX,
        y: endY,
        dist: len,
        hit: false,
        normal: null
    };
}

function buildRicochetPreviewSegments(startX, startY, dirX, dirY, totalRange, maxBounces = 2, shellRadius = 5.5) {
    const segments = [];
    let curX = startX;
    let curY = startY;
    let curDx = dirX;
    let curDy = dirY;
    let remDist = Math.max(40, totalRange);

    for (let b = 0; b <= maxBounces; b++) {
        if (remDist <= 4) break;
        // Шаг уменьшили с 8 до 4 для точности
        const ray = traceRayToObstacle(curX, curY, curDx, curDy, remDist, 4, shellRadius);
        segments.push({
            x1: curX,
            y1: curY,
            x2: ray.x,
            y2: ray.y,
            hit: ray.hit,
            bounceIndex: b
        });

        if (!ray.hit || !ray.normal || b === maxBounces) break;

        const dot = curDx * ray.normal.x + curDy * ray.normal.y;
        const refX = curDx - 2 * dot * ray.normal.x;
        const refY = curDy - 2 * dot * ray.normal.y;
        const refLen = Math.hypot(refX, refY) || 1;

        curDx = refX / refLen;
        curDy = refY / refLen;
        
        // ВЫТАЛКИВАЕМ ВДОЛЬ НОРМАЛИ, а не вдоль луча
        const pushOut = shellRadius + 1.5; 
        curX = ray.x + ray.normal.x * pushOut;
        curY = ray.y + ray.normal.y * pushOut;
        
        remDist = Math.max(0, remDist - ray.dist);
    }

    return segments;
}

function drawAimIndicator(c, dt = 1 / 60) {
    const p = G.player;
    if (!p || !p.alive || p.dead || p.spawnTimer > 0) return;

    // ДОБАВЛЯЕМ РАСЧЕТ ЦЕНТРА БАШНИ
    const offX = p.hull.turretOffsetX || 0;
    const tx = p.x + Math.cos(p.angle) * offX;
    const ty = p.y + Math.sin(p.angle) * offX;

    const aim = getAimWorldPos();
    const muzzleX = tx + Math.cos(p.turretAngle) * (p.hull.turretR * 0.4 + p.gun.barrel.len);
    const muzzleY = ty + Math.sin(p.turretAngle) * (p.hull.turretR * 0.4 + p.gun.barrel.len);

    const desiredAngle = G.mouseAim
        ? Math.atan2(aim.y - ty, aim.x - tx) // <--- Меняем p.y на ty
        : p.turretAngle;


    const angleError = normalizeAngleDiff(desiredAngle, p.turretAngle);
    const maxSpreadAngle = 0.65;
    const alignment = clamp(1 - angleError / maxSpreadAngle, 0, 1);
    const isAligned = angleError <= 0.06;

    const aimDist = Math.max(40, Math.hypot(aim.x - tx, aim.y - ty)); // <--- Меняем p.x на tx
    const turretDirX = Math.cos(p.turretAngle);
    const turretDirY = Math.sin(p.turretAngle);

    // Линия блокируется геометрией, но её длина интерполируется плавно
    const blockedRay = traceRayToObstacle(tx, ty, turretDirX, turretDirY, aimDist, 10);
    if (typeof p._aimLineLen !== 'number') {
        p._aimLineLen = blockedRay.dist;
    }
    const smoothFactor = 1 - Math.exp(-18 * clamp(dt, 0.001, 0.05));
    p._aimLineLen += (blockedRay.dist - p._aimLineLen) * smoothFactor;

    const turretLineX = tx + turretDirX * p._aimLineLen; // <--- Меняем p.x на tx
    const turretLineY = ty + turretDirY * p._aimLineLen; // <--- Меняем p.y на ty

    const targetPool = isDmMode()
        ? [...(G.bots || []), ...(G.allies || [])]
        : [...(G.bots || [])];
    const enemies = targetPool.filter(t => t && t.alive && !t.dead && t.spawnTimer <= 0);
    let onEnemy = enemies.some(e => Math.hypot(e.x - aim.x, e.y - aim.y) <= e.r + 14);

    if (!onEnemy) {
        const segDx = turretLineX - muzzleX;
        const segDy = turretLineY - muzzleY;
        const segLenSq = segDx * segDx + segDy * segDy || 1;
        for (const e of enemies) {
            const tProj = clamp(((e.x - muzzleX) * segDx + (e.y - muzzleY) * segDy) / segLenSq, 0, 1);
            const px = muzzleX + segDx * tProj;
            const py = muzzleY + segDy * tProj;
            if (Math.hypot(e.x - px, e.y - py) <= e.r + 12) {
                onEnemy = true;
                break;
            }
        }
    }

    const statusColor = isAligned
        ? (onEnemy ? '#7cf59b' : '#9be7ff')
        : (alignment > 0.55 ? '#ffd15c' : '#ff8a65');

    c.save();

    // Основная линия прицела (от дула до сглаженной точки упора в геометрию)
    c.globalAlpha = isAligned ? 0.45 : 0.28;
    c.strokeStyle = statusColor;
    c.lineWidth = isAligned ? 2 : 1.4;
    c.beginPath();
    c.moveTo(muzzleX, muzzleY);
    c.lineTo(turretLineX, turretLineY);
    c.stroke();

    // Точка на конце линии прицела (упирается в стену или идёт к цели)
    c.globalAlpha = isAligned ? 0.85 : 0.65;
    c.fillStyle = statusColor;
    c.beginPath();
    c.arc(turretLineX, turretLineY, isAligned ? 4.2 : 3.2, 0, TAU);
    c.fill();

    // Экспериментальный прицел рикошета на 2 отскока
    const isRicochet = p.gunId === 'ricochet' || Boolean(p.gun && p.gun.bounces > 0);
    if (isRicochet) {
        const totalRange = p.gun && p.gun.range ? p.gun.range : 600;
        const shellRadius = getRicochetShellRadius(p);
        const bounces = buildRicochetPreviewSegments(muzzleX, muzzleY, turretDirX, turretDirY, totalRange, 2, shellRadius);

        c.save();
        for (let i = 0; i < bounces.length; i++) {
            const seg = bounces[i];
            const alpha = i === 0 ? 0.28 : (i === 1 ? 0.42 : 0.28);
            c.globalAlpha = alpha;
            c.strokeStyle = i === 0 ? statusColor : '#7cf59b';
            c.lineWidth = i === 0 ? 1.3 : 1.6;
            c.setLineDash([6, 6]);
            c.beginPath();
            c.moveTo(seg.x1, seg.y1);
            c.lineTo(seg.x2, seg.y2);
            c.stroke();
            c.setLineDash([]);

            if (seg.hit) {
                c.globalAlpha = 0.72;
                c.fillStyle = '#7cf59b';
                c.beginPath();
                c.arc(seg.x2, seg.y2, 3.5, 0, TAU);
                c.fill();
            }
        }
        c.restore();
    }

    // Незаблокированный пунктир до реального курсора/цели (кружок остаётся на aim.x, aim.y)
    if (!isAligned || blockedRay.hit) {
        c.globalAlpha = 0.2;
        c.strokeStyle = '#dce6e0';
        c.lineWidth = 1.2;
        c.setLineDash([4, 6]);
        c.beginPath();
        c.moveTo(turretLineX, turretLineY);
        c.lineTo(aim.x, aim.y);
        c.stroke();
        c.setLineDash([]);
    }

    // Сам прицельный кружок на курсоре/точке прицеливания (не блокируется стенами)
    const baseR = onEnemy ? 13 : 9;
    const outerR = baseR + 6 + (1 - alignment) * 14;

    c.globalAlpha = isAligned ? 0.85 : 0.55;
    c.strokeStyle = statusColor;
    c.lineWidth = isAligned ? 2.2 : 1.8;

    if (!isAligned && alignment > 0.02) {
        const startA = -Math.PI / 2;
        const sweep = TAU * alignment;
        c.beginPath();
        c.arc(aim.x, aim.y, outerR, startA, startA + sweep);
        c.stroke();
    } else if (isAligned) {
        c.beginPath();
        c.arc(aim.x, aim.y, baseR + 4, 0, TAU);
        c.stroke();
    }

    c.globalAlpha = onEnemy ? 0.75 : 0.42;
    c.strokeStyle = isAligned ? statusColor : '#dce6e0';
    c.lineWidth = onEnemy ? 2 : 1.5;

    c.beginPath();
    c.arc(aim.x, aim.y, baseR, 0, TAU);
    c.stroke();

    const tickOuter = baseR + 4;
    const tickInner = baseR - 2;
    c.beginPath();
    c.moveTo(aim.x - tickOuter, aim.y);
    c.lineTo(aim.x - tickInner, aim.y);
    c.moveTo(aim.x + tickInner, aim.y);
    c.lineTo(aim.x + tickOuter, aim.y);
    c.moveTo(aim.x, aim.y - tickOuter);
    c.lineTo(aim.x, aim.y - tickInner);
    c.moveTo(aim.x, aim.y + tickInner);
    c.lineTo(aim.x, aim.y + tickOuter);
    c.stroke();

    c.restore();
}

function drawBeam(c, beam) {
    const ratio = beam.maxLife ? clamp(beam.life / beam.maxLife, 0, 1) : clamp(beam.life * 6, 0, 1);
    c.save();
    if (beam.isIsida) {
        c.globalAlpha = beam.life / (beam.maxLife || 0.04);
        c.strokeStyle = beam.color;
        c.lineWidth = beam.kind === 'idle' ? 2.5 : 4.0;
        c.beginPath();
        c.moveTo(beam.x1, beam.y1);
        c.lineTo(beam.x2, beam.y2);
        c.stroke();

        c.globalAlpha = beam.life / (beam.maxLife || 0.04);
        c.lineWidth = beam.kind === 'idle' ? 2.0 : 3.5;
        c.beginPath();
        c.moveTo(beam.x1, beam.y1);
        c.lineTo(beam.x2, beam.y2);
        c.stroke();
    } else {
        c.strokeStyle = beam.color;
        c.lineWidth = 4;
        c.globalAlpha = ratio;
        c.beginPath();
        c.moveTo(beam.x1, beam.y1);
        c.lineTo(beam.x2, beam.y2);
        c.stroke();
    }
    c.restore();
}

function traceBoundaryPath(c, poly) {
    c.beginPath();
    c.moveTo(poly[0].x, poly[0].y);
    for (let i = 1; i < poly.length; i++) {
        c.lineTo(poly[i].x, poly[i].y);
    }
    c.closePath();
}

export function stepTurretRotation(t, desiredAngle, maxSpeed, dt, accelRate = 12, deadzone = 0.01) {
    if (!t) return;
    if (typeof t.turretTurnVel !== 'number') t.turretTurnVel = 0;

    let delta = (desiredAngle - t.turretAngle) % TAU;
    if (delta > Math.PI) delta -= TAU;
    if (delta < -Math.PI) delta += TAU;

    if (Math.abs(delta) <= deadzone && Math.abs(t.turretTurnVel) < 0.05) {
        t.turretTurnVel = 0;
        return;
    }

    const absDelta = Math.abs(delta);
    const dir = Math.sign(delta);

    const stopSpeed = Math.sqrt(Math.max(0, 2 * accelRate * 0.65 * Math.max(0, absDelta - deadzone)));
    const targetVel = dir * Math.min(maxSpeed, stopSpeed);

    const maxVelDelta = accelRate * dt;
    const velDiff = targetVel - t.turretTurnVel;
    t.turretTurnVel += clamp(velDiff, -maxVelDelta, maxVelDelta);

    let step = t.turretTurnVel * dt;
    if (Math.abs(step) > absDelta && Math.abs(t.turretTurnVel) <= maxSpeed * 0.45) {
        step = delta;
        t.turretTurnVel *= Math.exp(-10 * dt);
    }

    t.turretAngle += step;
}

export function render() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#070b09';
    ctx.fillRect(0, 0, W, H);
    if (G.state === 'menu' || !G.map) return;

    const z = G.cam.zoom || 1;
    const shakeX = G.shake > 0.05 ? (Math.random() - 0.5) * G.shake : 0;
    const shakeY = G.shake > 0.05 ? (Math.random() - 0.5) * G.shake : 0;

    ctx.save();
    ctx.scale(z, z);
    ctx.translate(-G.cam.x + shakeX, -G.cam.y + shakeY);

    // --- ОПТИМИЗАЦИЯ ФОНА КАРТЫ (КЭШ) ---
    if (!mapBgCanvas) {
        mapBgCanvas = document.createElement('canvas');
        mapBgCanvas.width = G.map.w;
        mapBgCanvas.height = G.map.h;
        const bctx = mapBgCanvas.getContext('2d');

        // 1. Заливаем землю
        bctx.fillStyle = G.map.ground;
        bctx.fillRect(0, 0, G.map.w, G.map.h);

        // 2. Рисуем сетку
        bctx.strokeStyle = 'rgba(255,255,255,.035)';
        bctx.lineWidth = 1;
        bctx.beginPath();
        for (let x = 0; x <= G.map.w; x += 100) {
            bctx.moveTo(x, 0); bctx.lineTo(x, G.map.h);
        }
        for (let y = 0; y <= G.map.h; y += 100) {
            bctx.moveTo(0, y); bctx.lineTo(G.map.w, y);
        }
        bctx.stroke();

        // 3. Обрезаем карту по полигону (один раз!)
        if (G.map.boundary && G.map.boundary.length >= 3) {
            bctx.globalCompositeOperation = 'destination-in';
            bctx.beginPath();
            bctx.moveTo(G.map.boundary[0].x, G.map.boundary[0].y);
            for (let i = 1; i < G.map.boundary.length; i++) {
                bctx.lineTo(G.map.boundary[i].x, G.map.boundary[i].y);
            }
            bctx.closePath();
            bctx.fill();
            bctx.globalCompositeOperation = 'source-over';
        }
    }
    
    // Выводим готовый кэш карты
    ctx.drawImage(mapBgCanvas, 0, 0);
    // ------------------------------------

    // Отрисовка пропов (слой 0 и -1)
    for (const p of G.map.props) {
        if ((p.layer === 0 || p.layer === -1) && isInCameraView(p.x, p.y, 200)) {
            drawMapProp(ctx, p);
        }
    }
    
    // Отрисовка пропов (слой 1 - стены и т.д.)
    for (const p of G.map.props) {
        if (p.layer === 1 && isInCameraView(p.x, p.y, 200)) {
            drawMapProp(ctx, p);
        }
    }

    // Отрисовка танков
    for (const a of G.allies) {
        if (a.alive && isInCameraView(a.x, a.y, 150)) drawTank(ctx, a);
    }
    for (const b of G.bots) {
        if (b.alive && isInCameraView(b.x, b.y, 150)) drawTank(ctx, b);
    }
    if (G.player && G.player.alive) drawTank(ctx, G.player);

    // Отрисовка пропов (слой 2 - кусты, трава)
    for (const p of G.map.props) {
        if (p.layer === 2 && isInCameraView(p.x, p.y, 200)) {
            drawMapProp(ctx, p);
        }
    }

    // Отрисовка пуль (БЕЗ shadowBlur, используем фейковый глоу)
    for (const b of G.bullets) {
        if (!isInCameraView(b.x, b.y, 100)) continue;
        
        ctx.save();
        
        // МЯГКИЕ ОБЛАКА ДЛЯ ОГНЕМЕТА И ФРИЗА
        if (b.isFlame || b.isFreeze) {
            const size = 15.0 // Делаем визуально больше
            const grad = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, size);
            
            if (b.isFlame) {
                grad.addColorStop(0, 'rgba(255, 200, 50, 0.8)');
                grad.addColorStop(0.4, 'rgba(255, 80, 0, 0.5)');
                grad.addColorStop(1, 'rgba(255, 0, 0, 0)');
                ctx.globalCompositeOperation = 'lighter'; // Эффект свечения
            } else {
                grad.addColorStop(0, 'rgba(200, 240, 255, 0.8)');
                grad.addColorStop(0.5, 'rgba(100, 200, 255, 0.4)');
                grad.addColorStop(1, 'rgba(0, 100, 255, 0)');
                ctx.globalCompositeOperation = 'screen'; // Эффект льда
            }
            
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(b.x, b.y, size, 0, TAU);
            ctx.fill();
            
        } else {
            // Обычные пули (Смоки, Твинс и т.д.)
            ctx.fillStyle = b.color;
            ctx.beginPath();
            ctx.arc(b.x, b.y, b.r, 0, TAU);
            ctx.fill();
        }
        
        ctx.restore();
    }

    // Отрисовка лучей (рельса, исида)
    for (const beam of G.beams) {
        drawBeam(ctx, beam);
    }

    // Отрисовка шариков Изиды
    const allTanks = [G.player, ...(G.allies || []), ...(G.bots || [])].filter(t => t && t.alive && !t.dead);
    for (const t of allTanks) {
        if (t._isidaVisual && isInCameraView(t._isidaVisual.endX, t._isidaVisual.endY, 100)) {
            const v = t._isidaVisual;
            const orbImg = getTintedImage('gun_isida_orb', v.color, null);
            if (orbImg) {
                const time = performance.now() / 1000;
                const pulse = 1 + Math.sin(time * 15) * 0.15;
                const orbSize = 24 * pulse;
                
                ctx.save();
                ctx.drawImage(orbImg, v.endX - orbSize / 2, v.endY - orbSize / 2, orbSize, orbSize);
                ctx.restore();
            }
        }
    }

    // Отрисовка частиц (С ЛИМИТОМ)
    const maxParticles = 1500; 
    const len = Math.min(G.particles.length, maxParticles);
    for (let i = 0; i < Math.min(G.particles.length, 1500); i++) {
        const p = G.particles[i];
        const alpha = clamp(p.life / p.maxLife, 0, 1) * (p.alphaScale ?? 1);
        
        if (!isInCameraView(p.x, p.y, 100)) continue;

        ctx.save();
        ctx.globalAlpha = alpha;

        // Если это частица огня или льда — рисуем как облако
        if (p.kind === 'flame' || p.kind === 'fadeCircle' && p.color === '#aaddff') {
            // Включаем режим свечения для облаков
            ctx.globalCompositeOperation = 'lighter'; 
            
            // Создаем радиальный градиент для мягкого края
            const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size * 2);
            grad.addColorStop(0, p.color);
            grad.addColorStop(1, 'rgba(0,0,0,0)');
            
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * 2, 0, TAU);
            ctx.fill();
        } else {
            // Обычные частицы (искры, взрывы)
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, TAU);
            ctx.fill();
        }
        
        ctx.restore();
    }
    ctx.globalAlpha = 1;

    if (G.state === 'playing') {
        drawAimIndicator(ctx, G._lastDt || 1 / 60);
    }

    ctx.restore();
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
                t.respawnTimer = GAME_CONFIG.respawnTime || 3.0;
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
    
       const zoomK = 1 - Math.exp(-20 * dt);
       G.cam.zoom += (G.cam.targetZoom - G.cam.zoom) * zoomK;
    
       const z = G.cam.zoom;
       G.cam.x = p.x - (W / z) * 0.5;
       G.cam.y = p.y - (H / z) * 0.5;
    }
    G.shake = Math.max(0, G.shake - 40 * dt);
}

export function screenToWorld(sx, sy) {
    const z = G.cam.zoom || 1;
    //const hudScale = clamp(Math.pow(1 / z, 0.8), 0.65, 1.85);
    return {
        x: G.cam.x + sx / z,
        y: G.cam.y + sy / z
    };
}

export function respawnTank(t, extraReserved = null) {
    stopTankStreamLoops(t);
    const sp = resolveSpawnPoint(t.team, G.mode, null, t.r || 24, extraReserved, t);
    const fresh = makeTank(sp.x, sp.y, t.team, t.hullId, t.gunId);
    Object.assign(t, fresh);
    t.spawnTimer = 1.2;
    t.respawnTimer = 0;
}

export function startGame(mapXml, hullId, gunId, mode) {
    mapBgCanvas = null;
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
    G.cam.x = G.player.x - (W / initZoom) * 0.5;
    G.cam.y = G.player.y - (H / initZoom) * 0.5;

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

function gameLoop(ts) {
    const dt = Math.min(0.033, (ts - (gameLoop._last || ts)) / 1000);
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
        update(dt);
        updateHUD();
    }
    if (G.state === 'playing' || G.state === 'ended') {
        render();
    }
    requestAnimationFrame(gameLoop);
}

requestAnimationFrame(gameLoop);