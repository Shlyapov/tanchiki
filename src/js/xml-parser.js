import { clamp } from './utils.js';
import { PROPS } from './props.js';

export function parsePointsAttr(str) {
    if (!str) return [];
    return str.trim().split(/\s+/).map(pair => {
        const [x, y] = pair.split(',').map(Number);
        return { x: Number.isFinite(x) ? x : 0, y: Number.isFinite(y) ? y : 0 };
    });
}

export function pointInPolygon(x, y, poly) {
    if (!poly || poly.length < 3) return true;
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i].x, yi = poly[i].y;
        const xj = poly[j].x, yj = poly[j].y;
        const intersect = ((yi > y) !== (yj > y)) &&
            (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-6) + xi);
        if (intersect) inside = !inside;
    }
    return inside;
}

export function closestPointOnSegment(px, py, ax, ay, bx, by) {
    const vx = bx - ax, vy = by - ay;
    const lenSq = vx * vx + vy * vy || 1;
    const t = clamp(((px - ax) * vx + (py - ay) * vy) / lenSq, 0, 1);
    return { x: ax + vx * t, y: ay + vy * t };
}

export function makeProp(type, x, y, w, h, angle = 0) {
    const def = PROPS[type];
    if (!def) return null;
    const p = {
        type,
        x,
        y,
        w: (w === undefined ? def.w : w),
        h: (h === undefined ? def.h : h),
        angle,
        shape: def.shape,
        solid: !!def.solid,
        blocksBullets: !!def.blocksBullets,
        layer: def.layer === undefined ? 1 : def.layer,
        maxHp: def.hp || 0,
        hp: def.hp || 0,
        draw: def.draw
    };
    if (p.shape === 'circle') p.h = p.w;
    return p;
}

function lineIntersection(p1, d1, p2, d2) {
    const det = d1.x * d2.y - d1.y * d2.x;
    if (Math.abs(det) < 1e-6) return null;
    const t = ((p2.x - p1.x) * d2.y - (p2.y - p1.y) * d2.x) / det;
    return {
        x: p1.x + d1.x * t,
        y: p1.y + d1.y * t
    };
}

export function buildBoundaryBorderProps(map) {
    const poly = map.boundary;
    if (!poly || poly.length < 3) return [];
    const propType = map.borderProp || 'low_wall';
    const def = PROPS[propType];
    if (!def) return [];

    let cx = 0, cy = 0;
    for (const pt of poly) {
        cx += pt.x;
        cy += pt.y;
    }
    cx /= poly.length;
    cy /= poly.length;

    const wallThick = def.h || def.w || 32;
    const halfThick = wallThick * 0.5;
    const spacing = map.borderSpacing || (def.w || 110);

    // 1. Строим смещённые внутрь линии для каждого ребра контура
    const edges = [];
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy);
        if (len < 1e-4) continue;

        const dir = { x: dx / len, y: dy / len };
        let nx = -dir.y;
        let ny = dir.x;
        const mx = (a.x + b.x) * 0.5;
        const my = (a.y + b.y) * 0.5;
        if ((cx - mx) * nx + (cy - my) * ny < 0) {
            nx = -nx;
            ny = -ny;
        }

        edges.push({
            a,
            b,
            len,
            angle: Math.atan2(dy, dx),
            dir,
            nx,
            ny,
            offPt: { x: a.x + nx * halfThick, y: a.y + ny * halfThick }
        });
    }

    if (edges.length < 3) return [];

    // 2. Находим точные точки пересечения соседних смещённых линий
    const corners = [];
    for (let i = 0; i < edges.length; i++) {
        const prev = edges[(i - 1 + edges.length) % edges.length];
        const curr = edges[i];
        const inter = lineIntersection(prev.offPt, prev.dir, curr.offPt, curr.dir);

        // Защита от слишком длинного "клюва" на острых внешних углах
        const fallback = {
            x: curr.a.x + curr.nx * halfThick + prev.nx * halfThick,
            y: curr.a.y + curr.ny * halfThick + prev.ny * halfThick
        };
        if (!inter || Math.hypot(inter.x - curr.a.x, inter.y - curr.a.y) > wallThick * 2.5) {
            corners.push(fallback);
        } else {
            corners.push(inter);
        }
    }

    // 3. Заполняем каждый отрезок между углами стык-в-стык
    const borderProps = [];
    for (let i = 0; i < edges.length; i++) {
        const edge = edges[i];
        const startPt = corners[i];
        const endPt = corners[(i + 1) % corners.length];

        const spanX = endPt.x - startPt.x;
        const spanY = endPt.y - startPt.y;
        const spanLen = Math.hypot(spanX, spanY);
        if (spanLen < 8) continue;

        const count = Math.max(1, Math.round(spanLen / spacing));
        const pieceLen = spanLen / count;

        for (let s = 0; s < count; s++) {
            const p0x = startPt.x + edge.dir.x * (s * pieceLen);
            const p0y = startPt.y + edge.dir.y * (s * pieceLen);
            const p1x = startPt.x + edge.dir.x * ((s + 1) * pieceLen);
            const p1y = startPt.y + edge.dir.y * ((s + 1) * pieceLen);

            const midX = (p0x + p1x) * 0.5;
            const midY = (p0y + p1y) * 0.5;
            const p = makeProp(propType, midX, midY, pieceLen, wallThick, edge.angle);
            if (p) {
                p.isBorder = true;
                borderProps.push(p);
            }
        }
    }

    return borderProps;
}

