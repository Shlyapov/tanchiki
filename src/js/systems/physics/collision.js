// Столкновения корпуса с препятствиями и границей карты (SAT, OBB).
import { clamp } from '../../utils.js';
import { pointInPolygon, closestPointOnSegment } from '../../xml-parser.js';
import { G } from '../../state.js';
import { rotateVec2, getTankHullExtents, getHullCornersWorld, applyContactImpulseAndTorque } from './hull.js';

export function collideObbVsObb(ax, ay, ahw, ahh, aAng, bx, by, bhw, bhh, bAng) {
    const aAxisX = { x: Math.cos(aAng), y: Math.sin(aAng) };
    const aAxisY = { x: -Math.sin(aAng), y: Math.cos(aAng) };
    const bAxisX = { x: Math.cos(bAng), y: Math.sin(bAng) };
    const bAxisY = { x: -Math.sin(bAng), y: Math.cos(bAng) };

    const axes = [aAxisX, aAxisY, bAxisX, bAxisY];
    const dx = bx - ax;
    const dy = by - ay;

    let minOverlap = Infinity;
    let smallestAxis = null;

    for (const axis of axes) {
        const projA = ahw * Math.abs(axis.x * aAxisX.x + axis.y * aAxisX.y) +
                      ahh * Math.abs(axis.x * aAxisY.x + axis.y * aAxisY.y);
        const projB = bhw * Math.abs(axis.x * bAxisX.x + axis.y * bAxisX.y) +
                      bhh * Math.abs(axis.x * bAxisY.x + axis.y * bAxisY.y);
        const dist = Math.abs(dx * axis.x + dy * axis.y);
        const overlap = projA + projB - dist;

        if (overlap <= 0) return null;
        if (overlap < minOverlap) {
            minOverlap = overlap;
            smallestAxis = axis;
        }
    }

    let nx = smallestAxis.x;
    let ny = smallestAxis.y;
    if (dx * nx + dy * ny > 0) {
        nx = -nx;
        ny = -ny;
    }

    return {
        nx,
        ny,
        overlap: minOverlap
    };
}

function resolveHullAgainstWorldRect(t, rx, ry, rw, rh, rAng) {
    const { hw, hh } = getTankHullExtents(t);
    const hit = collideObbVsObb(
        t.x, t.y, hw, hh, t.angle || 0,
        rx, ry, rw * 0.5, rh * 0.5, rAng || 0
    );
    if (!hit) return false;

    // Ищем угол корпуса танка, который глубже всего залез в препятствие, чтобы взять реальную точку контакта
    const corners = getHullCornersWorld(t);
    let bestCorner = { x: t.x - hit.nx * hw, y: t.y - hit.ny * hh };
    let maxDepth = -Infinity;

    for (const c of corners) {
        const rel = rotateVec2(c.x - rx, c.y - ry, -(rAng || 0));
        const dx = Math.abs(rel.x) - rw * 0.5;
        const dy = Math.abs(rel.y) - rh * 0.5;
        if (dx < 0 && dy < 0) {
            const depth = Math.min(-dx, -dy);
            if (depth > maxDepth) {
                maxDepth = depth;
                bestCorner = c;
            }
        }
    }

    applyContactImpulseAndTorque(t, bestCorner.x, bestCorner.y, hit.nx, hit.ny, hit.overlap);
    return true;
}

export function resolveTankHullProps(t) {
    if (!t || !G.map || !Array.isArray(G.map.props)) return;

    for (const p of G.map.props) {
        if (!p || !p.solid || p.isBorder) continue;

        if (p.shape === 'compound' && Array.isArray(p.parts) && p.parts.length > 0) {
            for (const part of p.parts) {
                const subX = (p.x || 0) + (part.x || 0);
                const subY = (p.y || 0) + (part.y || 0);
                const subAng = (p.angle || 0) + (part.angle || 0);
                if (part.shape === 'circle') {
                    const pr = part.r || ((part.w || 40) / 2);
                    resolveHullAgainstWorldRect(t, subX, subY, pr * 2, pr * 2, 0);
                } else {
                    resolveHullAgainstWorldRect(t, subX, subY, part.w || 40, part.h || 40, subAng);
                }
            }
            continue;
        }

        if (p.shape === 'rect') {
            resolveHullAgainstWorldRect(t, p.x, p.y, p.w, p.h, p.angle || 0);
        } else {
            const pr = (typeof p.r === 'number' ? p.r : (p.w || 0) / 2);
            resolveHullAgainstWorldRect(t, p.x, p.y, pr * 2, pr * 2, 0);
        }
    }
}

export function clampToMap(t) {
    if (!t || !G.map) return;

    const poly = G.map.boundary;
    const mapW = G.map.w || 2000;
    const mapH = G.map.h || 1500;

    // Если у карты есть полигональная граница — решаем столкновение по самому глубокому углу (без двойного удара)
    if (poly && poly.length >= 3) {
        const corners = getHullCornersWorld(t);
        let deepestCorner = null;
        let bestNx = 0;
        let bestNy = 0;
        let maxPen = 0;

        for (const c of corners) {
            if (pointInPolygon(c.x, c.y, poly)) continue;

            let edgeNx = 0;
            let edgeNy = 0;
            let minEdgeDist = Infinity;

            for (let i = 0; i < poly.length; i++) {
                const a = poly[i];
                const b = poly[(i + 1) % poly.length];
                const cp = closestPointOnSegment(c.x, c.y, a.x, a.y, b.x, b.y);
                const d = Math.hypot(c.x - cp.x, c.y - cp.y);

                const edx = b.x - a.x;
                const edy = b.y - a.y;
                const elen = Math.hypot(edx, edy) || 1;
                let nx = -edy / elen;
                let ny = edx / elen;
                if (!pointInPolygon(cp.x + nx * 2, cp.y + ny * 2, poly)) {
                    nx = -nx;
                    ny = -ny;
                }

                if (d < minEdgeDist) {
                    minEdgeDist = d;
                    edgeNx = nx;
                    edgeNy = ny;
                }
            }

            if (minEdgeDist > maxPen && minEdgeDist < Infinity) {
                maxPen = minEdgeDist;
                deepestCorner = c;
                bestNx = edgeNx;
                bestNy = edgeNy;
            }
        }

        // Применяем импульс и поворот ТОЛЬКО ОДИН РАЗ для самого глубокого угла (без +1, чтобы не прыгало)
        if (deepestCorner && maxPen > 0.05) {
            applyContactImpulseAndTorque(t, deepestCorner.x, deepestCorner.y, bestNx, bestNy, maxPen);
        }
        return;
    }

    // Фоллбек для прямоугольных карт без polygon boundary: проверяем углы OBB против 4 границ карты
    const walls = [
        { nx: 1, ny: 0, getPen: c => -c.x },               // Левая стена (x = 0)
        { nx: -1, ny: 0, getPen: c => c.x - mapW },        // Правая стена (x = mapW)
        { nx: 0, ny: 1, getPen: c => -c.y },               // Верхняя стена (y = 0)
        { nx: 0, ny: -1, getPen: c => c.y - mapH }         // Нижняя стена (y = mapH)
    ];

    const corners = getHullCornersWorld(t);
    for (const w of walls) {
        let deepestCorner = null;
        let maxPen = 0;

        for (const c of corners) {
            const pen = w.getPen(c);
            if (pen > maxPen) {
                maxPen = pen;
                deepestCorner = c;
            }
        }

        if (deepestCorner && maxPen > 0.05) {
            applyContactImpulseAndTorque(t, deepestCorner.x, deepestCorner.y, w.nx, w.ny, maxPen);
        }
    }
}