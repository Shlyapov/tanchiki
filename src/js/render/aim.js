import { G, isDmMode, mouse } from '../state.js';
import { clamp, TAU } from '../utils.js';
import { sweepPropHit, pointOutsideBoundary } from '../physics.js';
import { buildRicochetPreview } from '../combat.js';
import { screenToWorld } from '../core/camera.js';
import { W, H } from '../core/viewport.js';
import { normAngle } from '../geometry.js';
import { getTankPalette } from '../tank.js';

// Отступ от края экрана, чтобы кружок/«мушки» целиком оставались в кадре.
const AIM_SCREEN_MARGIN = 30;

// Максимальная дистанция луча (mx,my)->(dx,dy), при которой точка ещё
// остаётся на экране. Учитывает поворот вида и зум, поэтому в режиме камеры
// по башне прицел упирается в границу кадра, а не в условный радиус.
function clampRayToScreen(mx, my, dx, dy, maxDist) {
    const z = (G.cam && G.cam.zoom) || 1;
    const a = (G.cam && G.cam.angle) || 0;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const cx = G.cam.x + (W / z) * 0.5;
    const cy = G.cam.y + (H / z) * 0.5;

    // Точка старта и направление в осях вида (R(angle) * вектор) — так же,
    // как рендерер поворачивает мир вокруг центра экрана.
    const rx = mx - cx;
    const ry = my - cy;
    const sx = rx * ca - ry * sa;
    const sy = rx * sa + ry * ca;
    const vx = dx * ca - dy * sa;
    const vy = dx * sa + dy * ca;

    const halfW = Math.max(0, W * 0.5 - AIM_SCREEN_MARGIN) / z;
    const halfH = Math.max(0, H * 0.5 - AIM_SCREEN_MARGIN) / z;

    let t = Math.max(0, maxDist);
    if (vx > 1e-6) t = Math.min(t, (halfW - sx) / vx);
    else if (vx < -1e-6) t = Math.min(t, (-halfW - sx) / vx);
    if (vy > 1e-6) t = Math.min(t, (halfH - sy) / vy);
    else if (vy < -1e-6) t = Math.min(t, (-halfH - sy) / vy);
    return Math.max(0, t);
}

// Мировая точка под курсором с компенсацией выноса камеры: камера в обычном
// режиме смещается к курсору, поэтому без компенсации цель под курсором
// уезжала бы вместе с камерой. Возвращаем точку так, будто камера стоит по
// центру танка (с учётом зума/поворота) — курсор не зависит от выноса камеры.
export function getMouseAimWorldPos() {
    const world = screenToWorld(mouse.x, mouse.y);
    const p = G.player;
    if (!p || !G.cam) return world;
    const z = G.cam.zoom || 1;
    const cx = G.cam.x + (W / z) * 0.5;
    const cy = G.cam.y + (H / z) * 0.5;
    return { x: world.x - (cx - p.x), y: world.y - (cy - p.y) };
}

// Мировая точка прицеливания: курсор мыши (если включён) или точка перед башней.
export function getAimWorldPos() {
    const p = G.player;
    if (!p || !G.map) return { x: 0, y: 0 };

    // Обычный режим с мышью: точка прицела — сам курсор.
    if (G.mouseAim && !(G.cam && G.cam.rotate)) {
        return screenToWorld(mouse.x, mouse.y);
    }

    // Центр башни
    const offX = p.hull.turretOffsetX || 0;
    const tx = p.x + Math.cos(p.angle) * offX;
    const ty = p.y + Math.sin(p.angle) * offX;

    const range = p.gun.range || 700;
    const muzzleDist = p.hull.turretR * 0.4 + p.gun.barrel.len;
    // В режиме вращающейся камеры курсор захвачен: точка прицела считается по
    // ЦЕЛЕВОМУ углу (куда мышь хочет довернуть башню), а линия ствола — по
    // текущему углу. Иначе ошибка наведения всегда была бы нулевой.
    const aimingAngle = (G.mouseAim && G.cam && G.cam.rotate)
        ? (typeof p._aimTargetAngle === 'number' ? p._aimTargetAngle : p.turretAngle)
        : p.turretAngle;

    const dirX = Math.cos(aimingAngle);
    const dirY = Math.sin(aimingAngle);
    // Линия начинается там же, где рождается снаряд (из дула), иначе за стеной,
    // прижатой к стволу, точка прицела стояла бы позади дула.
    const startX = tx + dirX * muzzleDist;
    const startY = ty + dirY * muzzleDist;
    const ray = traceRayToObstacle(
        startX, startY, dirX, dirY,
        Math.max(1, range - muzzleDist), 8, getShellRadius(p)
    );

    if (G.mouseAim && G.cam && G.cam.rotate) {
        // Маркер желаемого направления прижимаем к границе экрана (с учётом
        // поворота вида), чтобы он не уезжал за кадр при большой дальности.
        const dist = clampRayToScreen(startX, startY, dirX, dirY, ray.dist);
        return { x: startX + dirX * dist, y: startY + dirY * dist };
    }

    return { x: ray.x, y: ray.y };
}

