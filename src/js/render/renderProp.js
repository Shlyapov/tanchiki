import { TAU, rrect } from '../utils.js';

export function drawMapProp(c, p) {
    if (!p || p.isBorder) return;

    // Отрисовка Compound (сложных объектов из XML)
    if (p.shape === 'compound' && Array.isArray(p.parts)) {
        c.save();
        c.translate(p.x || 0, p.y || 0);
        c.rotate(p.angle || 0);

        for (const part of p.parts) {
            const px = part.x || 0;
            const py = part.y || 0;
            const pang = part.angle || 0;
            const baseFill = part.color || p.color || '#4a4f57';

            c.save();
            c.translate(px, py);
            c.rotate(pang);

            if (part.shape === 'circle') {
                const r = part.r || ((part.w || 24) / 2);
                c.fillStyle = 'rgba(0,0,0,0.35)';
                c.beginPath(); c.arc(6, 6, r, 0, TAU); c.fill();
                c.fillStyle = baseFill;
                c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
                c.strokeStyle = '#25282c'; c.lineWidth = 3.5; c.stroke();
            } else {
                const w = part.w || 80, h = part.h || 80;
                const x = -w / 2, y = -h / 2;
                c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(x + 7, y + 7, w, h);
                c.fillStyle = baseFill; c.fillRect(x, y, w, h);
                c.strokeStyle = '#25282c'; c.lineWidth = 4; c.strokeRect(x, y, w, h);
                if (w > 44 && h > 44) {
                    c.strokeStyle = 'rgba(255,255,255,0.09)'; c.lineWidth = 2;
                    c.strokeRect(x + 9, y + 9, w - 18, h - 18);
                }
            }
            c.restore();
        }
        c.fillStyle = '#34373c'; c.fillRect(-14, -14, 28, 28);
        c.strokeStyle = '#222428'; c.lineWidth = 2.5; c.strokeRect(-14, -14, 28, 28);
        c.restore();
        return;
    }

    if (!p.angle) {
        renderPropShape(c, p, p.x, p.y);
    } else {
        c.save();
        c.translate(p.x, p.y);
        c.rotate(p.angle);
        renderPropShape(c, p, 0, 0);
        c.restore();
    }
}

