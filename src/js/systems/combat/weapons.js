// Стрельба: перезарядка, потоки огня/фриза, рельса.
import { G, K, mouse, isFreeForAll } from '../../state.js';
import { clamp } from '../../utils.js';
import { soundManager } from '../../audio/soundManager.js';
import { applyGunRecoil, propBlocksPoint } from '../../physics.js';
import { canDamageTank } from './team.js';
import { lineIntersectsSegmentProps } from './los.js';
import { damageTank } from './damage.js';
import { applyRailKnockback } from './bullets.js';
import { spawnPenetrationSparks, spawnMuzzleFlash } from './particles.js';
import { playWorldSound, getShotSoundId, getWorldVolumeScale } from './sounds.js';
import { updateIsida } from './isida.js';
import { stopTankStreamLoops } from './streams.js';
import { isAmmoGun, canAmmoFire, consumeAmmoShot, updateAmmo } from './ammo.js';

export function updateTankWeapons(t, dt) {
    if (!t || !t.alive || t.dead || t.spawnTimer > 0) {
        if (t) {
            stopTankStreamLoops(t);
            t.chargeTime = 0;
            t.chargeDuration = 0;
            t.isCharging = false;
            t._isidaFiring = false;
            t._isidaLockedTarget = null;
            t._isidaLockedKind = null;
            t._isidaIdleOrb = null;
            t._isidaVisual = null;
            t._ammoTrigger = false;
        }
        return;
    }

    if (typeof t._streamFireTimer === 'number' && t._streamFireTimer > 0) {
        t._streamFireTimer = Math.max(0, t._streamFireTimer - dt);
    }

    const g = t.gun;
    const ammoGun = isAmmoGun(g);
    t.cooldown = Math.max(0, (t.cooldown || 0) - dt);

    // Обойма (clipSize) — отдельный механизм; если у орудия задан ammoMax,
    // приоритет у расходуемого боезапаса.
    if (g && g.clipSize && !ammoGun) {
        if (t.clipReloadTimer > 0) {
            t.clipReloadTimer = Math.max(0, t.clipReloadTimer - dt);
            if (t.clipReloadTimer <= 0) {
                t.ammo = g.clipSize;
                t.cooldown = 0;
            }
        } else if (t.ammo <= 0) {
            t.ammo = g.clipSize;
        }
    }

    // Орудия с запасом (ammoMax): пока курок нажат, запас тратится во времени;
    // без стрельбы он медленно восстанавливается независимо от типа орудия.
    let ammoActive = false;
    if (ammoGun) {
        const wantsFire = Boolean(t._ammoTrigger);
        t._ammoTrigger = false;
        ammoActive = updateAmmo(t, dt, wantsFire);
    }

    if (g && (g.isFreeze || g.isFlame || g.id === 'freeze' || g.id === 'firebird')) {
        if (!t._uid) {
            t._uid = `${t.team || 't'}_${Math.random().toString(36).slice(2, 8)}`;
        }
        const baseLoopId = (g.isFreeze || g.id === 'freeze') ? 'freeze_loop' : 'flame_loop';
        const loopKey = `${baseLoopId}_${t._uid}`;
        const firingNow = (t === G.player)
            ? Boolean(K['Space'] || K['KeyF'] || (mouse && mouse.down))
            : Boolean((t._streamFireTimer || 0) > 0);
        const loopActive = ammoGun ? (firingNow && ammoActive) : firingNow;

        if (loopActive) {
            const rawVol = getWorldVolumeScale(t.x, t.y, 900);
            const z = (G && G.cam && typeof G.cam.zoom === 'number' && G.cam.zoom > 0) ? G.cam.zoom : 1;
            const zoomFactor = clamp(Math.pow(z, 1.2) * 0.75, 0.18, 1.25);
            const vol = (t === G.player) ? Math.max(0.08 * zoomFactor, rawVol) : rawVol;
            if (vol > 0) {
                soundManager.playLoop(loopKey, { soundId: baseLoopId, volumeScale: vol });
            } else {
                soundManager.stopLoop(loopKey);
            }
        } else {
            soundManager.stopLoop(loopKey);
        }
    }

    if (g && g.isIsida) {
        updateIsida(t, dt, ammoGun ? ammoActive : null);
        return;
    }

    if (t.isCharging) {
        t.chargeTime = Math.min(t.chargeDuration || 0.45, (t.chargeTime || 0) + dt);
        
        }

        if (t.chargeTime >= (t.chargeDuration || 0.45)) {
            t.isCharging = false;
            t.chargeTime = 0;
            t.chargeDuration = 0;
            t.cooldown = g.reload;
            fireRailgunBeam(t);
        }
    }

