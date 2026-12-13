// Старый покоординатный резолв препятствий и расталкивание танков.
// Кандидат на удаление: в игровом цикле используется resolveTankHullProps.
import { clamp } from '../../utils.js';
import { G } from '../../state.js';
import { toLocalProp, toWorldOffset } from './queries.js';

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

export function resolveProps(t) {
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

export function separateTanks() {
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
