// Проверки видимости и пересечения линии с препятствиями.
import { G, isFreeForAll } from '../../state.js';
import { propBlocksPoint, hasLOS } from '../../physics.js';

export function lineIntersectsProp(x1, y1, x2, y2, p) {
    if (!p) return false;
    const blocks = (p.blocksVision !== undefined) ? p.blocksVision : (p.blocksBullets !== undefined ? p.blocksBullets : true);
    if (!blocks) return false;

    const steps = Math.max(2, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 8));
    for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const px = x1 + (x2 - x1) * t;
        const py = y1 + (y2 - y1) * t;
        if (propBlocksPoint(px, py, p, 0)) return true;
    }
    return false;
}

export function lineIntersectsSegmentProps(x1, y1, x2, y2, props) {
    for (const p of props) {
        if (!p || !p.blocksBullets) continue;
        if (lineIntersectsProp(x1, y1, x2, y2, p)) return true;
    }
    return false;
}

export function hasMapLineOfSight(x1, y1, x2, y2) {
    if (typeof hasLOS === 'function') {
        const res = hasLOS(x1, y1, x2, y2);
        if (typeof res === 'boolean') return res;
    }
    const props = (G.map && Array.isArray(G.map.props)) ? G.map.props : [];
    for (const p of props) {
        if (lineIntersectsProp(x1, y1, x2, y2, p)) return false;
    }
    return true;
}

export function getAimedEnemyTarget(shooter) {
    if (!shooter || !shooter.alive || shooter.dead) return null;

    const enemies = isFreeForAll()
        ? [G.player, ...(G.bots || []), ...(G.allies || [])].filter(t => t && t !== shooter)
        : ((shooter.team === 'bot') ? [G.player, ...(G.allies || [])] : (G.bots || []));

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