export function parseMap(xmlText) {
    const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('Ошибка в XML карты');
    const root = doc.documentElement;

    const w = +(root.getAttribute('width') || 2000);
    const h = +(root.getAttribute('height') || 1500);

    let boundary = parsePointsAttr(root.getAttribute('boundary'));
    if (boundary.length < 3) {
        const ptEls = root.querySelectorAll('boundary pt');
        if (ptEls.length >= 3) {
            boundary = Array.from(ptEls).map(el => ({
                x: +(el.getAttribute('x') || 0),
                y: +(el.getAttribute('y') || 0)
            }));
        }
    }

    const sectionEls = Array.from(root.querySelectorAll('section'));
    const rawProps = [];

    root.querySelectorAll('prop').forEach(el => {
        const type = el.getAttribute('type');
        const wAttr = el.getAttribute('w');
        const hAttr = el.getAttribute('h');
        const angAttr = el.getAttribute('angle');
        const partEls = Array.from(el.querySelectorAll('part'));

        if (partEls.length > 0) {
            const baseDef = PROPS[type] || {};
            const parts = partEls.map(pe => {
                const pw = pe.getAttribute('w');
                const ph = pe.getAttribute('h');
                const pa = pe.getAttribute('angle');
                const pShape = pe.getAttribute('shape') || 'rect';
                return {
                    x: +(pe.getAttribute('x') || 0),
                    y: +(pe.getAttribute('y') || 0),
                    w: pw === null ? 40 : +pw,
                    h: ph === null ? 40 : +ph,
                    angle: pa === null ? 0 : (+pa * Math.PI) / 180,
                    shape: pShape,
                    color: pe.getAttribute('color') || el.getAttribute('color') || '#4e5852'
                };
            });

            rawProps.push({
                type: type || 'compound',
                x: +(el.getAttribute('x') || 0),
                y: +(el.getAttribute('y') || 0),
                w: wAttr === null ? (baseDef.w || 120) : +wAttr,
                h: hAttr === null ? (baseDef.h || 120) : +hAttr,
                angle: angAttr === null ? 0 : (+angAttr * Math.PI) / 180,
                shape: 'compound',
                solid: el.getAttribute('solid') !== 'false',
                blocksBullets: el.getAttribute('blocksBullets') !== 'false',
                blocksVision: el.getAttribute('blocksVision') !== 'false',
                layer: el.getAttribute('layer') === null ? (baseDef.layer ?? 1) : +el.getAttribute('layer'),
                parts
            });
            return;
        }

        const p = makeProp(
            type,
            +(el.getAttribute('x') || 0),
            +(el.getAttribute('y') || 0),
            wAttr === null ? undefined : +wAttr,
            hAttr === null ? undefined : +hAttr,
            angAttr === null ? 0 : (+angAttr * Math.PI) / 180
        );
        if (p) rawProps.push(p);
    });

    const spawns = Array.from(root.querySelectorAll('spawn')).map(el => ({
        team: el.getAttribute('team') || 'bot',
        x: +el.getAttribute('x') || 0,
        y: +el.getAttribute('y') || 0
    }));

    if (sectionEls.length > 0) {
        const sections = sectionEls.map(se => ({
            x: +(se.getAttribute('x') || 0),
            y: +(se.getAttribute('y') || 0),
            w: +(se.getAttribute('w') || 400),
            h: +(se.getAttribute('h') || 400)
        }));

        const map = buildMapFromSections({
            name: root.getAttribute('name') || 'Карта',
            ground: root.getAttribute('ground') || '#33402f',
            sections,
            props: rawProps,
            spawns
        });
        map.props.sort((a, b) => a.layer - b.layer);
        return map;
    }

    const map = {
        name: root.getAttribute('name') || 'Карта',
        w,
        h,
        ground: root.getAttribute('ground') || '#33402f',
        boundary,
        props: rawProps,
        spawns
    };
    map.props.sort((a, b) => a.layer - b.layer);
    return map;
}

