// Полёт снарядов: отскоки, попадания, урон и лучи.
import { G } from '../../state.js';
import { clamp } from '../../utils.js';
import { toLocalProp, propBlocksPoint, sweepPropHit, pointOutsideBoundary, applyProjectileHullImpact } from '../../physics.js';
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
    if (dist <= 0.0001) {
        // Внутри прямоугольника — выталкиваем по ближайшей грани.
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
    } else if (Math.abs(locPos.x) > hw && Math.abs(locPos.y) > hh) {
        // Угол: попаданием считается весь расширенный прямоугольник (так же,
        // как в sweepPropHit), поэтому выталкиваем за его пределы, иначе
        // снаряд остаётся на кромке и «залипает», отражаясь каждый кадр.
        nx = dx / dist;
        ny = dy / dist;
        locPos.x = (locPos.x >= 0 ? 1 : -1) * (hw + b.r + 2);
        locPos.y = (locPos.y >= 0 ? 1 : -1) * (hh + b.r + 2);
    } else {
        // Грань: нормаль от ближайшей точки прямоугольника.
        nx = dx / dist;
        ny = dy / dist;
        const push = (b.r + 1) - dist;
        if (push > 0) {
            locPos.x += nx * push;
            locPos.y += ny * push;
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

// Выталкивает снаряд из препятствия и отражает его скорость.
// Общая функция для настоящих пуль и для предпросмотра рикошета.
export function reflectBulletOffProp(b, p) {
    if (!b || !p) return false;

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
                return true;
            }
        }
        return false;
    }

    bounceSingleShape(b, p, p.x || 0, p.y || 0, p.angle || 0);
    return true;
}

function bounceBulletOffProp(b, p) {
    b.bounces--;
    playWorldSound('ricochet_bounce', b.x, b.y, 1050);
    spawnTurretHitParticles(b, null, b.x, b.y, { isProp: true });
    reflectBulletOffProp(b, p);
}

