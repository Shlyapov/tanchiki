function parsePointsAttr(str) {
    if (!str) return [];
    return str.trim().split(/\s+/).map(pair => {
        const [x, y] = pair.split(',').map(Number);
        return { x: Number.isFinite(x) ? x : 0, y: Number.isFinite(y) ? y : 0 };
    });
}

function pointInPolygon(x, y, poly) {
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

function closestPointOnSegment(px, py, ax, ay, bx, by) {
    const vx = bx - ax, vy = by - ay;
    const lenSq = vx * vx + vy * vy || 1;
    const t = clamp(((px - ax) * vx + (py - ay) * vy) / lenSq, 0, 1);
    return { x: ax + vx * t, y: ay + vy * t };
}

function makeProp(type, x, y, w, h, angle = 0) {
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

function buildBoundaryBorderProps(map) {
    const poly = map.boundary;
    if (!poly || poly.length < 3) return [];
    const borderProps = [];
    const propType = map.borderProp || 'low_wall';
    const def = PROPS[propType];
    if (!def) return [];

    // Считаем центр полигона, чтобы сдвинуть стену чуть внутрь контура
    let cx = 0, cy = 0;
    for (const pt of poly) {
        cx += pt.x;
        cy += pt.y;
    }
    cx /= poly.length;
    cy /= poly.length;

    const spacing = map.borderSpacing || (def.w || 110);
    const inset = ((def.h || def.w || 32) * 0.45);

    for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const segLen = Math.hypot(dx, dy);
        if (segLen < 30) continue;

        const segAngle = Math.atan2(dy, dx);
        // Нормаль, направленная внутрь полигона
        let nx = -dy / segLen;
        let ny = dx / segLen;
        const midX = (a.x + b.x) * 0.5;
        const midY = (a.y + b.y) * 0.5;
        if ((cx - midX) * nx + (cy - midY) * ny < 0) {
            nx = -nx;
            ny = -ny;
        }

        const count = Math.max(1, Math.round(segLen / spacing));
        const segPieceLen = segLen / count;

        for (let s = 0; s < count; s++) {
            const centerDist = (s + 0.5) * segPieceLen;
            const px = a.x + (dx / segLen) * centerDist + nx * inset;
            const py = a.y + (dy / segLen) * centerDist + ny * inset;

            // Для прямоугольных сегментов растягиваем w по длине кусочка, чтобы не было дыр
            const pieceW = def.shape === 'rect' ? Math.max(24, segPieceLen - 2) : undefined;
            const p = makeProp(propType, px, py, pieceW, undefined, segAngle);
            if (p) {
                p.isBorder = true;
                borderProps.push(p);
            }
        }
    }
    return borderProps;
}

function parseMap(xmlText) {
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

    const map = {
        name: root.getAttribute('name') || 'Карта',
        w,
        h,
        ground: root.getAttribute('ground') || '#33402f',
        borderProp: root.getAttribute('borderProp') || 'low_wall',
        borderSpacing: +(root.getAttribute('borderSpacing') || 115),
        boundary,
        props: [],
        spawns: []
    };

    root.querySelectorAll('spawn').forEach(el => {
        map.spawns.push({
            team: el.getAttribute('team') || 'bot',
            x: +el.getAttribute('x') || 0,
            y: +el.getAttribute('y') || 0
        });
    });

    root.querySelectorAll('prop').forEach(el => {
        const wAttr = el.getAttribute('w');
        const hAttr = el.getAttribute('h');
        const angAttr = el.getAttribute('angle');
        const p = makeProp(
            el.getAttribute('type'),
            +(el.getAttribute('x') || 0),
            +(el.getAttribute('y') || 0),
            wAttr === null ? undefined : +wAttr,
            hAttr === null ? undefined : +hAttr,
            angAttr === null ? 0 : (+angAttr * Math.PI) / 180
        );
        if (p) map.props.push(p);
    });

    if (map.boundary.length >= 3 && root.getAttribute('autoBorder') !== 'false') {
        map.props.push(...buildBoundaryBorderProps(map));
    }

    map.props.sort((a, b) => a.layer - b.layer);
    return map;
}