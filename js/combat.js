function isSameTeam(a, b) {
    if (!a || !b) return false;
    const aFriendly = (a === 'player' || a === 'ally' || (typeof a === 'object' && (a.team === 'player' || a.team === 'ally')));
    const bFriendly = (b === 'player' || b === 'ally' || (typeof b === 'object' && (b.team === 'player' || b.team === 'ally')));
    return aFriendly === bFriendly;
}

function canDamageTank(attackerOrTeam, target) {
    if (!target || !target.alive || target.dead || target.spawnTimer > 0) return false;
    const attackerTeam = (typeof attackerOrTeam === 'object' && attackerOrTeam) ? attackerOrTeam.team : attackerOrTeam;
    if (!attackerTeam) return true;
    return !isSameTeam(attackerTeam, target.team);
}

function lineIntersectsProp(x1, y1, x2, y2, p) {
    if (!p) return false;
    const blocks = (p.blocksVision !== undefined) ? p.blocksVision : (p.blocksBullets !== undefined ? p.blocksBullets : true);
    if (!blocks) return false;

    const steps = Math.max(2, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 8));
    for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const px = x1 + (x2 - x1) * t;
        const py = y1 + (y2 - y1) * t;
        if (p.shape === 'rect') {
            if (Math.abs(px - p.x) <= p.w / 2 && Math.abs(py - p.y) <= p.h / 2) return true;
        } else {
            if (Math.hypot(px - p.x, py - p.y) <= p.w / 2) return true;
        }
    }
    return false;
}

function hasMapLineOfSight(x1, y1, x2, y2) {
    if (typeof hasLOS === 'function') {
        const res = hasLOS(x1, y1, x2, y2);
        if (typeof res === 'boolean') return res;
    }
    const props = (typeof G !== 'undefined' && G.map && Array.isArray(G.map.props)) ? G.map.props : [];
    for (const p of props) {
        if (lineIntersectsProp(x1, y1, x2, y2, p)) return false;
    }
    return true;
}

function getAimedEnemyTarget(shooter) {
    if (!shooter || !shooter.alive || shooter.dead || typeof G === 'undefined') return null;

    const enemies = (shooter.team === 'bot')
        ? [G.player, ...(G.allies || [])]
        : (G.bots || []);

    const aimAngle = shooter.turretAngle;
    const cosA = Math.cos(aimAngle);
    const sinA = Math.sin(aimAngle);
    const maxDist = (shooter.gun && shooter.gun.range) ? shooter.gun.range : 900;

    let best = null;
    let bestScore = Infinity;

    for (const enemy of enemies) {
        if (!enemy || !enemy.alive || enemy.dead || enemy.spawnTimer > 0) continue;

        const dx = enemy.x - shooter.x;
        const dy = enemy.y - shooter.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= 1 || dist > maxDist + enemy.r) continue;

        const proj = dx * cosA + dy * sinA;
        if (proj <= 0) continue;

        const perp = Math.abs(-dx * sinA + dy * cosA);
        const hitPad = Math.max(10, enemy.r * 0.85);
        if (perp > hitPad) continue;

        if (!hasMapLineOfSight(shooter.x, shooter.y, enemy.x, enemy.y)) continue;

        const score = perp * 2.5 + dist * 0.15;
        if (score < bestScore) {
            bestScore = score;
            best = enemy;
        }
    }

    return best;
}

function fireRailgunBeam(t) {
    const g = t.gun;
    let endDist = g.range;
    const cosA = Math.cos(t.turretAngle);
    const sinA = Math.sin(t.turretAngle);

    const props = (G.map && Array.isArray(G.map.props)) ? G.map.props : [];
    for (let d = 12; d <= g.range; d += 8) {
        const px = t.x + cosA * d;
        const py = t.y + sinA * d;
        let hitWall = false;
        for (const p of props) {
            if (!p || !p.blocksBullets) continue;
            if (p.shape === 'rect') {
                if (Math.abs(px - p.x) <= p.w / 2 && Math.abs(py - p.y) <= p.h / 2) hitWall = true;
            } else {
                if (Math.hypot(px - p.x, py - p.y) <= p.w / 2) hitWall = true;
            }
            if (hitWall) break;
        }
        if (hitWall) {
            endDist = d;
            break;
        }
    }

    const targetX = t.x + cosA * endDist;
    const targetY = t.y + sinA * endDist;
    G.beams.push({ x1: t.x, y1: t.y, x2: targetX, y2: targetY, life: 0.16, color: g.color });

    if (g.recoil > 0) {
        const force = g.recoil / t.hull.weight;
        t.vx -= cosA * force * 15;
        t.vy -= sinA * force * 15;
    }

    const targets = (t.team === 'bot') ? [G.player, ...(G.allies || [])] : (G.bots || []);
    for (const target of targets) {
        if (!canDamageTank(t, target)) continue;
        const dx = target.x - t.x,
            dy = target.y - t.y;
        const dot = dx * cosA + dy * sinA;
        if (dot > 0 && dot <= endDist + target.r) {
            const perp = Math.abs(-dx * sinA + dy * cosA);
            if (perp < target.r + 5 && hasMapLineOfSight(t.x, t.y, target.x, target.y)) {
                applyRailKnockback(target, g, cosA, sinA);
                damageTank(target, g.damage, t);
                explode(target.x, target.y, g.color, 10, 150);
                break;
            }
        }
    }
}

