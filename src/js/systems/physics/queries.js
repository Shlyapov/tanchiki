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

// --- Непрерывная проверка отрезка (свип) ---
// Точка на конце шага снаряда может оказаться уже за тонким углом, поэтому
// и снаряды, и линия прицела проверяют весь пройденный отрезок целиком.

function segmentAabbEntryT(x1, y1, x2, y2, hw, hh) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    let t0 = 0;
    let t1 = 1;

    if (Math.abs(dx) < 1e-9) {
        if (x1 < -hw || x1 > hw) return null;
    } else {
        let ta = (-hw - x1) / dx;
        let tb = (hw - x1) / dx;
        if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
        if (ta > t0) t0 = ta;
        if (tb < t1) t1 = tb;
        if (t0 > t1) return null;
    }

    if (Math.abs(dy) < 1e-9) {
        if (y1 < -hh || y1 > hh) return null;
    } else {
        let ta = (-hh - y1) / dy;
        let tb = (hh - y1) / dy;
        if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
        if (ta > t0) t0 = ta;
        if (tb < t1) t1 = tb;
        if (t0 > t1) return null;
    }

    return t0;
}

function segmentCircleEntryT(x1, y1, x2, y2, cx, cy, r) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const fx = x1 - cx;
    const fy = y1 - cy;
    const a = dx * dx + dy * dy;

    if (a < 1e-9) {
        return (fx * fx + fy * fy <= r * r) ? 0 : null;
    }

    const c = fx * fx + fy * fy - r * r;
    if (c <= 0) return 0; // старт уже внутри

    const b = 2 * (fx * dx + fy * dy);
    const disc = b * b - 4 * a * c;
    if (disc < 0) return null;

    const t = (-b - Math.sqrt(disc)) / (2 * a);
    if (t < 0 || t > 1) return null;
    return t;
}

function segmentPolyEntryT(x1, y1, x2, y2, points) {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const steps = Math.max(1, Math.ceil(len / 3));
    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        if (pointInPolygon(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, points)) return t;
    }
    return null;
}

// Точка первого касания отрезка с препятствием с учётом радиуса снаряда.
// Возвращает t в [0, 1] (0 — старт внутри) или null, если пересечения нет.
export function sweepPropHit(x1, y1, x2, y2, p, pad = 0) {
    if (!p) return null;

    if (Array.isArray(p.parts) && p.parts.length > 0) {
        const a = toLocalProp(x1, y1, p);
        const b = toLocalProp(x2, y2, p);
        let best = null;
        for (const part of p.parts) {
            const sub = {
                ...part,
                x: part.x || 0,
                y: part.y || 0,
                angle: part.angle || 0
            };
            const t = sweepPropHit(a.x, a.y, b.x, b.y, sub, pad);
            if (t !== null && (best === null || t < best)) best = t;
        }
        return best;
    }

    if (p.shape === 'rect') {
        const a = toLocalProp(x1, y1, p);
        const b = toLocalProp(x2, y2, p);
        return segmentAabbEntryT(a.x, a.y, b.x, b.y, p.w / 2 + pad, p.h / 2 + pad);
    }

    if (p.shape === 'poly' && Array.isArray(p.points) && p.points.length >= 3) {
        const a = toLocalProp(x1, y1, p);
        const b = toLocalProp(x2, y2, p);
        return segmentPolyEntryT(a.x, a.y, b.x, b.y, p.points);
    }

    const r = (typeof p.r === 'number' ? p.r : (p.w || 0) / 2) + pad;
    return segmentCircleEntryT(x1, y1, x2, y2, p.x, p.y, r);
}
