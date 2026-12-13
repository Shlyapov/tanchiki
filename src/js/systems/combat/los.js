// Проверки видимости и пересечения линии с препятствиями.
import { G } from '../../state.js';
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