function buildMapFromSections({ name = 'Sectioned Arena', ground = '#273127', sections = [], props = [], spawns = [] }) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const s of sections) {
        minX = Math.min(minX, s.x);
        minY = Math.min(minY, s.y);
        maxX = Math.max(maxX, s.x + s.w);
        maxY = Math.max(maxY, s.y + s.h);
    }

    const shiftX = Number.isFinite(minX) ? -minX : 0;
    const shiftY = Number.isFinite(minY) ? -minY : 0;
    const w = Number.isFinite(maxX - minX) ? Math.ceil(maxX - minX) : 2000;
    const h = Number.isFinite(maxY - minY) ? Math.ceil(maxY - minY) : 1500;

    const normSections = sections.map(s => ({
        x: s.x + shiftX,
        y: s.y + shiftY,
        w: s.w,
        h: s.h
    }));

    const boundary = computeSectionsOutline(normSections);

    const normProps = props.map(p => ({
        layer: 1,
        solid: true,
        blocksBullets: true,
        blocksVision: true,
        angle: 0,
        shape: p.parts ? 'compound' : (p.shape || 'rect'),
        ...p,
        x: (p.x || 0) + shiftX,
        y: (p.y || 0) + shiftY
    }));

    const normSpawns = spawns.map(sp => ({
        ...sp,
        x: (sp.x || 0) + shiftX,
        y: (sp.y || 0) + shiftY
    }));

    return {
        name,
        ground,
        w,
        h,
        sections: normSections,
        boundary,
        props: normProps,
        spawns: normSpawns
    };
}