// Ровно тот радиус, с которым снаряд создаётся в weapons.js.
function getShellRadius(player) {
    const gunR = player && player.gun && typeof player.gun.shellR === 'number' ? player.gun.shellR : 0;
    return gunR > 0 ? gunR : 4;
}

// Трассировка луча теми же отрезками-свипами, что проверяют настоящие пули.
// Точка на конце шага может быть уже за углом, поэтому проверяется весь отрезок.
function traceRayToObstacle(startX, startY, dirX, dirY, maxDist, step = 10, pad = 0) {
    const len = Math.max(0, maxDist);
    const props = (G.map && Array.isArray(G.map.props)) ? G.map.props : [];
    let traveled = 0;

    while (traveled < len - 1e-6) {
        const chunk = Math.min(step, len - traveled);
        const x1 = startX + dirX * traveled;
        const y1 = startY + dirY * traveled;
        const x2 = startX + dirX * (traveled + chunk);
        const y2 = startY + dirY * (traveled + chunk);

        if (pointOutsideBoundary(x2, y2, G.map)) {
            return { x: x2, y: y2, dist: traveled + chunk, hit: true };
        }

        let bestT = Infinity;
        for (const p of props) {
            if (!p || !p.blocksBullets || p.isBorder) continue;
            const t = sweepPropHit(x1, y1, x2, y2, p, pad);
            if (t !== null && t < bestT) bestT = t;
        }

        if (bestT < Infinity) {
            const dist = traveled + chunk * bestT;
            return {
                x: startX + dirX * dist,
                y: startY + dirY * dist,
                dist,
                hit: true
            };
        }

        traveled += chunk;
    }

    return {
        x: startX + dirX * len,
        y: startY + dirY * len,
        dist: len,
        hit: false
    };
}

