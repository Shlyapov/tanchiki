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
    scorePlayer: 0,
    scoreEnemy: 0,
    timeLeft: GAME_CONFIG.matchTime,
    mouseAim: false
};

const K = {};
const mouse = { x: innerWidth / 2, y: innerHeight / 2, down: false };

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

function resolveSpawnPoint(team, mode, fallbackSpawn = null) {
    if (mode === 'dm' && typeof findSpawnPoint === 'function') {
        const dmSpawn = findSpawnPoint(team, 'dm');
        if (dmSpawn && typeof dmSpawn.x === 'number' && typeof dmSpawn.y === 'number') {
            return dmSpawn;
        }
    }
    if (fallbackSpawn && typeof fallbackSpawn.x === 'number' && typeof fallbackSpawn.y === 'number') {
        return fallbackSpawn;
    }
    const candidates = (G.map && Array.isArray(G.map.spawns))
        ? G.map.spawns.filter(s => s.team === team)
        : [];
    if (candidates.length > 0) {
        return candidates[Math.floor(Math.random() * candidates.length)];
    }
    const mapW = (G.map && G.map.w) || 1200;
    const mapH = (G.map && G.map.h) || 1000;
    return {
        x: 120 + Math.random() * Math.max(100, mapW - 240),
        y: 120 + Math.random() * Math.max(100, mapH - 240)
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
    const myScore = G.scorePlayer || 0;
    const enScore = G.scoreEnemy || 0;

    setHudStatValue(['timeTxt', 'timerTxt'], 'ВРЕМЯ', `${mm}:${ss}`);
    setHudStatValue(['scoreTxt', 'scoresTxt'], 'СЧЕТ', `${myScore} : ${enScore}`);

    const aliveBots = G.bots.filter(b => b.alive && !b.dead).length;
    const aliveAllies = G.allies.filter(a => a.alive && !a.dead).length;
    const botTxt = document.getElementById('botTxt');
    if (botTxt) {
        botTxt.textContent = `врагов: ${aliveBots} / союзников: ${aliveAllies} · фрагов: ${G.kills || 0}`;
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

    // Единый лимит скорости поворота башни для мыши и клавиатуры
    const turretTurnRate = 2.5;
    if (G.mouseAim) {
        const worldMouse = screenToWorld(mouse.x, mouse.y);
        let desired = Math.atan2(worldMouse.y - p.y, worldMouse.x - p.x);

        const enemies = [...G.bots].filter(e => e && e.alive && !e.dead && e.spawnTimer <= 0);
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

        let delta = (desired - p.turretAngle) % TAU;
        if (delta > Math.PI) delta -= TAU;
        if (delta < -Math.PI) delta += TAU;
        const maxStep = turretTurnRate * dt;
        p.turretAngle += clamp(delta, -maxStep, maxStep);
    } else {
        if (K['KeyZ'] || K['Comma']) p.turretAngle -= turretTurnRate * dt;
        if (K['KeyX'] || K['Period']) p.turretAngle += turretTurnRate * dt;
        if (K['KeyC']) {
            let delta = (p.angle - p.turretAngle) % TAU;
            if (delta > Math.PI) delta -= TAU;
            if (delta < -Math.PI) delta += TAU;
            const maxStep = turretTurnRate * dt;
            p.turretAngle += clamp(delta, -maxStep, maxStep);
        }
    }

    if (K['Space'] || K['KeyF'] || mouse.down) fire(p);
}

function drawAimIndicator(c) {
    const p = G.player;
    if (!p || !p.alive || p.dead || p.spawnTimer > 0) return;

    const aim = getAimWorldPos();
    const muzzleX = p.x + Math.cos(p.turretAngle) * (p.hull.turretR * 0.4 + p.gun.barrel.len);
    const muzzleY = p.y + Math.sin(p.turretAngle) * (p.hull.turretR * 0.4 + p.gun.barrel.len);

    const enemies = [...G.bots].filter(t => t && t.alive && !t.dead && t.spawnTimer <= 0);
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

    c.save();
    c.globalAlpha = onEnemy ? 0.58 : 0.25;
    c.strokeStyle = onEnemy ? '#ffd28a' : '#dce6e0';
    c.lineWidth = onEnemy ? 2 : 1.5;

    c.setLineDash([5, 7]);
    c.beginPath();
    c.moveTo(muzzleX, muzzleY);
    c.lineTo(aim.x, aim.y);
    c.stroke();
    c.setLineDash([]);

    const r = onEnemy ? 12 : 7;
    c.beginPath();
    c.arc(aim.x, aim.y, r, 0, TAU);
    c.stroke();

    c.beginPath();
    c.moveTo(aim.x - r - 4, aim.y);
    c.lineTo(aim.x - r + 2, aim.y);
    c.moveTo(aim.x + r - 2, aim.y);
    c.lineTo(aim.x + r + 4, aim.y);
    c.moveTo(aim.x, aim.y - r - 4);
    c.lineTo(aim.x, aim.y - r + 2);
    c.moveTo(aim.x, aim.y + r - 2);
    c.lineTo(aim.x, aim.y + r + 4);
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
    if (!p || typeof p.draw !== 'function') return;
    if (!p.angle) {
        p.draw(c, p);
        return;
    }

    c.save();
    c.translate(p.x, p.y);
    c.rotate(p.angle);
    // Передаём копию с центром в (0, 0), чтобы draw(c, lp) рисовал ровно по центру
    p.draw(c, { ...p, x: 0, y: 0 });
    c.restore();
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
        ctx.shadowBlur = 14;
        ctx.shadowColor = b.color;
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, TAU);
        ctx.fill();
        ctx.shadowBlur = 0;
    }

    for (const beam of G.beams) {
        drawBeam(ctx, beam);
    }

    for (const p of G.particles) {
        ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, TAU);
        ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (G.state === 'playing') {
        drawAimIndicator(ctx);
    }

    ctx.restore();
}