function computeSectionsOutline(rects) {
    if (!rects || rects.length === 0) return [];

    const eps = 1e-4;
    const pointStrictlyInsideAny = (x, y) => rects.some(
        r => x > r.x + eps && x < r.x + r.w - eps && y > r.y + eps && y < r.y + r.h - eps
    );

    // Отрезок считается внутренним стыком, если обе его стороны примыкают к секциям
    const isSharedInternalEdge = (ax, ay, bx, by) => {
        const mx = (ax + bx) * 0.5;
        const my = (ay + by) * 0.5;
        const horizontal = Math.abs(by - ay) < eps;
        const vertical = Math.abs(bx - ax) < eps;

        if (horizontal) {
            const minX = Math.min(ax, bx) + eps;
            const maxX = Math.max(ax, bx) - eps;
            const touchesAbove = rects.some(
                r => Math.abs((r.y + r.h) - my) < eps && r.x - eps <= minX && (r.x + r.w) + eps >= maxX
            );
            const touchesBelow = rects.some(
                r => Math.abs(r.y - my) < eps && r.x - eps <= minX && (r.x + r.w) + eps >= maxX
            );
            return touchesAbove && touchesBelow;
        }

        if (vertical) {
            const minY = Math.min(ay, by) + eps;
            const maxY = Math.max(ay, by) - eps;
            const touchesLeft = rects.some(
                r => Math.abs((r.x + r.w) - mx) < eps && r.y - eps <= minY && (r.y + r.h) + eps >= maxY
            );
            const touchesRight = rects.some(
                r => Math.abs(r.x - mx) < eps && r.y - eps <= minY && (r.y + r.h) + eps >= maxY
            );
            return touchesLeft && touchesRight;
        }

        return false;
    };

    const rawSegs = [];
    for (const r of rects) {
        const x1 = r.x, y1 = r.y, x2 = r.x + r.w, y2 = r.y + r.h;

        const xs = [x1, x2];
        for (const o of rects) {
            if (o.x > x1 + eps && o.x < x2 - eps) xs.push(o.x);
            if (o.x + o.w > x1 + eps && o.x + o.w < x2 - eps) xs.push(o.x + o.w);
        }
        xs.sort((a, b) => a - b);

        for (const y of [y1, y2]) {
            for (let i = 0; i < xs.length - 1; i++) {
                const ax = xs[i], bx = xs[i + 1];
                if (bx - ax < eps) continue;
                const mx = (ax + bx) * 0.5;
                if (pointStrictlyInsideAny(mx, y)) continue;
                if (isSharedInternalEdge(ax, y, bx, y)) continue;
                rawSegs.push({ x1: ax, y1: y, x2: bx, y2: y });
            }
        }

        const ys = [y1, y2];
        for (const o of rects) {
            if (o.y > y1 + eps && o.y < y2 - eps) ys.push(o.y);
            if (o.y + o.h > y1 + eps && o.y + o.h < y2 - eps) ys.push(o.y + o.h);
        }
        ys.sort((a, b) => a - b);

        for (const x of [x1, x2]) {
            for (let i = 0; i < ys.length - 1; i++) {
                const ay = ys[i], by = ys[i + 1];
                if (by - ay < eps) continue;
                const my = (ay + by) * 0.5;
                if (pointStrictlyInsideAny(x, my)) continue;
                if (isSharedInternalEdge(x, ay, x, by)) continue;
                rawSegs.push({ x1: x, y1: ay, x2: x, y2: by });
            }
        }
    }

    if (rawSegs.length === 0) return [];

    // Дедуплицируем совпадающие внешние отрезки (включая развёрнутые в обратную сторону)
    const segs = [];
    for (const s of rawSegs) {
        const dup = segs.some(existing =>
            (Math.hypot(existing.x1 - s.x1, existing.y1 - s.y1) < 0.5 && Math.hypot(existing.x2 - s.x2, existing.y2 - s.y2) < 0.5) ||
            (Math.hypot(existing.x1 - s.x2, existing.y1 - s.y2) < 0.5 && Math.hypot(existing.x2 - s.x1, existing.y2 - s.y1) < 0.5)
        );
        if (!dup) segs.push(s);
    }

    const used = new Set([0]);
    const poly = [{ x: segs[0].x1, y: segs[0].y1 }];
    let curX = segs[0].x2;
    let curY = segs[0].y2;

    while (used.size < segs.length) {
        poly.push({ x: curX, y: curY });
        let foundIdx = -1;
        let nextX = curX;
        let nextY = curY;

        for (let i = 0; i < segs.length; i++) {
            if (used.has(i)) continue;
            const s = segs[i];
            if (Math.hypot(s.x1 - curX, s.y1 - curY) < 0.5) {
                foundIdx = i;
                nextX = s.x2;
                nextY = s.y2;
                break;
            }
            if (Math.hypot(s.x2 - curX, s.y2 - curY) < 0.5) {
                foundIdx = i;
                nextX = s.x1;
                nextY = s.y1;
                break;
            }
        }

        if (foundIdx === -1) break;
        used.add(foundIdx);
        curX = nextX;
        curY = nextY;
    }

    return poly;
}