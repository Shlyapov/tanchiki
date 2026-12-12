const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let W = 0,
    H = 0;

function resize() {
    W = canvas.width = innerWidth;
    H = canvas.height = innerHeight;
}
addEventListener('resize', resize);
resize();

const G = {
    state: 'menu',
    map: null,
    player: null,
    allies: [],
    bots: [],
    bullets: [],
    beams: [],
    particles: [],
    cam: { x: 0, y: 0 },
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

const K = {};
const mouse = { x: innerWidth / 2, y: innerHeight / 2, down: false };

function isDmMode() {
    return typeof G !== 'undefined' && G.mode === 'dm';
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
        // Skip tanks that are completely dead/waiting to respawn at an old position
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
    const isWalkable = (x, y) => !(typeof isPointBlockedForBot === 'function' && isPointBlockedForBot(x, y, tankRadius, 8));

    // 1. Prefer map spawns in the requested pool first
    const shuffledSpawns = [...validPool].sort(() => Math.random() - 0.5);
    const clearances = [56, 28, 12, 0];

    for (const pad of clearances) {
        for (const sp of shuffledSpawns) {
            if (isWalkable(sp.x, sp.y) && isSpawnClearOfTanks(sp.x, sp.y, tankRadius, pad, reservedSpawns, ignoreTank)) {
                return { x: sp.x, y: sp.y };
            }
        }
    }

    // 2. If all map spawns are occupied/blocked, pick a clear walkable point on the map
    const candidates = collectCandidatePoints(validPool, tankRadius).sort(() => Math.random() - 0.5);
    for (const pad of [56, 28, 12, 0]) {
        for (const pt of candidates) {
            if (isWalkable(pt.x, pt.y) && isSpawnClearOfTanks(pt.x, pt.y, tankRadius, pad, reservedSpawns, ignoreTank)) {
                return { x: pt.x, y: pt.y };
            }
        }
    }

    // 3. Last resort: pick the point with maximum distance from any tank/reserved spawn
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

function getAimWorldPos() {
    const p = G.player;
    if (!p || !G.map) return { x: 0, y: 0 };

    if (G.mouseAim) {
        return screenToWorld(mouse.x, mouse.y);
    }

    const range = p.gun.range || 700;
    const step = 16;
    const steps = Math.ceil(range / step);
    const cos = Math.cos(p.turretAngle);
    const sin = Math.sin(p.turretAngle);

    for (let i = 1; i <= steps; i++) {
        const wx = p.x + cos * (i * step);
        const wy = p.y + sin * (i * step);

        if (wx < 0 || wy < 0 || wx > G.map.w || wy > G.map.h) {
            return { x: clamp(wx, 0, G.map.w), y: clamp(wy, 0, G.map.h) };
        }
        for (const prop of G.map.props) {
            if (prop.blocksBullets && pointInProp(wx, wy, prop)) {
                return { x: wx, y: wy };
            }
        }
    }

    return { x: p.x + cos * range, y: p.y + sin * range };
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

/* ---------- Хелперы ---------- */
function screenToWorld(sx, sy) {
    return { x: sx + G.cam.x, y: sy + G.cam.y };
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

function updateHUD() {
    const p = G.player;
    if (!p) return;

    const hp = clamp(p.hp / p.maxHp, 0, 1);
    const hpFill = document.getElementById('hpFill');
    if (hpFill) hpFill.style.width = (hp * 100) + '%';

    const hpTxt = document.getElementById('hpTxt');
    if (hpTxt) {
        hpTxt.textContent = p.alive ? (Math.max(0, Math.ceil(p.hp)) + ' / ' + p.maxHp) : 'РЕСПАВН...';
    }

    const rl = p.gun && p.gun.isIsida
        ? 1
        : (p.isCharging && p.chargeDuration
            ? 1 - clamp((p.chargeTime || 0) / p.chargeDuration, 0, 1)
            : 1 - clamp((p.cooldown || 0) / (p.gun.reload || 1), 0, 1));

    const rlFill = document.getElementById('rlFill');
    if (rlFill) rlFill.style.width = (rl * 100) + '%';

    const sec = Math.max(0, Math.ceil(G.timeLeft || 0));
    const mm = String(Math.floor(sec / 60)).padStart(2, '0');
    const ss = String(sec % 60).padStart(2, '0');

    if (isDmMode()) {
        const k = G.kills || 0;
        const d = G.deaths || 0;
        setHudStatValue(['scoreTxt', 'scoresTxt'], 'СЧЕТ', `${k} / ${d}`);
    } else {
        const myScore = G.scorePlayer || 0;
        const enScore = G.scoreEnemy || 0;
        setHudStatValue(['scoreTxt', 'scoresTxt'], 'СЧЕТ', `${myScore} : ${enScore}`);
    }

    setHudStatValue(['timeTxt', 'timerTxt'], 'ВРЕМЯ', `${mm}:${ss}`);

    const aliveBots = G.bots.filter(b => b.alive && !b.dead).length;
    const aliveAllies = G.allies.filter(a => a.alive && !a.dead).length;
    const botTxt = document.getElementById('botTxt');
    if (botTxt) {
        if (isDmMode()) {
            botTxt.textContent = `целей: ${aliveBots + aliveAllies} · K/D: ${G.kills || 0}/${G.deaths || 0}`;
        } else {
            botTxt.textContent = `врагов: ${aliveBots} / союзников: ${aliveAllies} · фрагов: ${G.kills || 0}`;
        }
    }

    const gunTxt = document.getElementById('gunTxt');
    if (gunTxt) {
        gunTxt.textContent = p.hull.name + ' · ' + p.gun.name;
    }
}

/* ---------- Игрок ---------- */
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

    const speedMult = (p.slowTimer > 0 ? 0.4 : 1) * (inWater(p) ? 0.5 : 1);
    const turnSpeed = p.hull.turnRate * (inWater(p) ? 0.7 : 1) * (p.slowTimer > 0 ? 0.5 : 1);

    const angleChange = turnInput * turnSpeed * dt;
    p.angle += angleChange;
    if (!G.mouseAim) {
        p.turretAngle += angleChange;
    }

    const maxSpeed = p.hull.speed * speedMult;
    if (moveInput !== 0) {
        p.vx += Math.cos(p.angle) * moveInput * maxSpeed * 5 * dt;
        p.vy += Math.sin(p.angle) * moveInput * maxSpeed * 5 * dt;
    }

    p.vx *= Math.exp(-5 * dt);
    p.vy *= Math.exp(-5 * dt);

    p.x += p.vx * dt;
    p.y += p.vy * dt;

    const turretTurnRate = (p.gun && typeof p.gun.turnRate === 'number') ? p.gun.turnRate : 3.5;
    const turretAccel = turretTurnRate * 3.6;

    if (G.mouseAim) {
        const worldMouse = screenToWorld(mouse.x, mouse.y);
        let desired = Math.atan2(worldMouse.y - p.y, worldMouse.x - p.x);

        const targetPool = isDmMode()
            ? [...(G.bots || []), ...(G.allies || [])]
            : [...(G.bots || [])];
        const enemies = targetPool.filter(e => e && e.alive && !e.dead && e.spawnTimer <= 0);
        let bestEnemy = null;
        let bestCursorDist = 34;
        for (const e of enemies) {
            const dCur = Math.hypot(e.x - worldMouse.x, e.y - worldMouse.y);
            if (dCur < bestCursorDist && hasLOS(p.x, p.y, e.x, e.y)) {
                bestCursorDist = dCur;
                bestEnemy = e;
            }
        }
        if (bestEnemy) {
            const aimAng = Math.atan2(bestEnemy.y - p.y, bestEnemy.x - p.x);
            desired = angleLerp(desired, aimAng, 0.22);
        }

        stepTurretRotation(p, desired, turretTurnRate, dt, turretAccel, 0.01);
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
            // Gradually spin down when no turret key is held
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

function drawAimIndicator(c) {
    const p = G.player;
    if (!p || !p.alive || p.dead || p.spawnTimer > 0) return;

    const aim = getAimWorldPos();
    const muzzleX = p.x + Math.cos(p.turretAngle) * (p.hull.turretR * 0.4 + p.gun.barrel.len);
    const muzzleY = p.y + Math.sin(p.turretAngle) * (p.hull.turretR * 0.4 + p.gun.barrel.len);

    // Angle from tank to the desired aim point
    const desiredAngle = G.mouseAim
        ? Math.atan2(aim.y - p.y, aim.x - p.x)
        : p.turretAngle;

    const angleError = normalizeAngleDiff(desiredAngle, p.turretAngle);
    const maxSpreadAngle = 0.65; // ~37 deg reference window for visual progress
    const alignment = clamp(1 - angleError / maxSpreadAngle, 0, 1);
    const isAligned = angleError <= 0.06; // ~3.4 deg tolerance

    // Where the turret itself is currently pointing at the same distance as `aim`
    const aimDist = Math.max(40, Math.hypot(aim.x - p.x, aim.y - p.y));
    const turretLineX = p.x + Math.cos(p.turretAngle) * aimDist;
    const turretLineY = p.y + Math.sin(p.turretAngle) * aimDist;

    const targetPool = isDmMode()
        ? [...(G.bots || []), ...(G.allies || [])]
        : [...(G.bots || [])];
    const enemies = targetPool.filter(t => t && t.alive && !t.dead && t.spawnTimer <= 0);
    let onEnemy = enemies.some(e => Math.hypot(e.x - aim.x, e.y - aim.y) <= e.r + 14);

    if (!onEnemy) {
        const segDx = aim.x - muzzleX;
        const segDy = aim.y - muzzleY;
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

    // 1. Actual turret sightline (solid subtle line from muzzle along turretAngle)
    c.globalAlpha = isAligned ? 0.42 : 0.26;
    c.strokeStyle = statusColor;
    c.lineWidth = isAligned ? 2 : 1.4;
    c.beginPath();
    c.moveTo(muzzleX, muzzleY);
    c.lineTo(turretLineX, turretLineY);
    c.stroke();

    // Small diamond/chevron showing where the turret is actually aimed
    c.globalAlpha = isAligned ? 0.85 : 0.65;
    c.fillStyle = statusColor;
    c.beginPath();
    c.arc(turretLineX, turretLineY, isAligned ? 4.5 : 3.5, 0, TAU);
    c.fill();

    // 2. Dashed line from muzzle to desired crosshair aim point
    if (!isAligned) {
        c.globalAlpha = 0.24;
        c.strokeStyle = '#dce6e0';
        c.lineWidth = 1.3;
        c.setLineDash([4, 6]);
        c.beginPath();
        c.moveTo(muzzleX, muzzleY);
        c.lineTo(aim.x, aim.y);
        c.stroke();
        c.setLineDash([]);
    }

    // 3. Crosshair at desired aim point + alignment arc showing proximity
    const baseR = onEnemy ? 13 : 9;
    const outerR = baseR + 6 + (1 - alignment) * 14; // Shrinks onto the crosshair as turret aligns

    c.globalAlpha = isAligned ? 0.85 : 0.55;
    c.strokeStyle = statusColor;
    c.lineWidth = isAligned ? 2.2 : 1.8;

    // Progress arc around crosshair representing how close the turret is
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

    // Inner crosshair ticks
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

function drawMapProp(c, p) {
    if (!p || p.isBorder) return;

    if (p.shape === 'compound' && Array.isArray(p.parts)) {
        c.save();
        c.translate(p.x || 0, p.y || 0);
        c.rotate(p.angle || 0);

        for (const part of p.parts) {
            const px = part.x || 0;
            const py = part.y || 0;
            const pang = part.angle || 0;
            const baseFill = part.color || p.color || '#4a4f57';

            c.save();
            c.translate(px, py);
            c.rotate(pang);

            if (typeof part.draw === 'function') {
                part.draw(c, { ...part, x: 0, y: 0 });
            } else if (part.shape === 'circle') {
                const r = part.r || ((part.w || 24) / 2);
                c.fillStyle = 'rgba(0,0,0,0.35)';
                c.beginPath();
                c.arc(6, 6, r, 0, TAU);
                c.fill();

                c.fillStyle = baseFill;
                c.beginPath();
                c.arc(0, 0, r, 0, TAU);
                c.fill();

                c.strokeStyle = '#25282c';
                c.lineWidth = 3.5;
                c.stroke();
            } else {
                const w = part.w || 80;
                const h = part.h || 80;
                const x = -w / 2;
                const y = -h / 2;

                c.fillStyle = 'rgba(0,0,0,0.35)';
                c.fillRect(x + 7, y + 7, w, h);

                c.fillStyle = baseFill;
                c.fillRect(x, y, w, h);

                c.strokeStyle = '#25282c';
                c.lineWidth = 4;
                c.strokeRect(x, y, w, h);

                if (w > 44 && h > 44) {
                    c.strokeStyle = 'rgba(255,255,255,0.09)';
                    c.lineWidth = 2;
                    c.strokeRect(x + 9, y + 9, w - 18, h - 18);
                }
            }
            c.restore();
        }

        c.fillStyle = '#34373c';
        c.fillRect(-14, -14, 28, 28);
        c.strokeStyle = '#222428';
        c.lineWidth = 2.5;
        c.strokeRect(-14, -14, 28, 28);

        c.restore();
        return;
    }

    if (typeof p.draw !== 'function') return;
    if (!p.angle) {
        p.draw(c, p);
        return;
    }

    c.save();
    c.translate(p.x, p.y);
    c.rotate(p.angle);
    p.draw(c, { ...p, x: 0, y: 0 });
    c.restore();
}

function stepTurretRotation(t, desiredAngle, maxSpeed, dt, accelRate = 12, deadzone = 0.01) {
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

    // Ramp speed up gradually, and begin easing as we get very close so it doesn't overshoot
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

/* ---------- Рендер ---------- */
function render() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#070b09';
    ctx.fillRect(0, 0, W, H);
    if (G.state === 'menu' || !G.map) return;

    const sh = G.shake;
    ctx.save();
    ctx.translate(-G.cam.x + (Math.random() - 0.5) * sh, -G.cam.y + (Math.random() - 0.5) * sh);

    const poly = G.map.boundary;
    if (poly && poly.length >= 3) {
        ctx.save();
        traceBoundaryPath(ctx, poly);
        ctx.clip();

        ctx.fillStyle = G.map.ground;
        ctx.fillRect(0, 0, G.map.w, G.map.h);

        ctx.strokeStyle = 'rgba(255,255,255,.035)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = 0; x <= G.map.w; x += 100) {
            ctx.moveTo(x, 0);
            ctx.lineTo(x, G.map.h);
        }
        for (let y = 0; y <= G.map.h; y += 100) {
            ctx.moveTo(0, y);
            ctx.lineTo(G.map.w, y);
        }
        ctx.stroke();
        ctx.restore();

        ctx.strokeStyle = 'rgba(143, 214, 148, 0.35)';
        ctx.lineWidth = 3;
        traceBoundaryPath(ctx, poly);
        ctx.stroke();
    } else {
        ctx.fillStyle = G.map.ground;
        ctx.fillRect(0, 0, G.map.w, G.map.h);
        ctx.strokeStyle = 'rgba(255,255,255,.035)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = 0; x <= G.map.w; x += 100) {
            ctx.moveTo(x, 0);
            ctx.lineTo(x, G.map.h);
        }
        for (let y = 0; y <= G.map.h; y += 100) {
            ctx.moveTo(0, y);
            ctx.lineTo(G.map.w, y);
        }
        ctx.stroke();

        ctx.strokeStyle = 'rgba(143, 214, 148, 0.25)';
        ctx.lineWidth = 3;
        ctx.strokeRect(0, 0, G.map.w, G.map.h);
    }

    for (const p of G.map.props)
        if (p.layer === 0 || p.layer === -1) drawMapProp(ctx, p);
    for (const p of G.map.props)
        if (p.layer === 1) drawMapProp(ctx, p);

    for (const a of G.allies)
        if (a.alive) drawTank(ctx, a);
    for (const b of G.bots)
        if (b.alive) drawTank(ctx, b);
    if (G.player && G.player.alive) drawTank(ctx, G.player);

    for (const p of G.map.props)
        if (p.layer === 2) drawMapProp(ctx, p);

    for (const b of G.bullets) {
        ctx.save();
        if (b.isFlame || b.isFreeze) {
            ctx.globalAlpha = b.isFlame ? 0.36 : 0.32;
            ctx.shadowBlur = 4;
        } else {
            ctx.shadowBlur = 14;
        }
        ctx.shadowColor = b.color;
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, TAU);
        ctx.fill();
        ctx.restore();
    }

    for (const beam of G.beams) {
        drawBeam(ctx, beam);
    }

    for (const p of G.particles) {
        const scale = p.alphaScale ?? 1;
        const alpha = clamp(p.life / p.maxLife, 0, 1) * scale;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = p.color;
        ctx.fillStyle = p.color;

        if (p.kind === 'ring') {
            ctx.lineWidth = Math.max(1.5, 4.5 * alpha);
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, TAU);
            ctx.stroke();
        } else if (p.kind === 'fadeCircle') {
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, TAU);
            ctx.fill();
        } else if (p.kind === 'plus') {
            const arm = p.size || 5.5;
            const thick = Math.max(1.8, arm * 0.44);
            ctx.fillRect(p.x - thick / 2, p.y - arm, thick, arm * 2);
            ctx.fillRect(p.x - arm, p.y - thick / 2, arm * 2, thick);
        } else {
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, TAU);
            ctx.fill();
        }
        ctx.restore();
    }
    ctx.globalAlpha = 1;

    if (G.state === 'playing') {
        drawAimIndicator(ctx);
    }

    ctx.restore();
}

function separateOverlappingTanks(tanks) {
    for (let iter = 0; iter < 3; iter++) {
        for (let i = 0; i < tanks.length; i++) {
            for (let j = i + 1; j < tanks.length; j++) {
                const a = tanks[i],
                    b = tanks[j];
                let dx = b.x - a.x,
                    dy = b.y - a.y;
                const d = Math.hypot(dx, dy);
                const min = (a.r || 24) + (b.r || 24) + 4;
                if (d < min) {
                    const nx = d > 0.001 ? dx / d : Math.cos(i + j);
                    const ny = d > 0.001 ? dy / d : Math.sin(i + j);
                    const push = (min - d) / 2;
                    a.x -= nx * push;
                    a.y -= ny * push;
                    b.x += nx * push;
                    b.y += ny * push;
                }
            }
        }
    }
}

/* ---------- Обновление ---------- */
function update(dt) {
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
    for (const b of G.bots) updateBot(b, dt);
    for (const a of G.allies) updateBot(a, dt);

    const all = allRaw.filter(t => t.alive && !t.dead);
    separateOverlappingTanks(all);

    for (const t of all) {
        resolveProps(t);
        clampToMap(t);
    }

    updateBullets(dt);
    updateBeams(dt);
    updateParticles(dt);

    const p = G.player;
    if (p) {
        const k = 1 - Math.exp(-10 * dt);
        G.cam.x += (p.x - W / 2 - G.cam.x) * k;
        G.cam.y += (p.y - H / 2 - G.cam.y) * k;
    }
    G.shake = Math.max(0, G.shake - 40 * dt);
}

function respawnTank(t, extraReserved = null) {
    const sp = resolveSpawnPoint(t.team, G.mode, null, t.r || 24, extraReserved, t);
    const fresh = makeTank(sp.x, sp.y, t.team, t.hullId, t.gunId);
    Object.assign(t, fresh);
    t.spawnTimer = 1.2;
    t.respawnTimer = 0;
}

/* ---------- Старт / Конец ---------- */
function startGame(mapXml, hullId, gunId, mode) {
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
        if (typeof resolveProps === 'function') resolveProps(t);
        if (typeof clampToMap === 'function') clampToMap(t);
    }

    G.cam.x = G.player.x - W / 2;
    G.cam.y = G.player.y - H / 2;
    G.state = 'playing';

    updateHUD();
    document.getElementById('menu').style.display = 'none';
    document.getElementById('overlay').style.display = 'none';
    document.getElementById('hud').style.display = 'block';
}

function endGame(win) {
    if (G.state !== 'playing') return;
    G.state = 'ended';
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

/* ---------- Цикл ---------- */
function gameLoop(ts) {
    const dt = Math.min(0.033, (ts - (gameLoop._last || ts)) / 1000);
    gameLoop._last = ts;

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