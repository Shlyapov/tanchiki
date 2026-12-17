// Оценка угрозы для ИИ: сравнивает боевой потенциал бота и противников.
// Учитывает HP, корпус (броня/подвижность), орудие (урон/дальность/башню),
// дистанцию, линию видимости, статусы (горение/заморозка) и недавнюю атаку.
import { G } from '../../state.js';
import { clamp } from '../../utils.js';
import { isSameTeam } from './team.js';
import { hasMapLineOfSight } from './los.js';
import { hasLOS } from '../../physics.js';

const CACHE_INTERVAL_MS = 140;
const MIN_REFRESH_MS = 50;
const RECENT_ATTACK_SEC = 2.2;
const DANGER_THRESHOLD = 0.52;
const PRESSURE_THRESHOLD = 0.78;
const CLOSE_RADIUS = 165;

function nowSeconds() {
    return (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
}

export function estimateGunDps(g, t = null) {
    if (!g) return 8;

    if (g.isIsida) {
        let dps = typeof g.dps === 'number' ? g.dps : 46;
        if (t && typeof g.ammoMax === 'number' && g.ammoMax > 0) {
            const ammo = typeof t.ammo === 'number' ? t.ammo : g.ammoMax;
            if (t._ammoEmpty || ammo <= 0.01) dps *= 0.25;
            else if (ammo < (g.ammoDrain || 10) * 1.5) dps *= 0.65;
        }
        return dps;
    }

    if (g.isFlame || g.isFreeze) {
        const streamDps = 14 + (g.damage || 0.25) * 28;
        return g.isFlame ? streamDps * 1.08 : streamDps;
    }

    const pellets = Math.max(1, g.pellets || 1);
    const damage = (g.damage || 10) * pellets;
    const reload = Math.max(0.08, g.reload || 1);
    let dps = damage / reload;

    if (g.clipSize) {
        const cycle = Math.max(0.1, g.clipSize * reload + (g.clipReload || 2));
        dps = (g.clipSize * damage) / cycle;
    }
    if (g.isHitscan && g.chargeTime > 0) {
        dps = damage / Math.max(0.1, reload + g.chargeTime);
    }
    if (g.splash) dps *= 1.12;

    if (t && typeof g.ammoMax === 'number' && g.ammoMax > 0) {
        const ammo = typeof t.ammo === 'number' ? t.ammo : g.ammoMax;
        if (t._ammoEmpty || ammo <= 0.01) dps *= 0.15;
    }

    return Math.max(3, dps);
}

function getEffectiveRange(g) {
    if (!g) return 300;
    if (g.isIsida || g.isFlame || g.isFreeze) {
        return (g.range || 180) + 30;
    }
    return Math.min(g.range || 700, 1300) + 24;
}

function getStatusFactor(t) {
    let factor = 1;
    if ((t.freezeProgress || 0) > 0.05 || (t.slowTimer || 0) > 0) factor *= 0.74;
    if ((t.heatProgress || 0) > 0.05 || (t.burnTimer || 0) > 0) factor *= 0.88;
    return factor;
}

function getMobilityFactor(hull) {
    if (!hull) return 1;
    const speed = typeof hull.speed === 'number' ? hull.speed : 100;
    const turn = typeof hull.turnRate === 'number' ? hull.turnRate : 1.8;
    return clamp(0.85 + (speed / 130) * 0.1 + (turn / 2.2) * 0.08, 0.86, 1.14);
}

function getCombatPower(t) {
    const maxHp = t.maxHp || (t.hull && t.hull.hp) || 100;
    const hpRatio = clamp((t.hp || 0) / Math.max(1, maxHp), 0, 1);
    const dps = estimateGunDps(t.gun, t);
    const hull = t.hull || {};
    const hullMax = hull.hp || maxHp;

    // Здоровье, запас прочности корпуса, урон и подвижность — в одной оценке.
    const hpFactor = 0.32 + 0.68 * hpRatio;
    const dpsFactor = 0.55 + 0.45 * clamp(dps / 26, 0.35, 1.85);
    const hullFactor = 0.72 + 0.28 * clamp(hullMax / 180, 0.45, 1.85);
    const mobility = getMobilityFactor(hull);

    return hpFactor * dpsFactor * hullFactor * mobility * getStatusFactor(t);
}

function isEnemyOf(b, other) {
    return other && other !== b && other.alive && !other.dead && (other.spawnTimer || 0) <= 0 &&
        !isSameTeam(b, other);
}

function collectEnemies(b, focusEnemy) {
    const list = [];
    const seen = new Set();
    const add = (t) => {
        if (!isEnemyOf(b, t) || seen.has(t)) return;
        seen.add(t);
        list.push(t);
    };
    add(G.player);
    if (Array.isArray(G.allies)) for (const t of G.allies) add(t);
    if (Array.isArray(G.bots)) for (const t of G.bots) add(t);
    add(focusEnemy);
    return list;
}

export function evaluateBotDanger(b, focusEnemy = null, nowSec = nowSeconds()) {
    if (!b) {
        return {
            underDanger: false,
            score: 0,
            ownPower: 1,
            topThreat: 0,
            threatCount: 0,
            recentAttacker: null,
            topEnemy: null
        };
    }

    const ownPower = Math.max(0.25, getCombatPower(b));
    const enemies = collectEnemies(b, focusEnemy);
    const hasLosFn = typeof hasMapLineOfSight === 'function'
        ? hasMapLineOfSight
        : hasLOS;
    const recentAttacker = (b._lastAttacker && nowSec - (b._lastAttackedAt || 0) <= RECENT_ATTACK_SEC)
        ? b._lastAttacker
        : null;

    let topThreat = 0;
    let topEnemy = null;
    let threatSum = 0;
    let threatCount = 0;
    let topRatio = 0;

    for (const e of enemies) {
        const dx = e.x - b.x;
        const dy = e.y - b.y;
        const dist = Math.hypot(dx, dy);
        const isFocus = e === focusEnemy;
        const isRecentAttacker = e === recentAttacker;
        const enemyRange = getEffectiveRange(e.gun);

        // Далёкие противники не создают непосредственной угрозы, если только
        // это не цель боя или не тот, кто только что нас обстрелял.
        if (dist > enemyRange * 1.28 && !isFocus && !isRecentAttacker) continue;

        const los = hasLosFn(b.x, b.y, e.x, e.y);
        if (!los && dist > CLOSE_RADIUS && !isRecentAttacker && !isFocus) continue;

        const near = enemyRange * 0.55;
        const far = Math.max(near + 1, enemyRange * 1.18);
        let rangeFactor;
        if (dist <= near) {
            rangeFactor = 1;
        } else {
            rangeFactor = clamp(1 - ((dist - near) / (far - near)) * 0.72, 0.18, 1);
            if (dist > enemyRange * 1.2) rangeFactor *= 0.55;
        }
        if (isFocus) rangeFactor = Math.max(rangeFactor, 0.35);

        const losFactor = los ? 1 : (dist <= CLOSE_RADIUS ? 0.55 : 0.22);
        const enemyPower = getCombatPower(e);
        let threat = enemyPower * rangeFactor * losFactor;

        // Ближний бой: изида/огнемёт/фриз опаснее на своей дистанции.
        if ((e.gun && (e.gun.isIsida || e.gun.isFlame || e.gun.isFreeze)) && los && dist <= enemyRange + 45) {
            threat *= 1.12;
        }
        if (isRecentAttacker) {
            threat *= 1.35;
        }

        const ratio = threat / ownPower;
        if (ratio > topRatio) {
            topRatio = ratio;
            topThreat = threat;
            topEnemy = e;
        }
        if (threat > 0.05) {
            threatCount++;
            threatSum += threat;
        }
    }

    const pressure = threatSum / ownPower;
    const underDanger = topRatio >= DANGER_THRESHOLD || pressure >= PRESSURE_THRESHOLD;

    return {
        underDanger,
        score: topRatio,
        ownPower,
        topThreat,
        pressure,
        threatCount,
        recentAttacker,
        topEnemy
    };
}

export function getBotDanger(b, focusEnemy = null) {
    if (!b) return evaluateBotDanger(null);
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const cached = b._dangerCache;
    if (cached && typeof b._dangerCacheAt === 'number') {
        const elapsed = now - b._dangerCacheAt;
        if (elapsed < MIN_REFRESH_MS) return cached;
        if (!b._dangerDirty && elapsed < CACHE_INTERVAL_MS) return cached;
    }

    const result = evaluateBotDanger(b, focusEnemy, now * 0.001);
    b._dangerCache = result;
    b._dangerCacheAt = now;
    b._dangerDirty = false;
    b._underDanger = result.underDanger;
    return result;
}

export function isBotUnderDanger(b, focusEnemy = null) {
    return getBotDanger(b, focusEnemy).underDanger;
}
