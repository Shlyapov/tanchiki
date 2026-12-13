// Геометрические запросы по карте: локальные координаты, точка в препятствии, видимость, вода.
import { clamp } from '../../utils.js';
import { pointInPolygon } from '../../xml-parser.js';
import { G } from '../../state.js';

export function toLocalProp(x, y, p) {
    const dx = x - p.x;
    const dy = y - p.y;
    const ang = p.angle || 0;
    if (!ang) return { x: dx, y: dy };
    const cos = Math.cos(-ang);
    const sin = Math.sin(-ang);
    return {
        x: dx * cos - dy * sin,
        y: dx * sin + dy * cos
    };
}

export function toWorldOffset(lx, ly, p) {
    const ang = p.angle || 0;
    if (!ang) return { x: lx, y: ly };
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    return {
        x: lx * cos - ly * sin,
        y: lx * sin + ly * cos
    };
}

export function pointInProp(x, y, p) {
    if (p.shape === 'rect') {
        const loc = toLocalProp(x, y, p);
        return Math.abs(loc.x) <= p.w / 2 && Math.abs(loc.y) <= p.h / 2;
    }
    return Math.hypot(x - p.x, y - p.y) <= p.w / 2;
}

export function inWater(t) {
    for (const p of G.map.props) {
        if (p.type !== 'water') continue;
        if (pointInProp(t.x, t.y, p)) return true;
    }
    return false;
}

export function hasLOS(x1, y1, x2, y2) {
    const dx = x2 - x1,
        dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    const steps = Math.ceil(dist / 22);
    for (let i = 1; i < steps; i++) {
        const t = i / steps,
            px = x1 + dx * t,
            py = y1 + dy * t;
        for (const p of G.map.props) {
            if (!p.blocksBullets) continue;
            if (pointInProp(px, py, p)) return false;
        }
    }
    return true;
}

export function propBlocksPoint(x, y, p, pad = 0) {
    if (!p) return false;

    if (Array.isArray(p.parts) && p.parts.length > 0) {
        const locRoot = toLocalProp(x, y, p);
        for (const part of p.parts) {
            const sub = {
                ...part,
                x: part.x || 0,
                y: part.y || 0,
                angle: part.angle || 0
            };
            if (propBlocksPoint(locRoot.x, locRoot.y, sub, pad)) {
                return true;
            }
        }
        return false;
    }

    if (p.shape === 'rect') {
        const loc = toLocalProp(x, y, p);
        return Math.abs(loc.x) <= p.w / 2 + pad && Math.abs(loc.y) <= p.h / 2 + pad;
    }

    if (p.shape === 'poly' && Array.isArray(p.points) && p.points.length >= 3) {
        const loc = toLocalProp(x, y, p);
        return pointInPolygon(loc.x, loc.y, p.points);
    }

    const r = (typeof p.r === 'number' ? p.r : (p.w || 0) / 2) + pad;
    return Math.hypot(x - p.x, y - p.y) <= r;
}

export function pointOutsideBoundary(x, y, map = G.map) {
    if (!map) return false;
    if (x < 0 || y < 0 || x > map.w || y > map.h) return true;
    const poly = map.boundary;
    if (poly && poly.length >= 3) {
        return !pointInPolygon(x, y, poly);
    }
    return false;
}

export function blockedAhead(t, dx, dy, dist) {
    const px = t.x + dx * dist,
        py = t.y + dy * dist;
    for (const p of G.map.props) {
        if (!p.solid || p.isBorder) continue;

        if (p.shape === 'compound' && Array.isArray(p.parts) && p.parts.length > 0) {
            for (const part of p.parts) {
                const sub = {
                    ...part,
                    x: (p.x || 0) + (part.x || 0),
                    y: (p.y || 0) + (part.y || 0),
                    angle: (p.angle || 0) + (part.angle || 0)
                };
                if (sub.shape === 'circle') {
                    const pr = sub.r || ((sub.w || 40) / 2);
                    if (Math.hypot(px - sub.x, py - sub.y) < t.r + pr + 8) return true;
                } else {
                    const loc = toLocalProp(px, py, sub);
                    const hw = (sub.w || 40) / 2;
                    const hh = (sub.h || 40) / 2;
                    const nx = clamp(loc.x, -hw, hw);
                    const ny = clamp(loc.y, -hh, hh);
                    if (Math.hypot(loc.x - nx, loc.y - ny) < t.r + 8) return true;
                }
            }
            continue;
        }

        if (p.shape === 'rect') {
            const loc = toLocalProp(px, py, p);
            const nx = clamp(loc.x, -p.w / 2, p.w / 2);
            const ny = clamp(loc.y, -p.h / 2, p.h / 2);
            if (Math.hypot(loc.x - nx, loc.y - ny) < t.r + 8) return true;
        } else {
            if (Math.hypot(px - p.x, py - p.y) < t.r + p.w / 2 + 8) return true;
        }
    }
    return false;
}
