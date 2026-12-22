// Нанесение урона, лечение, брызговой урон и статусы (горение/заморозка).
import { GAME_CONFIG } from '../../config.js';
import { G, isFreeForAll } from '../../state.js';
import { isSameTeam, canSplashDamageTank } from './team.js';
import { stopTankStreamLoops } from './streams.js';
import { playWorldSound } from './sounds.js';
import { explode, spawnHealPlus, spawnSolidCircle } from './particles.js';
import { getCameraShakeScale } from '../../core/camera.js';


// Есть ли на танке активный эффект горения/заморозки.
export function hasStatusEffects(t) {
    if (!t) return false;
    return (t.heatProgress || 0) > 0.02 || (t.freezeProgress || 0) > 0.02;
}

// Нужна ли цели помощь: неполное здоровье или висящие эффекты.
// Единый порог для луча Изиды и для ИИ ботов.
export function needsHealing(t, init = null) {
    if (!t) return false;
    if (init === G.player) return true;
    const maxHp = t.maxHp || 100;
    if (t.hp < maxHp) return true;
    return hasStatusEffects(t);
}

export function healTank(t, amount, fromVampirism = false) {
    if (!t || !t.alive || t.dead || t.spawnTimer > 0 || amount <= 0) return;
    const before = t.hp;
    t.hp = Math.min(t.maxHp, t.hp + amount);
    if (t.hp > before) {
        const chance = fromVampirism ? 0.25 : 0.2;
        if (Math.random() < chance) {
            if (fromVampirism || (t.gun && t.gun.isIsida)) {
                spawnHealPlus(t);
            } else {
                G.particles.push({
                    kind: 'dot',
                    x: t.x + (Math.random() - 0.5) * t.r,
                    y: t.y + (Math.random() - 0.5) * t.r,
                    vx: (Math.random() - 0.5) * 30,
                    vy: -25 - Math.random() * 25,
                    life: 0.32,
                    maxLife: 0.32,
                    color: '#7cf59b',
                    size: 2.5
                });
            }
        }
    }
}

export function damageTank(t, amount, attacker = null, allowSelf = false) {
    if (!t || !t.alive || t.dead || t.spawnTimer > 0) return;
    if (typeof amount !== 'number' || Number.isNaN(amount)) return;
    if (attacker && isSameTeam(attacker, t) && !(allowSelf && attacker === t)) return;
    t._dangerDirty = true;
    if (attacker && attacker !== t) {
        t._lastAttacker = attacker;
        t._lastAttackedAt = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
    }
    t.hp -= amount;
    if (t.hp <= 0) {
        stopTankStreamLoops(t);
        playWorldSound('tank_explode', t.x, t.y, 1550);
        t.hp = 0;
        t.dead = true;
        t.deathTimer = 0.25;
        t.respawnTimer = GAME_CONFIG.respawnTime || 4.0;
        t.isCharging = false;
        t.chargeTime = 0;
        t._isidaFiring = false;
        t._isidaLockedTarget = null;
        t._isidaLockedKind = null;
        t._isidaIdleOrb = null;

        spawnSolidCircle(t.x, t.y, '#000000', 10, 50, 1.0);
        spawnSolidCircle(t.x, t.y, '#000000', 20, 75, 1.5);
        explode(t.x, t.y, '#ff9a3c', 16, 320, false);
        //explode(t.x, t.y, '#ffe08a', 32, 180, false);
        const shakeScale = getCameraShakeScale(t.x, t.y, 650);
        if (shakeScale > 0.01) {
            G.shake = Math.min(24, Math.max(G.shake, 16 * shakeScale));
        }

        // ЛИЧНАЯ СТАТИСТИКА (Всегда считаем)
        if (t === G.player) {
            G.deaths = (G.deaths || 0) + 1;
        } else if (attacker === G.player) {
            G.kills = (G.kills || 0) + 1;
        } else if (attacker) {
            // Фраги ботов: нужны для условия победы и итогов в DM.
            G.botKills = (G.botKills || 0) + 1;
        }

        // КОМАНДНЫЙ СЧЕТ ИГРЫ (Для TDM и DM)
        if (isFreeForAll()) {
            if (t === G.player) {
                G.scoreEnemy = (G.scoreEnemy || 0) + 1;
            } else {
                G.scorePlayer = (G.scorePlayer || 0) + 1;
            }
        } else {
            const isEnemyKilled = (t.team === 'bot');
            if (isEnemyKilled) {
                G.scorePlayer = (G.scorePlayer || 0) + 1;
            } else {
                G.scoreEnemy = (G.scoreEnemy || 0) + 1;
            }
        }
    }
}

