function toLocalProp(x, y, p) {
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

function toWorldOffset(lx, ly, p) {
    const ang = p.angle || 0;
    if (!ang) return { x: lx, y: ly };
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    return {
        x: lx * cos - ly * sin,
        y: lx * sin + ly * cos
    };
}

function pointInProp(x, y, p) {
    if (p.shape === 'rect') {
        const loc = toLocalProp(x, y, p);
        return Math.abs(loc.x) <= p.w / 2 && Math.abs(loc.y) <= p.h / 2;
    }
    return Math.hypot(x - p.x, y - p.y) <= p.w / 2;
}

function inWater(t) {
    for (const p of G.map.props) {
        if (p.type !== 'water') continue;
        if (pointInProp(t.x, t.y, p)) return true;
    }
    return false;
}

function hasLOS(x1, y1, x2, y2) {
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

function blockedAhead(t, dx, dy, dist) {
    const px = t.x + dx * dist,
        py = t.y + dy * dist;
    for (const p of G.map.props) {
        if (!p.solid) continue;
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

function resolveProps(t) {
    for (const p of G.map.props) {
        if (!p.solid) continue;

        if (p.shape === 'rect') {
            const hw = p.w / 2,
                hh = p.h / 2;
            const loc = toLocalProp(t.x, t.y, p);
            const nx = clamp(loc.x, -hw, hw);
            const ny = clamp(loc.y, -hh, hh);
            let dx = loc.x - nx,
                dy = loc.y - ny;
            let d = Math.hypot(dx, dy);

            let pushLx = 0;
            let pushLy = 0;

            if (d === 0) {
                const left = loc.x - (-hw);
                const right = hw - loc.x;
                const top = loc.y - (-hh);
                const bot = hh - loc.y;
                const m = Math.min(left, right, top, bot);
                if (m === left) pushLx = -hw - t.r - loc.x;
                else if (m === right) pushLx = hw + t.r - loc.x;
                else if (m === top) pushLy = -hh - t.r - loc.y;
                else pushLy = hh + t.r - loc.y;
            } else if (d < t.r) {
                const pen = t.r - d;
                pushLx = (dx / d) * pen;
                pushLy = (dy / d) * pen;
            }

            if (pushLx !== 0 || pushLy !== 0) {
                const worldPush = toWorldOffset(pushLx, pushLy, p);
                t.x += worldPush.x;
                t.y += worldPush.y;
            }
        } else {
            const dx = t.x - p.x,
                dy = t.y - p.y;
            const d = Math.hypot(dx, dy);
            const min = t.r + p.w / 2;
            if (d < min && d > 0.0001) {
                t.x += dx / d * (min - d);
                t.y += dy / d * (min - d);
            }
        }
    }
}

function clampToMap(t) {
    const poly = G.map && G.map.boundary;
    if (poly && poly.length >= 3 && typeof pointInPolygon === 'function' && typeof closestPointOnSegment === 'function') {
        const margin = (t.r || 24) + 12;
        if (!pointInPolygon(t.x, t.y, poly)) {
            let bestPt = null;
            let bestDist = Infinity;
            for (let i = 0; i < poly.length; i++) {
                const a = poly[i];
                const b = poly[(i + 1) % poly.length];
                const cp = closestPointOnSegment(t.x, t.y, a.x, a.y, b.x, b.y);
                const d = Math.hypot(t.x - cp.x, t.y - cp.y);
                if (d < bestDist) {
                    bestDist = d;
                    bestPt = cp;
                }
            }
            if (bestPt) {
                const cx = G.map.w / 2;
                const cy = G.map.h / 2;
                const toCenterX = cx - bestPt.x;
                const toCenterY = cy - bestPt.y;
                const cLen = Math.hypot(toCenterX, toCenterY) || 1;
                t.x = bestPt.x + (toCenterX / cLen) * margin;
                t.y = bestPt.y + (toCenterY / cLen) * margin;
            }
        }
    }

    t.x = clamp(t.x, t.r, G.map.w - t.r);
    t.y = clamp(t.y, t.r, G.map.h - t.r);
}

function separateTanks() {
    const all = [G.player, ...G.bots].filter(t => t && t.alive);
    for (let i = 0; i < all.length; i++) {
        for (let j = i + 1; j < all.length; j++) {
            const a = all[i],
                b = all[j];
            let dx = b.x - a.x,
                dy = b.y - a.y;
            const d = Math.hypot(dx, dy);
            const min = a.r + b.r;
            if (d < min && d > 0.001) {
                const push = (min - d) / 2;
                a.x -= dx / d * push;
                a.y -= dy / d * push;
                b.x += dx / d * push;
                b.y += dy / d * push;
            }
        }
    }
}