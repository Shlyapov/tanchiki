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

function propBlocksPoint(x, y, p, pad = 0) {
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

    if (p.shape === 'poly' && Array.isArray(p.points) && p.points.length >= 3 && typeof pointInPolygon === 'function') {
        const loc = toLocalProp(x, y, p);
        return pointInPolygon(loc.x, loc.y, p.points);
    }

    const r = (typeof p.r === 'number' ? p.r : (p.w || 0) / 2) + pad;
    return Math.hypot(x - p.x, y - p.y) <= r;
}

function pointOutsideBoundary(x, y, map = G.map) {
    if (!map) return false;
    if (x < 0 || y < 0 || x > map.w || y > map.h) return true;
    const poly = map.boundary;
    if (poly && poly.length >= 3 && typeof pointInPolygon === 'function') {
        return !pointInPolygon(x, y, poly);
    }
    return false;
}

function blockedAhead(t, dx, dy, dist) {
    const px = t.x + dx * dist,
        py = t.y + dy * dist;
    for (const p of G.map.props) {
        if (!p.solid || p.isBorder) continue;

        if (p.shape === 'compound' && Array.isArray(p.parts) && p.parts.length > 0) {
            const locRoot = toLocalProp(px, py, p);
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

function resolveSingleShape(tankPos, part, tankR) {
    const hw = (part.w || 40) / 2;
    const hh = (part.h || 40) / 2;
    const dx = tankPos.x - (part.x || 0);
    const dy = tankPos.y - (part.y || 0);
    const ang = part.angle || 0;

    let lx = dx;
    let ly = dy;
    if (ang) {
        const cos = Math.cos(-ang);
        const sin = Math.sin(-ang);
        lx = dx * cos - dy * sin;
        ly = dx * sin + dy * cos;
    }

    if (part.shape === 'circle') {
        const pr = part.r || hw;
        const d = Math.hypot(lx, ly);
        const min = tankR + pr;
        if (d < min && d > 0.0001) {
            const pen = min - d;
            return { x: (lx / d) * pen, y: (ly / d) * pen };
        }
        return null;
    }

    const nx = clamp(lx, -hw, hw);
    const ny = clamp(ly, -hh, hh);
    const pdx = lx - nx;
    const pdy = ly - ny;
    const d = Math.hypot(pdx, pdy);

    let pushLx = 0;
    let pushLy = 0;

    if (d === 0) {
        const left = lx - (-hw);
        const right = hw - lx;
        const top = ly - (-hh);
        const bot = hh - ly;
        const m = Math.min(left, right, top, bot);
        if (m === left) pushLx = -hw - tankR - lx;
        else if (m === right) pushLx = hw + tankR - lx;
        else if (m === top) pushLy = -hh - tankR - ly;
        else pushLy = hh + tankR - ly;
    } else if (d < tankR) {
        const pen = tankR - d;
        pushLx = (pdx / d) * pen;
        pushLy = (pdy / d) * pen;
    }

    if (pushLx === 0 && pushLy === 0) return null;

    if (!ang) return { x: pushLx, y: pushLy };
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    return {
        x: pushLx * cos - pushLy * sin,
        y: pushLx * sin + pushLy * cos
    };
}

function resolveProps(t) {
    for (const p of G.map.props) {
        if (!p.solid || p.isBorder) continue;

        if (p.shape === 'compound' && Array.isArray(p.parts) && p.parts.length > 0) {
            const locRoot = toLocalProp(t.x, t.y, p);
            for (const part of p.parts) {
                const pushPart = resolveSingleShape(locRoot, part, t.r);
                if (pushPart) {
                    const worldPush = toWorldOffset(pushPart.x, pushPart.y, p);
                    t.x += worldPush.x;
                    t.y += worldPush.y;
                    locRoot.x += pushPart.x;
                    locRoot.y += pushPart.y;
                }
            }
            continue;
        }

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
    const r = t.r || 24;

    if (poly && poly.length >= 3 && typeof pointInPolygon === 'function' && typeof closestPointOnSegment === 'function') {
        const outside = !pointInPolygon(t.x, t.y, poly);

        let bestPt = null;
        let bestNx = 0;
        let bestNy = 0;
        let bestDist = Infinity;

        for (let i = 0; i < poly.length; i++) {
            const a = poly[i];
            const b = poly[(i + 1) % poly.length];
            const cp = closestPointOnSegment(t.x, t.y, a.x, a.y, b.x, b.y);
            const d = Math.hypot(t.x - cp.x, t.y - cp.y);

            const edx = b.x - a.x;
            const edy = b.y - a.y;
            const elen = Math.hypot(edx, edy) || 1;
            let nx = -edy / elen;
            let ny = edx / elen;

            const probe = 2;
            const plusInside = pointInPolygon(cp.x + nx * probe, cp.y + ny * probe, poly);
            const minusInside = pointInPolygon(cp.x - nx * probe, cp.y - ny * probe, poly);
            if (!plusInside && minusInside) {
                nx = -nx;
                ny = -ny;
            }

            if (d < bestDist) {
                bestDist = d;
                bestPt = cp;
                bestNx = nx;
                bestNy = ny;
            }
        }

        if (bestPt && (outside || bestDist < r)) {
            if (outside) {
                // Выталкиваем ровно за радиус r от ближайшей точки границы внутрь полигона
                t.x = bestPt.x + bestNx * r;
                t.y = bestPt.y + bestNy * r;
            } else {
                // Сдвигаем внутрь только на величину захода за радиус r
                const push = r - bestDist;
                t.x += bestNx * push;
                t.y += bestNy * push;
            }

            if (typeof t.vx === 'number' && typeof t.vy === 'number') {
                const vn = t.vx * bestNx + t.vy * bestNy;
                if (vn < 0) {
                    t.vx -= vn * bestNx;
                    t.vy -= vn * bestNy;
                }
            }
        }
    }

    t.x = clamp(t.x, r, G.map.w - r);
    t.y = clamp(t.y, r, G.map.h - r);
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