/* ---------- Обновление ---------- */
function update(dt) {
    if (G.state !== 'playing') return;

    G.timeLeft = (G.timeLeft ?? GAME_CONFIG.matchTime) - dt;
    if (G.timeLeft <= 0) {
        G.timeLeft = 0;
        const won = (G.scorePlayer || 0) >= (G.scoreEnemy || 0);
        endGame(won);
        return;
    }

    const allRaw = [G.player, ...G.allies, ...G.bots].filter(Boolean);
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
                respawnTank(t);
            }
        }
        updateTankWeapons(t, dt);
    }

    updatePlayer(dt);
    for (const b of G.bots) updateBot(b, dt);
    for (const a of G.allies) updateBot(a, dt);

    const all = allRaw.filter(t => t.alive && !t.dead);

    for (let i = 0; i < all.length; i++) {
        for (let j = i + 1; j < all.length; j++) {
            const a = all[i],
                b = all[j];
            let dx = b.x - a.x,
                dy = b.y - a.y;
            const d = Math.hypot(dx, dy);
            const min = a.r + b.r;
            if (d < min && d > 0.001) {
                const push = (min - d) / 2;
                a.x -= dx / d * push;
                a.y -= dy / d * push;
                b.x += dx / d * push;
                b.y += dy / d * push;
            }
        }
    }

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

function respawnTank(t) {
    const sp = resolveSpawnPoint(t.team, G.mode);
    const fresh = makeTank(sp.x, sp.y, t.team, t.hullId, t.gunId);
    Object.assign(t, fresh);
    t.spawnTimer = 1.2;
    t.respawnTimer = 0;
}

/* ---------- Старт / Конец ---------- */
function startGame(mapXml, hullId, gunId, mode) {
    G.map = parseMap(mapXml);
    G.mode = mode;
    G.scorePlayer = 0;
    G.scoreEnemy = 0;
    G.timeLeft = GAME_CONFIG.matchTime;
    G.player = null;
    G.allies = [];
    G.bots = [];
    G.bullets = [];
    G.beams = [];
    G.particles = [];
    G.kills = 0;

    const pSpawn = resolveSpawnPoint('player', G.mode, G.map.spawns.find(s => s.team === 'player'));
    G.player = makeTank(pSpawn.x, pSpawn.y, 'player', hullId, gunId);

    const botHulls = ['wasp', 'hornet', 'hunter', 'viking', 'mammoth'];
    const botGuns = Object.keys(GUNS);

    for (const sp of G.map.spawns) {
        const h = botHulls[Math.floor(Math.random() * botHulls.length)];
        const g = botGuns[Math.floor(Math.random() * botGuns.length)];
        if (sp.team === 'bot') {
            const s = resolveSpawnPoint('bot', G.mode, sp);
            G.bots.push(makeTank(s.x, s.y, 'bot', h, g));
        }
        if (sp.team === 'ally') {
            const s = resolveSpawnPoint('ally', G.mode, sp);
            G.allies.push(makeTank(s.x, s.y, 'ally', h, g));
        }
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
    const myScore = G.scorePlayer || 0;
    const enScore = G.scoreEnemy || 0;
    document.getElementById('ovSub').textContent = `Счёт: ${myScore} : ${enScore} · Ваши фраги: ${G.kills}`;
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