export function damageProp(p, amount) {
    if (!p.maxHp) return;
    p.hp -= amount;
    if (p.hp <= 0) {
        explode(p.x, p.y, '#c99a52', 18, 220, false);
        G.map.props.splice(G.map.props.indexOf(p), 1);
    }
}

export function splashDamage(x, y, radius, damage, team, owner = null, exclude = null) {
    const targets = [G.player, ...(G.allies || []), ...(G.bots || [])];
    for (const t of targets) {
        // Прямое попадание уже нанесло урон — по этой цели splash не суммируем.
        if (t === exclude) continue;
        if (!canSplashDamageTank(team, owner, t)) continue;

        // Расстояние до корпуса цели, а не до её центра.
        const distToHull = Math.max(0, Math.hypot(t.x - x, t.y - y) - (t.r || 0));
        if (distToHull >= radius) continue;

        const falloff = Math.max(0.01, 1 - distToHull / Math.max(1, radius));
        damageTank(t, damage * falloff, (owner && t === owner) ? null : owner);
    }
    explode(x, y, '#ffb03a', 14, 200, true);
}

export function updateTankStatuses(dt) {
    const allTanks = [G.player, ...(G.allies || []), ...(G.bots || [])].filter(t => t && t.alive && !t.dead);

    for (const t of allTanks) {
        // Плавное затухание эффектов (около 2.5 секунд до полного исчезновения)
        if (t.heatProgress > 0) t.heatProgress = Math.max(0, t.heatProgress - dt * 0.1);
        if (t.freezeProgress > 0) t.freezeProgress = Math.max(0, t.freezeProgress - dt * 0.1);

        // Синхронизация со старыми таймерами (чтобы физика и боты работали как раньше)
        t.slowTimer = t.freezeProgress > 0.05 ? t.freezeProgress * 2.5 : 0;
        t.burnTimer = t.heatProgress > 0.05 ? t.heatProgress * 2.5 : 0;

        // Наносим урон от горения
        if (t.heatProgress > 0.05) {
            damageTank(t, 30 * t.heatProgress * dt, t._lastBurnAttacker);
            
            // Частицы огня
            if (Math.random() < 0.4 * t.heatProgress) {
                G.particles.push({
                    kind: 'flame',
                    x: t.x + (Math.random() - 0.5) * t.r * 1.5,
                    y: t.y + (Math.random() - 0.5) * t.r * 1.5,
                    vx: (Math.random() - 0.5) * 15, vy: -40 - Math.random() * 20,
                    life: 0.4 + Math.random() * 0.3, maxLife: 0.7,
                    color: Math.random() < 0.5 ? '#ff5500' : '#ffcc00',
                    size: 3 + Math.random() * 4
                });
            }
        }
        
        // Частицы льда
        if (t.freezeProgress > 0.05 && Math.random() < 0.3 * t.freezeProgress) {
            G.particles.push({
                kind: 'fadeCircle',
                x: t.x + (Math.random() - 0.5) * t.r * 2,
                y: t.y + (Math.random() - 0.5) * t.r * 2,
                vx: (Math.random() - 0.5) * 10, vy: (Math.random() - 0.5) * 10,
                life: 0.5, maxLife: 0.5, color: '#aaddff', size: 2
            });
        }
    }
}
