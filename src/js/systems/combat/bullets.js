// Полёт снарядов: отскоки, попадания, урон и лучи.
import { G } from '../../state.js';
import { clamp } from '../../utils.js';
import { toLocalProp, propBlocksPoint, pointOutsideBoundary, applyProjectileHullImpact } from '../../physics.js';
import { canDamageTank } from './team.js';
import { damageTank, damageProp, splashDamage } from './damage.js';
import { spawnTurretHitParticles } from './particles.js';
import { playWorldSound, getHitSoundId } from './sounds.js';

export function applyBulletKnockback(t, b) {
    if (!t || !b || typeof t.vx !== 'number' || typeof t.vy !== 'number') return;

    if (b.isFreeze || b.isFlame || b.knockback === 0) return;

    const speed = Math.hypot(b.vx, b.vy) || 1;
    const dirX = b.vx / speed;
    const dirY = b.vy / speed;

    const baseForce = (typeof b.knockback === 'number')
        ? b.knockback * 0.55
        : (b.damage || 15) * 2.1;

    const impulse = clamp(baseForce, 20, 145);

    const perpX = -dirY;
    const perpY = dirX;
    const sideBias = ((t.hullTurnVel || 0) * 0.15) || 0.25;
    const hitX = typeof b.x === 'number' ? b.x : (t.x - dirX * 14 + perpX * sideBias * 14);
    const hitY = typeof b.y === 'number' ? b.y : (t.y - dirY * 14 + perpY * sideBias * 14);

    applyProjectileHullImpact(t, hitX, hitY, dirX * impulse, dirY * impulse, 1.2);
    t._knockbackTimer = 0.14;
}

export function applyRailKnockback(target, gun, cosA, sinA) {
    if (!target || typeof target.vx !== 'number' || typeof target.vy !== 'number') return;

    const dirX = (typeof cosA === 'number') ? cosA : Math.cos(target.turretAngle || 0);
    const dirY = (typeof sinA === 'number') ? sinA : Math.sin(target.turretAngle || 0);

    const baseForce = (gun && typeof gun.knockback === 'number')
        ? gun.knockback * 0.65
        : ((gun && gun.damage) ? gun.damage * 2.3 : 130);

    const impulse = clamp(baseForce, 32, 185);

    const perpX = -dirY;
    const perpY = dirX;
    const hitX = target.x - dirX * 16 + perpX * 8;
    const hitY = target.y - dirY * 16 + perpY * 8;

    applyProjectileHullImpact(target, hitX, hitY, dirX * impulse, dirY * impulse, 1.25);
    target._knockbackTimer = 0.17;
}

export function isBulletOutsideMap(b) {
    if (!G.map) return false;
    if (G.map.boundary && G.map.boundary.length >= 3) {
        return pointOutsideBoundary(b.x, b.y, G.map);
    }
    const w = G.map.w || 1200;
    const h = G.map.h || 1000;
    return b.x < -b.r || b.y < -b.r || b.x > w + b.r || b.y > h + b.r;
}

function rotateVec(vx, vy, ang) {
    if (!ang) return { x: vx, y: vy };
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    return {
        x: vx * cos - vy * sin,
        y: vx * sin + vy * cos
    };
}

function bounceSingleShape(b, shapeObj, originX, originY, angle) {
    if (shapeObj.shape === 'circle') {
        const r = shapeObj.r || ((shapeObj.w || 40) / 2);
        let nx = b.x - originX;
        let ny = b.y - originY;
        const len = Math.hypot(nx, ny) || 1;
        nx /= len;
        ny /= len;

        const minDist = r + b.r + 1;
        if (len < minDist) {
            b.x = originX + nx * minDist;
            b.y = originY + ny * minDist;
        }
        const dot = b.vx * nx + b.vy * ny;
        if (dot < 0) {
            b.vx -= 2 * dot * nx;
            b.vy -= 2 * dot * ny;
        }
        return;
    }

    const ang = angle || 0;
    const tempProp = { x: originX, y: originY, angle: ang };
    const hw = (shapeObj.w || 40) / 2;
    const hh = (shapeObj.h || 40) / 2;

    const locPos = toLocalProp(b.x, b.y, tempProp);
    const locVel = rotateVec(b.vx, b.vy, -ang);

    const cx = clamp(locPos.x, -hw, hw);
    const cy = clamp(locPos.y, -hh, hh);
    const dx = locPos.x - cx;
    const dy = locPos.y - cy;
    const dist = Math.hypot(dx, dy);

    let nx, ny;
    if (dist > 0.0001) {
        nx = dx / dist;
        ny = dy / dist;
        const push = (b.r + 1) - dist;
        if (push > 0) {
            locPos.x += nx * push;
            locPos.y += ny * push;
        }
    } else {
        const penX = hw - Math.abs(locPos.x);
        const penY = hh - Math.abs(locPos.y);
        if (penX < penY) {
            nx = locPos.x >= 0 ? 1 : -1;
            ny = 0;
            locPos.x = nx * (hw + b.r + 1);
        } else {
            nx = 0;
            ny = locPos.y >= 0 ? 1 : -1;
            locPos.y = ny * (hh + b.r + 1);
        }
    }

    const vn = locVel.x * nx + locVel.y * ny;
    if (vn < 0) {
        locVel.x -= 2 * vn * nx;
        locVel.y -= 2 * vn * ny;
    }

    const worldPos = rotateVec(locPos.x, locPos.y, ang);
    const worldVel = rotateVec(locVel.x, locVel.y, ang);
    b.x = originX + worldPos.x;
    b.y = originY + worldPos.y;
    b.vx = worldVel.x;
    b.vy = worldVel.y;
}