function renderPropShape(c, p, x, y) {
    const type = p.type;
    const w = p.w, h = p.h;

    switch (type) {
        case 'road':
            c.fillStyle = '#2a2a2a'; c.fillRect(x - w / 2, y - h / 2, w, h);
            c.strokeStyle = '#1f1f1f'; c.lineWidth = 4; c.strokeRect(x - w / 2, y - h / 2, w, h);
            c.strokeStyle = '#555555'; c.lineWidth = 3; c.setLineDash([20, 15]);
            c.beginPath();
            if (w >= h) { c.moveTo(x - w / 2, y); c.lineTo(x + w / 2, y); } 
            else { c.moveTo(x, y - h / 2); c.lineTo(x, y + h / 2); }
            c.stroke(); c.setLineDash([]);
            break;
        case 'concrete_pad':
            c.fillStyle = '#363b38'; c.fillRect(x - w / 2, y - h / 2, w, h);
            c.strokeStyle = 'rgba(255, 255, 255, 0.08)'; c.lineWidth = 2;
            c.strokeRect(x - w / 2 + 6, y - h / 2 + 6, w - 12, h - 12);
            c.strokeStyle = 'rgba(0, 0, 0, 0.25)'; c.beginPath();
            c.moveTo(x, y - h / 2); c.lineTo(x, y + h / 2);
            c.moveTo(x - w / 2, y); c.lineTo(x + w / 2, y); c.stroke();
            break;
        case 'trench':
            c.fillStyle = 'rgba(24, 21, 17, 0.72)'; rrect(c, x - w / 2, y - h / 2, w, h, 8); c.fill();
            c.strokeStyle = 'rgba(92, 78, 58, 0.45)'; c.lineWidth = 2; c.stroke();
            break;
        case 'bridge':
            c.fillStyle = '#5c4632'; c.fillRect(x - w / 2, y - h / 2, w, h);
            c.strokeStyle = '#3b2c1e'; c.lineWidth = 2;
            if (w >= h) {
                for (let px = x - w / 2 + 12; px < x + w / 2 - 6; px += 14) {
                    c.beginPath(); c.moveTo(px, y - h / 2); c.lineTo(px, y + h / 2); c.stroke();
                }
                c.fillStyle = '#473626'; c.fillRect(x - w / 2, y - h / 2, w, 8); c.fillRect(x - w / 2, y + h / 2 - 8, w, 8);
            } else {
                for (let py = y - h / 2 + 12; py < y + h / 2 - 6; py += 14) {
                    c.beginPath(); c.moveTo(x - w / 2, py); c.lineTo(x + w / 2, py); c.stroke();
                }
                c.fillStyle = '#473626'; c.fillRect(x - w / 2, y - h / 2, 8, h); c.fillRect(x + w / 2 - 8, y - h / 2, 8, h);
            }
            break;
        case 'tracks':
            c.fillStyle = '#3b3734'; c.fillRect(x - w / 2, y - h / 2, w, h);
            if (w >= h) {
                c.fillStyle = '#261e18';
                for (let px = x - w / 2 + 8; px < x + w / 2 - 8; px += 18) { c.fillRect(px, y - h / 2 + 10, 7, h - 20); }
                c.fillStyle = '#7c8288'; c.fillRect(x - w / 2, y - h / 2 + 18, w, 4); c.fillRect(x - w / 2, y + h / 2 - 22, w, 4);
            } else {
                c.fillStyle = '#261e18';
                for (let py = y - h / 2 + 8; py < y + h / 2 - 8; py += 18) { c.fillRect(x - w / 2 + 10, py, w - 20, 7); }
                c.fillStyle = '#7c8288'; c.fillRect(x - w / 2 + 18, y - h / 2, 4, h); c.fillRect(x + w / 2 - 22, y - h / 2, 4, h);
            }
            break;
        case 'mud':
            c.fillStyle = 'rgba(42, 33, 24, 0.75)'; c.beginPath(); c.arc(x, y, w / 2, 0, TAU); c.fill();
            c.fillStyle = 'rgba(28, 21, 15, 0.65)'; c.beginPath(); c.arc(x + w * 0.08, y - w * 0.06, w * 0.32, 0, TAU); c.fill();
            break;
        case 'water':
            c.fillStyle = 'rgba(46, 108, 138, 0.65)'; rrect(c, x - w / 2, y - h / 2, w, h, 14); c.fill();
            c.strokeStyle = 'rgba(130, 195, 220, 0.35)'; c.lineWidth = 3; c.stroke();
            break;
        case 'building':
            c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(x - w / 2 + 8, y - h / 2 + 8, w, h);
            c.fillStyle = '#474b52'; c.fillRect(x - w / 2, y - h / 2, w, h);
            c.strokeStyle = '#25282c'; c.lineWidth = 4; c.strokeRect(x - w / 2, y - h / 2, w, h);
            c.strokeStyle = '#5a5f68'; c.lineWidth = 2; c.strokeRect(x - w / 2 + 10, y - h / 2 + 10, w - 20, h - 20);
            c.fillStyle = '#34373c'; c.fillRect(x - 16, y - 16, 32, 32);
            c.strokeStyle = '#222428'; c.strokeRect(x - 16, y - 16, 32, 32);
            break;
        case 'bunker':
            c.fillStyle = 'rgba(0,0,0,0.4)'; rrect(c, x - w / 2 + 6, y - h / 2 + 6, w, h, 12); c.fill();
            c.fillStyle = '#525754'; rrect(c, x - w / 2, y - h / 2, w, h, 12); c.fill();
            c.strokeStyle = '#2d302e'; c.lineWidth = 4; c.stroke();
            c.fillStyle = '#3c403e'; c.beginPath(); c.arc(x, y, Math.min(w, h) * 0.26, 0, TAU); c.fill();
            c.strokeStyle = '#222524'; c.lineWidth = 3; c.stroke();
            break;
        case 'container':
            c.fillStyle = 'rgba(0,0,0,0.35)'; rrect(c, x - w / 2 + 5, y - h / 2 + 5, w, h, 4); c.fill();
            c.fillStyle = '#395d7a'; rrect(c, x - w / 2, y - h / 2, w, h, 4); c.fill();
            c.strokeStyle = '#21384a'; c.lineWidth = 3; c.stroke();
            c.strokeStyle = 'rgba(165, 210, 240, 0.22)'; c.lineWidth = 2;
            if (w >= h) {
                for (let gx = x - w / 2 + 14; gx < x + w / 2 - 10; gx += 14) {
                    c.beginPath(); c.moveTo(gx, y - h / 2 + 5); c.lineTo(gx, y + h / 2 - 5); c.stroke();
                }
            } else {
                for (let gy = y - h / 2 + 14; gy < y + h / 2 - 10; gy += 14) {
                    c.beginPath(); c.moveTo(x - w / 2 + 5, gy); c.lineTo(x + w / 2 - 5, gy); c.stroke();
                }
            }
            break;
        case 'wall':
            c.fillStyle = 'rgba(0,0,0,0.3)'; rrect(c, x - w / 2 + 4, y - h / 2 + 4, w, h, 3); c.fill();
            c.fillStyle = '#5c5f66'; rrect(c, x - w / 2, y - h / 2, w, h, 3); c.fill();
            c.strokeStyle = '#36393f'; c.lineWidth = 3; c.stroke();
            break;
        case 'low_wall':
            c.fillStyle = '#686d73'; rrect(c, x - w / 2, y - h / 2, w, h, 4); c.fill();
            c.strokeStyle = '#3b3e42'; c.lineWidth = 2.5; c.stroke();
            c.fillStyle = '#d4a338'; c.fillRect(x - w / 2 + 8, y - 3, 14, 6); c.fillRect(x + w / 2 - 22, y - 3, 14, 6);
            break;
        case 'dragon_teeth':
            c.fillStyle = 'rgba(0,0,0,0.28)'; c.beginPath(); c.arc(x + 3, y + 3, w / 2, 0, TAU); c.fill();
            c.fillStyle = '#66696e'; c.beginPath(); c.arc(x, y, w / 2, 0, TAU); c.fill();
            c.strokeStyle = '#3a3c40'; c.lineWidth = 2.5; c.stroke();
            c.fillStyle = '#4a4d52'; c.beginPath(); c.arc(x, y, w * 0.225, 0, TAU); c.fill();
            break;
        case 'ruins':
            c.fillStyle = '#4a4642'; rrect(c, x - w / 2, y - h / 2, w, h, 6); c.fill();
            c.strokeStyle = '#2e2b28'; c.lineWidth = 2; c.setLineDash([10, 6]); c.stroke(); c.setLineDash([]);
            c.fillStyle = '#635e59'; c.fillRect(x - w / 2 + 10, y - h / 2 + 10, w * 0.3, h * 0.35);
            c.fillRect(x + w * 0.05, y - h / 2 + h * 0.45, w * 0.3, h * 0.35);
            break;
        case 'sandbags':
            c.fillStyle = '#9c8a65'; rrect(c, x - w / 2, y - h / 2, w, h, 8); c.fill();
            c.strokeStyle = '#5e523a'; c.lineWidth = 2.5; c.stroke();
            c.beginPath();
            if (w >= h) {
                c.moveTo(x - w / 2, y); c.lineTo(x + w / 2, y);
                for (let sx = x - w / 2 + 20; sx < x + w / 2 - 10; sx += 20) { c.moveTo(sx, y - h / 2); c.lineTo(sx, y + h / 2); }
            } else {
                c.moveTo(x, y - h / 2); c.lineTo(x, y + h / 2);
                for (let sy = y - h / 2 + 20; sy < y + h / 2 - 10; sy += 20) { c.moveTo(x - w / 2, sy); c.lineTo(x + w / 2, sy); }
            }
            c.stroke();
            break;
        case 'barricade':
            c.fillStyle = '#7d562b'; rrect(c, x - w / 2, y - h / 2, w, h, 4); c.fill();
            c.strokeStyle = '#473016'; c.lineWidth = 2.5; c.stroke();
            c.fillStyle = '#d6a638'; c.fillRect(x - w / 2 + 10, y - h / 2 + 5, 16, h - 10); c.fillRect(x + w / 2 - 26, y - h / 2 + 5, 16, h - 10);
            break;
        case 'crate':
            c.fillStyle = '#8a6334'; rrect(c, x - w / 2, y - h / 2, w, h, 3); c.fill();
            c.strokeStyle = '#523819'; c.lineWidth = 3; c.stroke();
            c.beginPath(); c.moveTo(x - w / 2 + 4, y - h / 2 + 4); c.lineTo(x + w / 2 - 4, y + h / 2 - 4); c.stroke();
            break;
        case 'barrel':
            c.fillStyle = '#a8322d'; c.beginPath(); c.arc(x, y, w / 2, 0, TAU); c.fill();
            c.strokeStyle = '#591815'; c.lineWidth = 3; c.stroke();
            c.fillStyle = '#d9534f'; c.beginPath(); c.arc(x - 3, y - 3, w * 0.22, 0, TAU); c.fill();
            break;
        case 'tree':
            c.fillStyle = 'rgba(0,0,0,0.28)'; c.beginPath(); c.arc(x + 5, y + 5, w / 2, 0, TAU); c.fill();
            c.fillStyle = '#26492b'; c.beginPath(); c.arc(x, y, w / 2, 0, TAU); c.fill();
            c.fillStyle = '#35663c'; c.beginPath(); c.arc(x - w * 0.1, y - w * 0.1, w * 0.34, 0, TAU); c.fill();
            break;
        case 'bush':
            c.fillStyle = 'rgba(42, 82, 45, 0.78)'; c.beginPath(); c.arc(x, y, w / 2, 0, TAU); c.fill();
            c.fillStyle = 'rgba(58, 107, 61, 0.65)'; c.beginPath(); c.arc(x + 8, y - 6, w * 0.32, 0, TAU); c.fill();
            break;
        default:
            // Фоллбек для неизвестных пропов
            c.fillStyle = '#ff00ff'; c.fillRect(x - w / 2, y - h / 2, w, h);
    }
}