// Предпросмотр рикошета: ведём виртуальный снаряд с тем же радиусом и той же
// геометрией отскока, что и настоящую пулю. Так линии совпадают с попаданиями.
export function buildRicochetPreview(startX, startY, dirX, dirY, totalRange, maxBounces = 2, shellRadius = 5.5) {
    const segments = [];
    const b = { x: startX, y: startY, vx: dirX, vy: dirY, r: shellRadius, bounces: 0 };
    const props = (G.map && Array.isArray(G.map.props)) ? G.map.props : [];
    const CHUNK = 16;
    const GRACE_DIST = 28; // как у настоящих пуль: граница карты игнорируется в начале
    let remDist = Math.max(40, totalRange);
    let totalTraveled = 0;

    for (let bounce = 0; bounce <= maxBounces; bounce++) {
        if (remDist <= 0.5) break;

        const fromX = b.x;
        const fromY = b.y;
        let traveled = 0;
        let blocked = false;
        let bounced = false;

        while (traveled < remDist - 0.5) {
            const chunk = Math.min(CHUNK, remDist - traveled);
            const x1 = b.x;
            const y1 = b.y;
            const x2 = x1 + b.vx * chunk;
            const y2 = y1 + b.vy * chunk;

            // Та же непрерывная проверка отрезка, что и у настоящих пуль.
            let blocker = null;
            let bestT = Infinity;
            for (const p of props) {
                if (!p || !p.blocksBullets || p.isBorder) continue;
                const t = sweepPropHit(x1, y1, x2, y2, p, b.r);
                if (t !== null && t < bestT) {
                    bestT = t;
                    blocker = p;
                }
            }

            if (blocker) {
                const contactDist = chunk * bestT;
                b.x = x1 + b.vx * contactDist;
                b.y = y1 + b.vy * contactDist;
                traveled += contactDist;
                totalTraveled += contactDist;
                blocked = true;

                // Полпикселя внутрь — для стабильного выбора части compound.
                b.x += b.vx * 0.5;
                b.y += b.vy * 0.5;
                if (bounce < maxBounces && reflectBulletOffProp(b, blocker)) {
                    bounced = true;
                }
                break;
            }

            b.x = x2;
            b.y = y2;
            traveled += chunk;
            totalTraveled += chunk;

            if (totalTraveled > GRACE_DIST && isBulletOutsideMap(b)) {
                blocked = true;
                break;
            }
        }

        segments.push({
            x1: fromX,
            y1: fromY,
            x2: b.x,
            y2: b.y,
            hit: blocked,
            bounceIndex: bounce
        });

        remDist -= traveled;
        if (!bounced) break;
    }

    return segments;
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

        if (!dead && G.map && Array.isArray(G.map.props)) {
            // Непрерывная проверка: ищем ближайшее препятствие на всём отрезке
            // шага, иначе быстрая пуля проскакивает тонкие углы между кадрами.
            const prevX = b.x - stepX;
            const prevY = b.y - stepY;
            let hitProp = null;
            let hitT = Infinity;

            for (const p of G.map.props) {
                if (!p || !p.blocksBullets || p.isBorder) continue;
                const t = sweepPropHit(prevX, prevY, b.x, b.y, p, b.r);
                if (t !== null && t < hitT) {
                    hitT = t;
                    hitProp = p;
                }
            }

            if (hitProp) {
                // Ставим снаряд в точку касания и сдвигаем на полпикселя внутрь,
                // чтобы выбор части compound-объекта не зависел от округления.
                const invLen = 1 / (stepDist || 1);
                b.x = prevX + stepX * hitT + stepX * invLen * 0.5;
                b.y = prevY + stepY * hitT + stepY * invLen * 0.5;

                if (b.bounces > 0) {
                    bounceBulletOffProp(b, hitProp);
                    b._hasBounced = true;
                } else {
                    damageProp(hitProp, b.damage);
                    spawnTurretHitParticles(b, null, b.x, b.y, { isProp: true });
                    if (b.splash) splashDamage(b.x, b.y, b.splash, b.damage, b.team, b.owner);
                    const hitId = getHitSoundId(b.owner?.gunId, b.owner?.gun);
                    if (hitId) playWorldSound(hitId, b.x, b.y, 1100);
                    dead = true;
                }
            }
        }

        if (!dead) {
            const targets = [G.player, ...(G.allies || []), ...(G.bots || [])];
            for (const t of targets) {
                if (!t || !t.alive || t.dead || t.spawnTimer > 0) continue;

                // ЗАЩИТА ОТ САМОПОПАДАНИЯ: пуля не может задеть своего владельца (кроме Рикошета после отскока)
                const isRicochetSelfHit = Boolean(t === b.owner && b._hasBounced);

                if (t === b.owner && !isRicochetSelfHit) continue;
                const canDmg = isRicochetSelfHit || canDamageTank(b, t);
                if (!canDmg && !b.isFlame && !b.isFreeze) continue;
                            
                if (Math.hypot(t.x - b.x, t.y - b.y) < t.r + b.r) {
                    if (canDmg) {
                                        // === ВРАГ ===
                        if (b.isFlame) {
                            t.heatProgress = Math.min(1, (t.heatProgress || 0) + 0.025);
                            t.freezeProgress = Math.max(0, (t.freezeProgress || 0) - 0.04); 
                            t._lastBurnAttacker = b.owner; // <--- ДОБАВИТЬ ВОТ ЭТУ СТРОКУ
                        } else if (b.isFreeze) {
                            t.freezeProgress = Math.min(1, (t.freezeProgress || 0) + 0.025);
                            t.heatProgress = Math.max(0, (t.heatProgress || 0) - 0.04); 
                        }

                        applyBulletKnockback(t, b);
                        const dmg = b.damage ?? b.dmg ?? (b.owner?.gun?.damage) ?? 0;
                        damageTank(t, dmg, b.owner, isRicochetSelfHit);
                        // Прямое попадание уже учтено — splash не суммируем с ним.
                        if (b.splash) splashDamage(b.x, b.y, b.splash, b.damage * 0.6, b.team, b.owner, t);

                    } else {
                        // === СОЮЗНИК ===
                        // ТОЛЬКО снимаем эффект, НЕ добавляем свой
                        if (b.isFlame) {
                            t.freezeProgress = Math.max(0, (t.freezeProgress || 0) - 0.25); 
                        } else if (b.isFreeze) {
                            t.heatProgress = Math.max(0, (t.heatProgress || 0) - 0.25); 
                        }
                    }

                    spawnTurretHitParticles(b, t, b.x, b.y, { isProp: false });
                    if (b.isFlame || b.isFreeze)
                    {
                        dead = false;
                    } else
                    {
                        dead = true;
                    }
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