export function fire(t) {
    if (!t || !t.alive || t.dead || t.spawnTimer > 0) return;
    const g = t.gun;
    const ammoGun = isAmmoGun(g);
    if (ammoGun) {
        t._ammoTrigger = true;
        if (!canAmmoFire(t)) return;
    }
    if (g.isIsida) {
        t._isidaFiring = true;
        return;
    }

    const usesClip = !ammoGun && !!g.clipSize;
    if (usesClip && (t.clipReloadTimer || 0) > 0) return;
    if (t.cooldown > 0 || t.isCharging) return;

    if (ammoGun && !consumeAmmoShot(t)) return;

    if (usesClip) {
        if (typeof t.ammo !== 'number') t.ammo = g.clipSize;
        t.ammo -= 1;
        if (t.ammo <= 0) {
            t.ammo = 0;
            t.clipReloadTimer = g.clipReload || 2.2;
            t.cooldown = t.clipReloadTimer;
        } else {
            t.cooldown = g.reload;
        }
    } else {
        t.cooldown = g.reload;
    }

    if (g.isFlame || g.isFreeze) {
        t._streamFireTimer = 0.14;
    }

    if (g.isHitscan && (g.chargeTime || 0) > 0) {
        t.isCharging = true;
        t.chargeTime = 0;
        t.chargeDuration = g.chargeTime;
        if (typeof playWorldSound === 'function') {
            playWorldSound('railgun_shot', t.x, t.y, 1500);
        }
        return;
    }

    if (g.recoil > 0) {
        const force = g.recoil * 10.0;
        applyGunRecoil(t, t.turretAngle, force, 0.85);
    }

    if (!g.isFreeze && !g.isFlame) {
        const shotId = getShotSoundId(t.gunId || (g && g.id), g);
        playWorldSound(shotId, t.x, t.y, 1500);
    }

    if (g.isHitscan) {
        fireRailgunBeam(t);
        return;
    }

    const offX = t.hull.turretOffsetX || 0;
    const tx = t.x + Math.cos(t.angle) * offX;
    const ty = t.y + Math.sin(t.angle) * offX;

    const dirX = Math.cos(t.turretAngle);
    const dirY = Math.sin(t.turretAngle);
    const perpX = -dirY;
    const perpY = dirX;

    const muzzles = (g.muzzles && g.muzzles.length)
        ? g.muzzles
        : [{ x: 0, y: 0 }];

    const baseDist = t.hull.turretR * 0.4 + (g.barrel.len || 0);

    let activeIndices;
    if (g.alternateMuzzles && muzzles.length > 1) {
        const idx = (t._nextMuzzleIndex || 0) % muzzles.length;
        t._nextMuzzleIndex = idx + 1;
        activeIndices = [idx];
    } else {
        activeIndices = muzzles.map((_, i) => i);
    }

    const pellets = g.pellets || 1;
    const baseSpeed = g.speed || 500;
    const maxRange = g.range || 500;

    const spawnRadius = g.shellR || 4;
    const hasMapProps = G.map && Array.isArray(G.map.props);
    const pointBlocked = (px, py) => {
        if (!hasMapProps) return false;
        for (const p of G.map.props) {
            if (!p || !p.blocksBullets || p.isBorder) continue;
            if (propBlocksPoint(px, py, p, spawnRadius)) return true;
        }
        return false;
    };

    for (const mi of activeIndices) {
        const mz = muzzles[mi];
        const muzzleDist = baseDist + (mz.x || 0);
        const mx = tx + dirX * muzzleDist + perpX * (mz.y || 0);
        const my = ty + dirY * muzzleDist + perpY * (mz.y || 0);

        spawnMuzzleFlash(t, mx, my, g);

        // Если дуло утонуло в препятствии, отодвигаем точку вылета назад к башне
        let spawnX = mx;
        let spawnY = my;
        if (pointBlocked(mx, my)) {
            const steps = Math.max(1, Math.ceil(muzzleDist / 4));
            spawnX = tx + perpX * (mz.y || 0);
            spawnY = ty + perpY * (mz.y || 0);
            for (let i = 1; i <= steps; i++) {
                const px = tx + dirX * (muzzleDist * i / steps) + perpX * (mz.y || 0);
                const py = ty + dirY * (muzzleDist * i / steps) + perpY * (mz.y || 0);
                if (pointBlocked(px, py)) break;
                spawnX = px;
                spawnY = py;
            }
        }

        for (let i = 0; i < pellets; i++) {
            const a = t.turretAngle + (Math.random() - 0.5) * 2 * (g.spread || 0);
            const spd = pellets > 1 ? baseSpeed * (0.9 + Math.random() * 0.2) : baseSpeed;
            const life = Math.max(0.08, maxRange / Math.max(1, spd));
            G.bullets.push({
                x: spawnX,
                y: spawnY,
                vx: Math.cos(a) * spd,
                vy: Math.sin(a) * spd,
                r: g.shellR || 4,
                gunId: t.gunId,
                damage: g.damage,
                splash: g.splash || 0,
                team: t.team,
                color: g.color,
                life,
                maxRange,
                _traveled: 0,
                _graceDist: 28,
                bounces: g.bounces || 0,
                isFreeze: g.isFreeze,
                isFlame: g.isFlame,
                owner: t
            });
        }
    }
}