function healTank(t, amount) {
    if (!t || !t.alive || t.dead || t.spawnTimer > 0 || amount <= 0) return;
    const before = t.hp;
    t.hp = Math.min(t.maxHp, t.hp + amount);
    if (t.hp > before && Math.random() < 0.35) {
        G.particles.push({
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

function isIsidaTargetStillValid(t, cand, kind) {
    if (!cand || cand === t || !cand.alive || cand.dead || cand.spawnTimer > 0) return false;
    const g = t.gun;
    const range = g.range || 180;
    const cone = (g.beamCone || 0.42) * 1.15;
    const dx = cand.x - t.x;
    const dy = cand.y - t.y;
    const dist = Math.hypot(dx, dy);

    if (dist > range + cand.r) return false;
    if (kind === 'heal' && (!isSameTeam(t, cand) || cand.hp >= cand.maxHp)) return false;
    if (kind === 'drain' && !canDamageTank(t, cand)) return false;

    const ang = Math.atan2(dy, dx);
    if (angleDiff(t.turretAngle, ang) > cone) return false;
    return hasMapLineOfSight(t.x, t.y, cand.x, cand.y);
}

function findIsidaTarget(t) {
    const g = t.gun;
    const range = g.range || 180;
    const cone = g.beamCone || 0.42;
    const isFriendlyTeam = (t.team === 'player' || t.team === 'ally');
    const alliesList = isFriendlyTeam
        ? [...new Set([G.player, ...(G.allies || [])].filter(Boolean))]
        : (G.bots || []);
    const enemiesList = isFriendlyTeam ? (G.bots || []) : [G.player, ...(G.allies || [])];

    if (t._isidaLockedTarget && isIsidaTargetStillValid(t, t._isidaLockedTarget, t._isidaLockedKind)) {
        return { tank: t._isidaLockedTarget, kind: t._isidaLockedKind };
    }
    t._isidaLockedTarget = null;
    t._isidaLockedKind = null;

    let best = null;
    let bestScore = Infinity;

    for (const cand of alliesList) {
        if (!cand || cand === t || !cand.alive || cand.dead || cand.spawnTimer > 0) continue;
        if (!isSameTeam(t, cand)) continue;
        if (cand.hp >= cand.maxHp) continue;
        const dx = cand.x - t.x,
            dy = cand.y - t.y;
        const dist = Math.hypot(dx, dy);
        if (dist > range + cand.r) continue;
        const ang = Math.atan2(dy, dx);
        const diff = angleDiff(t.turretAngle, ang);
        if (diff <= cone && hasMapLineOfSight(t.x, t.y, cand.x, cand.y)) {
            const score = dist + diff * 140;
            if (score < bestScore) {
                bestScore = score;
                best = { tank: cand, kind: 'heal' };
            }
        }
    }

    if (best) {
        t._isidaLockedTarget = best.tank;
        t._isidaLockedKind = best.kind;
        return best;
    }

    for (const cand of enemiesList) {
        if (!canDamageTank(t, cand)) continue;
        const dx = cand.x - t.x,
            dy = cand.y - t.y;
        const dist = Math.hypot(dx, dy);
        if (dist > range + cand.r) continue;
        const ang = Math.atan2(dy, dx);
        const diff = angleDiff(t.turretAngle, ang);
        if (diff <= cone && hasMapLineOfSight(t.x, t.y, cand.x, cand.y)) {
            const score = dist + diff * 160;
            if (score < bestScore) {
                bestScore = score;
                best = { tank: cand, kind: 'drain' };
            }
        }
    }

    if (best) {
        t._isidaLockedTarget = best.tank;
        t._isidaLockedKind = best.kind;
    }

    return best;
}

function updateIsida(t, dt) {
    const g = t.gun;
    const activeInput = (t === G.player)
        ? Boolean(K['Space'] || K['KeyF'] || (typeof mouse !== 'undefined' && mouse && mouse.down))
        : Boolean(t._isidaFiring);

    if (!activeInput) {
        t._isidaFiring = false;
        t._isidaLockedTarget = null;
        t._isidaLockedKind = null;
        t._isidaIdleOrb = null;
        return;
    }

    if (t !== G.player) {
        t._isidaFiring = false;
    }

    const r = t.hull.turretR;
    const offX = t.hull.turretOffsetX || 0;
    const anchorX = t.x + Math.cos(t.angle) * offX;
    const anchorY = t.y + Math.sin(t.angle) * offX;
    const tipDist = r * 0.2 + g.barrel.len * 0.85;
    const mx = anchorX + Math.cos(t.turretAngle) * tipDist;
    const my = anchorY + Math.sin(t.turretAngle) * tipDist;

    const found = findIsidaTarget(t);

    if (!found) {
        // Без цели — только белый шарик между зубчиками, без луча
        t._isidaIdleOrb = { x: mx, y: my, r: 4.2 };
        return;
    }

    t._isidaIdleOrb = null;
    const target = found.tank;
    const isHeal = (found.kind === 'heal');
    const stepDt = Math.min(dt, g.tickRate || 0.08);

    if (isHeal) {
        healTank(target, (g.healPerSec || 36) * stepDt);
    } else {
        const prevHp = target.hp;
        const dmg = (g.dps || 46) * stepDt;
        damageTank(target, dmg, t);
        const actualDealt = Math.max(0, prevHp - target.hp);
        const leechAmt = actualDealt * (g.leechRatio ?? 0.5);
        healTank(t, leechAmt);
    }

    const maxBeamLen = g.range || 180;
    const dx = target.x - mx;
    const dy = target.y - my;
    const dist = Math.hypot(dx, dy);
    const clampedLen = Math.min(dist, maxBeamLen);
    const endX = dist > 0.001 ? mx + (dx / dist) * clampedLen : target.x;
    const endY = dist > 0.001 ? my + (dy / dist) * clampedLen : target.y;

    G.beams.push({
        x1: mx,
        y1: my,
        x2: endX,
        y2: endY,
        life: 0.01,
        maxLife: 0.04,
        color: isHeal ? '#7cf59b' : '#ff4d4d',
        isIsida: true,
        kind: found.kind
    });
}

function updateTankWeapons(t, dt) {
    if (!t || !t.alive || t.dead || t.spawnTimer > 0) {
        if (t) {
            t.chargeTime = 0;
            t.chargeDuration = 0;
            t.isCharging = false;
            t._isidaFiring = false;
            t._isidaLockedTarget = null;
            t._isidaLockedKind = null;
            t._isidaIdleOrb = null;
        }
        return;
    }

    const g = t.gun;
    t.cooldown = Math.max(0, (t.cooldown || 0) - dt);

    if (g && g.clipSize) {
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

    if (g && g.isIsida) {
        updateIsida(t, dt);
        return;
    }

    if (t.isCharging) {
        t.chargeTime = Math.min(t.chargeDuration || 0.45, (t.chargeTime || 0) + dt);
        if (Math.random() < 0.45) {
            const mx = t.x + Math.cos(t.turretAngle) * (t.hull.turretR * 0.4 + g.barrel.len);
            const my = t.y + Math.sin(t.turretAngle) * (t.hull.turretR * 0.4 + g.barrel.len);
            G.particles.push({
                x: mx + (Math.random() - 0.5) * 10,
                y: my + (Math.random() - 0.5) * 10,
                vx: -Math.cos(t.turretAngle) * 35,
                vy: -Math.sin(t.turretAngle) * 35,
                life: 0.14,
                maxLife: 0.14,
                color: g.color,
                size: 2
            });
        }

        if (t.chargeTime >= (t.chargeDuration || 0.45)) {
            t.isCharging = false;
            t.chargeTime = 0;
            t.chargeDuration = 0;
            t.cooldown = g.reload;
            fireRailgunBeam(t);
        }
    }
}

function fire(t) {
    if (!t || !t.alive || t.dead || t.spawnTimer > 0) return;
    const g = t.gun;

    if (g.isIsida) {
        t._isidaFiring = true;
        return;
    }

    if (g.clipSize && (t.clipReloadTimer || 0) > 0) return;
    if (t.cooldown > 0 || t.isCharging) return;

    if (g.clipSize) {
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

    if (g.isHitscan && (g.chargeTime || 0) > 0) {
        t.isCharging = true;
        t.chargeTime = 0;
        t.chargeDuration = g.chargeTime;
        return;
    }

    if (g.recoil > 0) {
        const force = g.recoil / t.hull.weight;
        t.vx -= Math.cos(t.turretAngle) * force * 15;
        t.vy -= Math.sin(t.turretAngle) * force * 15;
    }

    if (g.isHitscan) {
        fireRailgunBeam(t);
        return;
    }

    const pellets = g.pellets || 1;
    const mx = t.x + Math.cos(t.turretAngle) * (t.hull.turretR * 0.4 + g.barrel.len);
    const my = t.y + Math.sin(t.turretAngle) * (t.hull.turretR * 0.4 + g.barrel.len);

    for (let i = 0; i < pellets; i++) {
        const a = t.turretAngle + (Math.random() - 0.5) * 2 * g.spread;
        const spd = pellets > 1 ? g.speed * (0.9 + Math.random() * 0.2) : g.speed;
        G.bullets.push({
            x: mx,
            y: my,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            r: g.shellR,
            damage: g.damage,
            splash: g.splash || 0,
            team: t.team,
            color: g.color,
            life: g.range / spd,
            bounces: g.bounces || 0,
            isFreeze: g.isFreeze,
            isFlame: g.isFlame,
            owner: t
        });
    }
}
function applyBulletKnockback(t, b) {
    if (!t || !b || typeof t.vx !== 'number' || typeof t.vy !== 'number') return;

    // Фризу и огнемёту отталкивание отключаем
    if (b.isFreeze || b.isFlame || b.knockback === 0) return;

    const rawWeight = (t.hull && t.hull.weight) ? t.hull.weight : 1;
    const effectiveWeight = rawWeight > 15 ? rawWeight / 25 : Math.max(0.5, rawWeight);

    const speed = Math.hypot(b.vx, b.vy) || 1;
    const dirX = b.vx / speed;
    const dirY = b.vy / speed;

    const baseForce = (typeof b.knockback === 'number')
        ? b.knockback
        : (b.damage || 15) * 4.5;

    const impulse = clamp(baseForce / effectiveWeight, 25, 340);

    t.vx += dirX * impulse;
    t.vy += dirY * impulse;
    t._knockbackTimer = 0.22;
}

function applyRailKnockback(target, gun, cosA, sinA) {
    if (!target || typeof target.vx !== 'number' || typeof target.vy !== 'number') return;

    const dirX = (typeof cosA === 'number') ? cosA : Math.cos(target.turretAngle || 0);
    const dirY = (typeof sinA === 'number') ? sinA : Math.sin(target.turretAngle || 0);

    const rawWeight = (target.hull && target.hull.weight) ? target.hull.weight : 1;
    const effectiveWeight = rawWeight > 15 ? rawWeight / 25 : Math.max(0.5, rawWeight);

    const baseForce = (gun && typeof gun.knockback === 'number')
        ? gun.knockback
        : ((gun && gun.damage) ? gun.damage * 4.5 : 140);

    const impulse = clamp(baseForce / effectiveWeight, 30, 380);

    target.vx += dirX * impulse;
    target.vy += dirY * impulse;
    target._knockbackTimer = 0.24;
}

function updateBullets(dt) {
    for (let i = G.bullets.length - 1; i >= 0; i--) {
        const b = G.bullets[i];
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.life -= dt;

        let dead = b.life <= 0 || b.x < 0 || b.y < 0 || b.x > G.map.w || b.y > G.map.h;

        if (!dead) {
            for (const p of G.map.props) {
                if (!p.blocksBullets) continue;

                let hit = false;
                if (p.shape === 'rect') {
                    if (Math.abs(b.x - p.x) < p.w / 2 + b.r && Math.abs(b.y - p.y) < p.h / 2 + b.r) hit = true;
                } else {
                    if (Math.hypot(b.x - p.x, b.y - p.y) < p.w / 2 + b.r) hit = true;
                }

                if (hit) {
                    if (b.bounces > 0) {
                        b.bounces--;
                        if (p.shape === 'rect') {
                            const overlapX = (p.w / 2 + b.r) - Math.abs(b.x - p.x);
                            const overlapY = (p.h / 2 + b.r) - Math.abs(b.y - p.y);
                            if (overlapX < overlapY) b.vx *= -1;
                            else b.vy *= -1;
                        } else {
                            const nx = (b.x - p.x) / (p.w / 2 + b.r);
                            const ny = (b.y - p.y) / (p.w / 2 + b.r);
                            const dot = b.vx * nx + b.vy * ny;
                            b.vx -= 2 * dot * nx;
                            b.vy -= 2 * dot * ny;
                        }
                        b.x += b.vx * dt * 2;
                        b.y += b.vy * dt * 2;
                        b.life += 0.5;
                    } else {
                        damageProp(p, b.damage);
                        explode(b.x, b.y, b.color, 7, 120);
                        if (b.splash) splashDamage(b.x, b.y, b.splash, b.damage * 0.6, b.team, b.owner);
                        dead = true;
                        break;
                    }
                }
            }
        }

        if (!dead) {
            const targets = [G.player, ...(G.allies || []), ...(G.bots || [])];
            for (const t of targets) {
                if (!canDamageTank(b, t)) continue;
                if (Math.hypot(t.x - b.x, t.y - b.y) < t.r + b.r) {
                    applyBulletKnockback(t, b);
                    damageTank(t, b.damage, b.owner);
                    if (b.isFreeze) t.slowTimer = 2.0;
                    explode(b.x, b.y, b.color, 10, 150);
                    if (b.splash) splashDamage(b.x, b.y, b.splash, b.damage * 0.6, b.team, b.owner);
                    dead = true;
                    break;
                }
            }
        }

        if (dead) G.bullets.splice(i, 1);
    }
}

function updateBeams(dt) {
    for (let i = G.beams.length - 1; i >= 0; i--) {
        G.beams[i].life -= dt/6;
        if (G.beams[i].life <= 0) G.beams.splice(i, 1);
    }
}

function explode(x, y, color, n, power) {
    for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU;
        const sp = Math.random() * power;
        G.particles.push({
            x,
            y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            life: 0.25 + Math.random() * 0.5,
            maxLife: 0.75,
            color,
            size: 2 + Math.random() * 4
        });
    }
}

function damageTank(t, amount, attacker = null) {
    if (!t || !t.alive || t.dead || t.spawnTimer > 0) return;
    if (attacker && isSameTeam(attacker, t)) return;

    t.hp -= amount;
    if (t.hp <= 0) {
        t.hp = 0;
        t.dead = true;
        t.deathTimer = 0.5;
        t.respawnTimer = GAME_CONFIG.respawnTime || 3.0;
        t.isCharging = false;
        t.chargeTime = 0;
        t._isidaFiring = false;
        t._isidaLockedTarget = null;
        t._isidaLockedKind = null;
        t._isidaIdleOrb = null;

        explode(t.x, t.y, '#ff9a3c', 34, 320);
        explode(t.x, t.y, '#ffe08a', 16, 180);
        G.shake = 16;

        const isEnemyKilled = (t.team === 'bot');
        if (isEnemyKilled) {
            G.scorePlayer = (G.scorePlayer || 0) + 1;
            if (!attacker || attacker === G.player || attacker.team === 'player' || attacker.team === 'ally') {
                G.kills++;
            }
        } else {
            G.scoreEnemy = (G.scoreEnemy || 0) + 1;
        }
    }
}

function damageProp(p, amount) {
    if (!p.maxHp) return;
    p.hp -= amount;
    if (p.hp <= 0) {
        explode(p.x, p.y, '#c99a52', 18, 220);
        G.map.props.splice(G.map.props.indexOf(p), 1);
    }
}

function canSplashDamageTank(shooterTeam, owner, target) {
    if (!target || !target.alive || target.dead || target.spawnTimer > 0) return false;
    // Самоурон от сплеша при стрельбе в упор по стене разрешён
    if (owner && target === owner) return true;
    const team = owner ? owner.team : shooterTeam;
    if (!team) return true;
    return !isSameTeam(team, target.team);
}

function splashDamage(x, y, radius, damage, team, owner = null) {
    const targets = [G.player, ...(G.allies || []), ...(G.bots || [])];
    for (const t of targets) {
        if (!canSplashDamageTank(team, owner, t)) continue;
        const d = Math.hypot(t.x - x, t.y - y);
        const hitDist = radius + (t.r || 0) * 0.5;

        if (d < hitDist) {
            const falloff = Math.max(0.15, 1 - d / hitDist);
            // При урон по себе чуть гасим отдачу/урон или даём полный — сейчас стоит полный сплеш
            damageTank(t, damage * falloff, (owner && t === owner) ? null : owner);
        }
    }
    explode(x, y, '#ffb03a', 14, 200);
}

function updateParticles(dt) {
    for (let i = G.particles.length - 1; i >= 0; i--) {
        const p = G.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= (1 - 3 * dt);
        p.vy *= (1 - 3 * dt);
        p.life -= dt;

        if (p.life <= 0) G.particles.splice(i, 1);
    }
}