function bounceBulletOffProp(b, p) {
    b.bounces--;
    playWorldSound('ricochet_bounce', b.x, b.y, 1050);
    spawnTurretHitParticles(b, null, b.x, b.y, { isProp: true });

    if (p.shape === 'compound' && Array.isArray(p.parts) && p.parts.length > 0) {
        for (const part of p.parts) {
            const sub = {
                ...part,
                x: (p.x || 0) + (part.x || 0),
                y: (p.y || 0) + (part.y || 0),
                angle: (p.angle || 0) + (part.angle || 0)
            };
            if (propBlocksPoint(b.x, b.y, sub, b.r)) {
                bounceSingleShape(b, part, sub.x, sub.y, sub.angle);
                break;
            }
        }
    } else {
        bounceSingleShape(b, p, p.x || 0, p.y || 0, p.angle || 0);
    }
}

export function updateBullets(dt) {
    for (let i = G.bullets.length - 1; i >= 0; i--) {
        const b = G.bullets[i];
        const stepX = b.vx * dt;
        const stepY = b.vy * dt;
        b.x += stepX;
        b.y += stepY;
        b.life -= dt;

        const stepDist = Math.hypot(stepX, stepY);
        b._traveled = (b._traveled || 0) + stepDist;
        const inGrace = (b._graceDist || 0) > 0 && b._traveled <= b._graceDist;

        if (b.life <= 0) {
            G.bullets.splice(i, 1);
            continue;
        }

        if (b.isFlame || b.isFreeze) {
            if (b.maxRange && b._traveled >= b.maxRange) {
                G.bullets.splice(i, 1);
                continue;
            }
        }

        let dead = !inGrace && isBulletOutsideMap(b);
        if (dead) {
            spawnTurretHitParticles(b, null, b.x, b.y, { isProp: true });
        }

        if (!dead && !inGrace && G.map && Array.isArray(G.map.props)) {
            for (const p of G.map.props) {
                if (!p || !p.blocksBullets || p.isBorder) continue;

                const hit = propBlocksPoint(b.x, b.y, p, b.r);

                if (hit) {
                    if (b.bounces > 0) {
                        bounceBulletOffProp(b, p, dt);
                    } else {
                        damageProp(p, b.damage);
                        spawnTurretHitParticles(b, null, b.x, b.y, { isProp: true });
                        if (b.splash) splashDamage(b.x, b.y, b.splash, b.damage * 0.6, b.team, b.owner);
                        const hitId = getHitSoundId(b.owner?.gunId, b.owner?.gun);
                        if (hitId) playWorldSound(hitId, b.x, b.y, 1100);
                        dead = true;
                        break;
                    }
                }
            }
        }

                if (!dead) {
            const targets = [G.player, ...(G.allies || []), ...(G.bots || [])];
            for (const t of targets) {
                if (!t || !t.alive || t.dead || t.spawnTimer > 0) continue;
                // ЗАЩИТА ОТ САМОПОПАДАНИЯ: пуля не может задеть своего же владельца
                if (t === b.owner) continue; 

                const canDmg = canDamageTank(b, t);
                // Обычные пули не бьют союзников.
                if (!canDmg && !b.isFlame && !b.isFreeze) continue;

                if (Math.hypot(t.x - b.x, t.y - b.y) < t.r + b.r) {
                    
                    if (canDmg) {
                        // === ВРАГ ===
                        if (b.isFlame) {
                            t.heatProgress = Math.min(1, (t.heatProgress || 0) + 0.15);
                            t.freezeProgress = Math.max(0, (t.freezeProgress || 0) - 0.25); 
                            t._lastBurnAttacker = b.owner; // <--- ДОБАВИТЬ ВОТ ЭТУ СТРОКУ
                        } else if (b.isFreeze) {
                            t.freezeProgress = Math.min(1, (t.freezeProgress || 0) + 0.15);
                            t.heatProgress = Math.max(0, (t.heatProgress || 0) - 0.25); 
                        }

                        applyBulletKnockback(t, b);
                        damageTank(t, b.damage, b.owner);
                        if (b.splash) splashDamage(b.x, b.y, b.splash, b.damage * 0.6, b.team, b.owner);

                    } else {
                        // === СОЮЗНИК ===
                        // ТОЛЬКО снимаем эффект, НЕ добавляем свой
                        if (b.isFlame) {
                            t.freezeProgress = Math.max(0, (t.freezeProgress || 0) - 0.25); 
                        } else if (b.isFreeze) {
                            t.heatProgress = Math.max(0, (t.heatProgress || 0) - 0.25); 
                        }
                        // Урона союзнику нет
                    }

                    spawnTurretHitParticles(b, t, b.x, b.y, { isProp: false });
                    dead = true;
                    const hitId = getHitSoundId(b.owner?.gunId, b.owner?.gun);
                    if (hitId) playWorldSound(hitId, b.x, b.y, 1100);
                    break;
                }
            }
        }

        if (dead) G.bullets.splice(i, 1);
    }
}

export function updateBeams(dt) {
    for (let i = G.beams.length - 1; i >= 0; i--) {
        G.beams[i].life -= dt / 6;
        if (G.beams[i].life <= 0) G.beams.splice(i, 1);
    }
}