export function fireRailgunBeam(t) {    
    const g = t.gun;
    let endDist = g.range;
    const cosA = Math.cos(t.turretAngle);
    const sinA = Math.sin(t.turretAngle);

    const offX = t.hull.turretOffsetX || 0;
    const tx = t.x + Math.cos(t.angle) * offX;
    const ty = t.y + Math.sin(t.angle) * offX;

    // СМЕЩАЕМ НАЧАЛО ЛУЧА К КОНЦУ СТВОЛА
    const barrelLen = g.barrel.len || 0;
    const muzzleDist = t.hull.turretR * 0.4 + barrelLen;
    const mx = tx + cosA * muzzleDist;
    const my = ty + sinA * muzzleDist;

    const props = (G.map && Array.isArray(G.map.props)) ? G.map.props : [];
    // Луч останавливается на первом препятствии, которое блокирует снаряды.
    for (let d = 12; d <= g.range; d += 8) {
        const px = mx + cosA * d;
        const py = my + sinA * d;
        let blocked = false;
        for (const p of props) {
            if (!p || !p.blocksBullets || p.isBorder) continue;
            if (propBlocksPoint(px, py, p)) {
                blocked = true;
                break;
            }
        }
        if (blocked) {
            endDist = d;
            break;
        }
    }

    const targetX = mx + cosA * endDist; // <--- ТЕПЕРЬ ОТ MX
    const targetY = my + sinA * endDist; // <--- ТЕПЕРЬ ОТ MY
    G.beams.push({ x1: mx, y1: my, x2: targetX, y2: targetY, life: 0.16, color: g.color }); // <--- tx, ty

    if (g.recoil > 0) {
        const force = g.recoil * 10.0;
        applyGunRecoil(t, t.turretAngle, force, 1.0);
    }

    const targets = isFreeForAll()
        ? [G.player, ...(G.bots || []), ...(G.allies || [])].filter(x => x && x !== t)
        : ((t.team === 'bot') ? [G.player, ...(G.allies || [])] : (G.bots || []));

    const hits = [];
    for (const target of targets) {
        if (!canDamageTank(t, target)) continue;
        const dx = target.x - tx, // <--- tx
            dy = target.y - ty;   // <--- ty
        const dot = dx * cosA + dy * sinA;
        if (dot > 0 && dot <= endDist + target.r) {
            const perp = Math.abs(-dx * sinA + dy * cosA);
            if (perp < target.r + 5 && !lineIntersectsSegmentProps(tx, ty, target.x, target.y, props)) { // <--- tx, ty
                hits.push({ target, dot });
            }
        }
    }

    hits.sort((a, b) => a.dot - b.dot);
    for (const { target } of hits) {
        applyRailKnockback(target, g, cosA, sinA);
        damageTank(target, g.damage, t);
        spawnPenetrationSparks(target.x, target.y, g.color, cosA, sinA, 12);
    }
}