// Прицельная линия, рикошетная траектория и кружок прицела.
export function drawAimIndicator(c, dt = 1 / 60) {
    const p = G.player;
    if (!p || !p.alive || p.dead || p.spawnTimer > 0) return;

    const rotating = Boolean(G.mouseAim && G.cam && G.cam.rotate);
    const rotatedView = Boolean(G.cam && G.cam.rotate);

    // Центр башни
    const offX = p.hull.turretOffsetX || 0;
    const tx = p.x + Math.cos(p.angle) * offX;
    const ty = p.y + Math.sin(p.angle) * offX;

    // Две разные точки: куда мышь ХОЧЕТ целиться (aim) и куда реально смотрит
    // ствол (ray по p.turretAngle). Пока башня доворачивается, индикатор
    // показывает обе, а не «прилипает» к курсору.
    const aim = getAimWorldPos();
    const muzzleX = tx + Math.cos(p.turretAngle) * (p.hull.turretR * 0.4 + p.gun.barrel.len);
    const muzzleY = ty + Math.sin(p.turretAngle) * (p.hull.turretR * 0.4 + p.gun.barrel.len);

    const aimDirPos = (G.mouseAim && !(G.cam && G.cam.rotate))
        ? getMouseAimWorldPos()
        : aim;
    const desiredAngle = rotating
        ? (typeof p._aimTargetAngle === 'number' ? p._aimTargetAngle : p.turretAngle)
        : (G.mouseAim ? Math.atan2(aimDirPos.y - ty, aimDirPos.x - tx) : p.turretAngle);

    const angleError = Math.abs(normAngle(desiredAngle - p.turretAngle));
    const maxSpreadAngle = 1.0;
    const alignment = clamp(1 - angleError / maxSpreadAngle, 0, 1);
    const isAligned = angleError <= 0.1;

    const aimDist = Math.max(40, Math.hypot(aim.x - tx, aim.y - ty));
    const turretDirX = Math.cos(p.turretAngle);
    const turretDirY = Math.sin(p.turretAngle);
    const shellRadius = getShellRadius(p);
    const muzzleDist = p.hull.turretR * 0.4 + p.gun.barrel.len;

    // Линия блокируется геометрией, но её длина интерполируется плавно.
    // Радиус снаряда учитывается так же, как в реальной коллизии пуль.
    // В режиме вращающейся камеры линия ствола упирается в границу экрана,
    // иначе кружок фактического направления уезжает за кадр.
    const lineMaxDist = rotatedView
        ? clampRayToScreen(muzzleX, muzzleY, turretDirX, turretDirY, Math.max(1, (p.gun.range || 700) - muzzleDist))
        : Math.max(1, aimDist - muzzleDist);
    const blockedRay = traceRayToObstacle(
        muzzleX, muzzleY, turretDirX, turretDirY,
        lineMaxDist, 4, shellRadius
    );
    if (typeof p._aimLineLen !== 'number') {
        p._aimLineLen = blockedRay.dist;
    }
    const smoothFactor = 1 - Math.exp(-18 * clamp(dt, 0.001, 0.005));
    p._aimLineLen += (blockedRay.dist - p._aimLineLen) * smoothFactor;
    // Сглаживание не должно «обещать» свободный путь: при доводке в стену
    // линия не может быть длиннее реального упора.
    if (p._aimLineLen > blockedRay.dist) p._aimLineLen = blockedRay.dist;

    const turretLineX = muzzleX + turretDirX * p._aimLineLen;
    const turretLineY = muzzleY + turretDirY * p._aimLineLen;

    const targetPool = isDmMode()
        ? [...(G.bots || []), ...(G.allies || [])]
        : [...(G.bots || [])];
    const enemies = targetPool.filter(t => t && t.alive && !t.dead && t.spawnTimer <= 0);

    // Попадание считаем только по фактической линии огня: если курсор уже на
    // враге, а башня ещё не довернулась, прицел красным не становится.
    let onEnemy = false;
    {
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

    // Отдельно: попадает ли под маркер желаемого направления (под курсор).
    const targetOnEnemy = Boolean(G.mouseAim)
        && enemies.some(e => Math.hypot(e.x - aim.x, e.y - aim.y) <= e.r + 14);
    const pal = getTankPalette(p);
    const statusColor = isAligned
        ? (onEnemy ? '#ff2e2e' : pal.teamTag)
        : (alignment > 0.55 ? '#ffd467' : '#ffa76d');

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

    /* Прицел рикошета на 2 отскока
    const isRicochet = p.gunId === 'ricochet' || Boolean(p.gun && p.gun.bounces > 0);
    if (isRicochet) {
        const totalRange = p.gun && p.gun.range ? p.gun.range : 600;
        // Та же геометрия отскока и тот же радиус, что у настоящих пуль.
        const bounces = buildRicochetPreview(muzzleX, muzzleY, turretDirX, turretDirY, totalRange, 2, shellRadius);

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
            c.moveTo(seg.x2, seg.y2);
            c.lineTo(seg.x3, seg.y3);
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
    }*/

    // Пунктир от фактического направления ствола к желаемому (курсору/мыши).
    const splitDist = Math.hypot(aim.x - turretLineX, aim.y - turretLineY);
    if (G.mouseAim && splitDist > 4) {
        c.globalAlpha = 0.2;
        c.strokeStyle = '#ffffff';
        c.lineWidth = 1.2;
        c.setLineDash([4, 6]);
        c.beginPath();
        c.moveTo(turretLineX, turretLineY);
        c.lineTo(aim.x, aim.y);
        c.stroke();
        c.setLineDash([]);
    }

    // Маркер желаемого направления (куда ведёт мышь). Когда башня уже
    // довернулась, он совпадает со стволом и не рисуется.
    if (G.mouseAim && !isAligned) {
        const baseR = targetOnEnemy ? 13 : 9;
        const outerR = baseR + 6 + (1 - alignment) * 14;

        c.globalAlpha = 0.55;
        c.strokeStyle = targetOnEnemy ? '#ff5a5a' : '#ffad3a';
        c.lineWidth = 1.8;

        if (alignment > 0.02) {
            const startA = -Math.PI / 2;
            const sweep = TAU * alignment;
            c.beginPath();
            c.arc(aim.x, aim.y, outerR, startA, startA + sweep);
            c.stroke();
        }

        c.globalAlpha = targetOnEnemy ? 0.6 : 0.42;
        c.lineWidth = targetOnEnemy ? 2 : 1.5;
        c.beginPath();
        c.arc(aim.x, aim.y, baseR, 0, TAU);
        c.stroke();

        // Небольшой крестик в центре маркера.
        c.beginPath();
        c.moveTo(aim.x - 5, aim.y);
        c.lineTo(aim.x + 5, aim.y);
        c.moveTo(aim.x, aim.y - 5);
        c.lineTo(aim.x, aim.y + 5);
        c.stroke();
    }

    // «Мушки» на фактическом направлении ствола — куда реально уйдёт снаряд.
    const actualR = isAligned ? 9 : 6;
    const tickOuter = actualR + 4;
    const tickInner = actualR + 1;
    c.globalAlpha = isAligned ? 0.85 : 0.6;
    c.strokeStyle = statusColor;
    c.lineWidth = isAligned ? 2 : 1.4;
    c.beginPath();
    c.moveTo(turretLineX - tickOuter, turretLineY);
    c.lineTo(turretLineX - tickInner, turretLineY);
    c.moveTo(turretLineX + tickInner, turretLineY);
    c.lineTo(turretLineX + tickOuter, turretLineY);
    c.moveTo(turretLineX, turretLineY - tickOuter);
    c.lineTo(turretLineX, turretLineY - tickInner);
    c.moveTo(turretLineX, turretLineY + tickInner);
    c.lineTo(turretLineX, turretLineY + tickOuter);
    c.stroke();

    // Кружок вокруг фактического направления.
    c.globalAlpha = isAligned ? 0.85 : 0.5;
    c.beginPath();
    c.arc(turretLineX, turretLineY, actualR, 0, TAU);
    c.stroke();

    c.restore();
}
