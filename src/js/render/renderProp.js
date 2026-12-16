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
                c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(x + 10, y + 10, w, h);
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
        renderPropShape(c, p, p.x, p.y, p.angle);
    } else {
        c.save();
        c.translate(p.x, p.y);
        c.rotate(p.angle);
        renderPropShape(c, p, 0, 0);
        c.restore();
    }
}

function renderPropShape(c, p, x, y, angle) {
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
            c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(x - w / 2 + 10, y - h / 2 + 10, w, h);
            c.fillStyle = '#474b52'; c.fillRect(x - w / 2, y - h / 2, w, h);
            c.strokeStyle = '#25282c'; c.lineWidth = 4; c.strokeRect(x - w / 2, y - h / 2, w, h);
            c.strokeStyle = '#5a5f68'; c.lineWidth = 2; c.strokeRect(x - w / 2 + 10, y - h / 2 + 10, w - 20, h - 20);
            c.fillStyle = '#34373c'; c.fillRect(x - 16, y - 16, 32, 32);
            c.strokeStyle = '#222428'; c.strokeRect(x - 16, y - 16, 32, 32);
            break;
        case 'bunker':
            c.fillStyle = 'rgba(0,0,0,0.4)'; rrect(c, x - w / 2 + 10, y - h / 2 + 10, w, h, 12); c.fill();
            c.fillStyle = '#525754'; rrect(c, x - w / 2, y - h / 2, w, h, 12); c.fill();
            c.strokeStyle = '#2d302e'; c.lineWidth = 4; c.stroke();
            c.fillStyle = '#3c403e'; c.beginPath(); c.arc(x, y, Math.min(w, h) * 0.26, 0, TAU); c.fill();
            c.strokeStyle = '#222524'; c.lineWidth = 3; c.stroke();
            break;
        case 'container':
            c.fillStyle = 'rgba(0,0,0,0.35)'; rrect(c, x - w / 2 + 10, y - h / 2 + 10, w, h, 4); c.fill();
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
            c.fillStyle = 'rgba(0,0,0,0.3)'; rrect(c, x - w / 2 +10, y - h / 2 +((angle >= 0) ? 10 : -10), w, h, 3); c.fill();
            c.fillStyle = '#5c5f66'; rrect(c, x - w / 2, y - h / 2, w, h, 3); c.fill();
            c.strokeStyle = '#36393f'; c.lineWidth = 3; c.stroke();
            break;
        case 'low_wall':
            c.fillStyle = 'rgba(0,0,0,0.3)'; rrect(c, x - w / 2 +15, y - h / 2 +((angle >= 0) ? 10 : -10), w, h, 3); c.fill();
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
            c.fillStyle = 'rgba(0,0,0,0.3)'; rrect(c, x - w / 2 + 10, y - h / 2 +((angle >= 0) ? 10 : -10), w, h, 3); c.fill();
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
            c.fillStyle = 'rgba(0,0,0,0.3)'; rrect(c, x - w / 2 + 10, y - h / 2 + 10, w, h, 3); c.fill();
            c.fillStyle = '#8a6334'; rrect(c, x - w / 2, y - h / 2, w, h, 3); c.fill();
            c.strokeStyle = '#523819'; c.lineWidth = 3; c.stroke();
            c.beginPath(); c.moveTo(x - w / 2 + 4, y - h / 2 + 4); c.lineTo(x + w / 2 - 4, y + h / 2 - 4); c.stroke();
            break;
        case 'barrel':
            c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.arc(x+10, y+10, w / 2, 0, TAU); c.fill();
            c.fillStyle = '#a8322d'; c.beginPath(); c.arc(x, y, w / 2, 0, TAU); c.fill(); 
            c.strokeStyle = '#591815'; c.lineWidth = 3; c.stroke();
            c.fillStyle = '#d9534f'; c.beginPath(); c.arc(x - 3, y - 3, w * 0.22, 0, TAU); c.fill();
            break;
        case 'tree':
            c.fillStyle = 'rgba(0,0,0,0.28)'; c.beginPath(); c.arc(x + 10, y + 10, w / 2, 0, TAU); c.fill();
            c.fillStyle = '#26492b'; c.beginPath(); c.arc(x, y, w / 2, 0, TAU); c.fill();
            c.fillStyle = '#35663c'; c.beginPath(); c.arc(x - w * 0.1, y - w * 0.1, w * 0.34, 0, TAU); c.fill();
            break;
        case 'bush':
            c.fillStyle = 'rgba(42, 82, 45, 0.78)'; c.beginPath(); c.arc(x, y, w / 2, 0, TAU); c.fill();
            c.fillStyle = 'rgba(58, 107, 61, 0.65)'; c.beginPath(); c.arc(x + 8, y - 6, w * 0.32, 0, TAU); c.fill();
            break;

        // --- FIX: pillbox (used by citadel.xml) ---
        case 'pillbox':
            c.fillStyle = 'rgba(0,0,0,0.4)'; c.beginPath(); c.arc(x + 10, y + 10, w / 2, 0, TAU); c.fill();
            c.fillStyle = '#5a5e5b'; c.beginPath(); c.arc(x, y, w / 2, 0, TAU); c.fill();
            c.strokeStyle = '#2d302e'; c.lineWidth = 4; c.stroke();
            c.fillStyle = '#4a4e4b'; c.beginPath(); c.arc(x, y, w * 0.32, 0, TAU); c.fill();
            c.strokeStyle = '#222524'; c.lineWidth = 2.5; c.stroke();
            c.fillStyle = '#121412'; c.fillRect(x - w * 0.28, y - 4, w * 0.56, 8); // firing slit
            break;

        // --- fence: two rails + vertical posts ---
        case 'fence': {
            const horizontal = w >= h;
            c.strokeStyle = '#6a6a6a'; c.lineWidth = 2.5;
            if (horizontal) {
                c.beginPath();
                c.moveTo(x - w / 2, y - h / 2 + 2); c.lineTo(x + w / 2, y - h / 2 + 2);
                c.moveTo(x - w / 2, y + h / 2 - 2); c.lineTo(x + w / 2, y + h / 2 - 2);
                c.stroke();
                for (let px = x - w / 2 + 8; px <= x + w / 2 - 4; px += 18) {
                    c.beginPath(); c.moveTo(px, y - h / 2); c.lineTo(px, y + h / 2); c.stroke();
                }
            } else {
                c.beginPath();
                c.moveTo(x - w / 2 + 2, y - h / 2); c.lineTo(x - w / 2 + 2, y + h / 2);
                c.moveTo(x + w / 2 - 2, y - h / 2); c.lineTo(x + w / 2 - 2, y + h / 2);
                c.stroke();
                for (let py = y - h / 2 + 8; py <= y + h / 2 - 4; py += 18) {
                    c.beginPath(); c.moveTo(x - w / 2, py); c.lineTo(x + w / 2, py); c.stroke();
                }
            }
            break;
        }

        // --- gate: heavy steel door with rivets ---
        case 'gate':
            c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(x - w / 2 + 10, y - h / 2 + 10, w, h);
            c.fillStyle = '#3d4348'; c.fillRect(x - w / 2, y - h / 2, w, h);
            c.strokeStyle = '#1a1d20'; c.lineWidth = 3; c.strokeRect(x - w / 2, y - h / 2, w, h);
            c.fillStyle = '#5a6168';
            for (let i = 0; i < 6; i++) {
                const rx = x - w / 2 + 8 + i * (w - 16) / 5;
                c.beginPath(); c.arc(rx, y - h / 2 + 4, 2, 0, TAU); c.fill();
                c.beginPath(); c.arc(rx, y + h / 2 - 4, 2, 0, TAU); c.fill();
            }
            c.strokeStyle = '#1a1d20'; c.lineWidth = 1.5;
            c.beginPath(); c.moveTo(x, y - h / 2); c.lineTo(x, y + h / 2); c.stroke();
            break;
        
        // --- jersey barrier: trapezoid with hazard stripes ---
        case 'jersey_barrier': {
            const topW = w * 0.7;
            c.fillStyle = 'rgba(0,0,0,0.35)';
            c.beginPath();
            c.moveTo(x - topW / 2 + 4, y - h / 2 + 4);
            c.lineTo(x + topW / 2 + 4, y - h / 2 + 4);
            c.lineTo(x + w / 2 + 4, y + h / 2 + 4);
            c.lineTo(x - w / 2 + 4, y + h / 2 + 4);
            c.closePath(); c.fill();
            c.fillStyle = '#8a8d8f';
            c.beginPath();
            c.moveTo(x - topW / 2, y - h / 2);
            c.lineTo(x + topW / 2, y - h / 2);
            c.lineTo(x + w / 2, y + h / 2);
            c.lineTo(x - w / 2, y + h / 2);
            c.closePath(); c.fill();
            c.strokeStyle = '#4a4d50'; c.lineWidth = 2; c.stroke();
            c.fillStyle = '#c9a13a';
            for (let i = 0; i < 5; i++) {
                const sx = x - topW / 2 + (i / 5) * topW;
                c.fillRect(sx + topW * 0.04, y - h / 2 + 2, topW / 12, 6);
            }
            break;
        }

        // --- pipe: metal tube with flanges ---
        case 'pipe': {
            const horizontal = w >= h;
            c.fillStyle = 'rgba(0,0,0,0.35)';
            if (horizontal) c.fillRect(x - w / 2, y - h / 2 + 10, w, h);
            else c.fillRect(x - w / 2 + 10, y - h / 2, w, h);
            c.fillStyle = '#6b7378';
            c.fillRect(x - w / 2, y - h / 2, w, h);
            c.strokeStyle = '#3a4147'; c.lineWidth = 3;
            c.strokeRect(x - w / 2, y - h / 2, w, h);
            c.fillStyle = 'rgba(255,255,255,0.15)';
            if (horizontal) c.fillRect(x - w / 2 + 4, y - h / 2 + 4, w - 8, h * 0.25);
            else c.fillRect(x - w / 2 + 4, y - h / 2 + 4, w * 0.25, h - 8);
            c.fillStyle = '#4a5157';
            if (horizontal) {
                for (let px = x - w / 2 + 30; px < x + w / 2 - 10; px += 60)
                    c.fillRect(px, y - h / 2 - 2, 8, h + 4);
            } else {
                for (let py = y - h / 2 + 30; py < y + h / 2 - 10; py += 60)
                    c.fillRect(x - w / 2 - 2, py, w + 4, 8);
            }
            break;
        }

        // --- silo ---
        case 'silo':
            c.fillStyle = 'rgba(0,0,0,0.4)'; c.beginPath(); c.arc(x + 10, y + 10, w / 2, 0, TAU); c.fill();
            c.fillStyle = '#8a9397'; c.beginPath(); c.arc(x, y, w / 2, 0, TAU); c.fill();
            c.strokeStyle = '#3a4147'; c.lineWidth = 4; c.stroke();
            c.strokeStyle = '#5a6167'; c.lineWidth = 2.5;
            c.beginPath(); c.arc(x, y, w * 0.38, 0, TAU); c.stroke();
            c.beginPath(); c.arc(x, y, w * 0.26, 0, TAU); c.stroke();
            c.fillStyle = '#6a7378'; c.beginPath(); c.arc(x, y, w * 0.18, 0, TAU); c.fill();
            c.strokeStyle = '#3a4147'; c.lineWidth = 2; c.stroke();
            c.fillStyle = '#4a5157';
            for (let i = 0; i < 8; i++) {
                const ang = (i / 8) * TAU;
                c.beginPath();
                c.arc(x + Math.cos(ang) * w * 0.42, y + Math.sin(ang) * w * 0.42, 3, 0, TAU);
                c.fill();
            }
            break;
        
        // --- fuel tank (explosive cover) ---
        case 'fuel_tank':
            c.fillStyle = 'rgba(0,0,0,0.4)'; c.beginPath(); c.arc(x + 10, y + 10, w / 2, 0, TAU); c.fill();
            c.fillStyle = '#b53a2f'; c.beginPath(); c.arc(x, y, w / 2, 0, TAU); c.fill();
            c.strokeStyle = '#5c1a14'; c.lineWidth = 4; c.stroke();
            c.save(); c.translate(x, y); c.rotate(Math.PI / 4);
            c.fillStyle = '#e8c34a'; c.fillRect(-w * 0.18, -w * 0.18, w * 0.36, w * 0.36);
            c.strokeStyle = '#1a1a1a'; c.lineWidth = 2; c.strokeRect(-w * 0.18, -w * 0.18, w * 0.36, w * 0.36);
            c.restore();
            c.fillStyle = '#1a1a1a';
            c.beginPath();
            c.moveTo(x, y - w * 0.12);
            c.quadraticCurveTo(x + w * 0.1, y - w * 0.02, x + w * 0.04, y + w * 0.08);
            c.quadraticCurveTo(x, y + w * 0.12, x - w * 0.04, y + w * 0.08);
            c.quadraticCurveTo(x - w * 0.1, y - w * 0.02, x, y - w * 0.12);
            c.fill();
            c.fillStyle = '#5c1a14';
            for (let i = 0; i < 12; i++) {
                const ang = (i / 12) * TAU;
                c.beginPath();
                c.arc(x + Math.cos(ang) * w * 0.44, y + Math.sin(ang) * w * 0.44, 2.5, 0, TAU);
                c.fill();
            }
            break;
        
        // --- generator ---
        case 'generator':
            c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(x - w / 2 + 10, y - h / 2 + 10, w, h);
            c.fillStyle = '#4a5a3a'; c.fillRect(x - w / 2, y - h / 2, w, h);
            c.strokeStyle = '#2a3320'; c.lineWidth = 3; c.strokeRect(x - w / 2, y - h / 2, w, h);
            c.fillStyle = '#1f2418';
            for (let i = 0; i < 4; i++)
                c.fillRect(x - w / 2 + 6, y - h / 2 + 6 + i * 5, w * 0.55, 3);
            c.fillStyle = '#e8c34a';
            c.fillRect(x + w * 0.12, y - h * 0.3, w * 0.25, h * 0.35);
            c.fillStyle = '#1a1a1a';
            c.fillRect(x + w * 0.2, y - h * 0.22, w * 0.09, h * 0.2);
            c.fillStyle = '#2a3320';
            c.fillRect(x - w / 2 + 6, y - h / 2 - 4, 5, 6);
            break;
        
        // --- cable drum ---
        case 'cable_drum':
            c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.arc(x + 10, y + 10, w / 2, 0, TAU); c.fill();
            c.fillStyle = '#8a6a3a'; c.beginPath(); c.arc(x, y, w / 2, 0, TAU); c.fill();
            c.strokeStyle = '#4a3620'; c.lineWidth = 3; c.stroke();
            c.strokeStyle = '#4a3620'; c.lineWidth = 2;
            c.beginPath();
            c.moveTo(x - w * 0.35, y - w * 0.35); c.lineTo(x + w * 0.35, y + w * 0.35);
            c.moveTo(x + w * 0.35, y - w * 0.35); c.lineTo(x - w * 0.35, y + w * 0.35);
            c.stroke();
            c.fillStyle = '#5a4530'; c.beginPath(); c.arc(x, y, w * 0.14, 0, TAU); c.fill();
            c.strokeStyle = '#2a1f12'; c.lineWidth = 2; c.stroke();
            c.strokeStyle = '#1a1a1a'; c.lineWidth = 2;
            c.beginPath(); c.arc(x, y, w * 0.32, 0, TAU); c.stroke();
            break;
        
        // --- watchtower ---
        case 'watchtower':
            c.fillStyle = 'rgba(0,0,0,0.4)'; c.beginPath(); c.arc(x + 10, y + 10, w / 2, 0, TAU); c.fill();
            c.fillStyle = '#6a5a3a'; c.beginPath(); c.arc(x, y, w / 2, 0, TAU); c.fill();
            c.strokeStyle = '#3a2f1e'; c.lineWidth = 4; c.stroke();
            c.strokeStyle = '#3a2f1e'; c.lineWidth = 2.5;
            c.beginPath();
            c.moveTo(x - w * 0.3, y - w * 0.3); c.lineTo(x + w * 0.3, y + w * 0.3);
            c.moveTo(x + w * 0.3, y - w * 0.3); c.lineTo(x - w * 0.3, y + w * 0.3);
            c.stroke();
            c.fillStyle = '#8a7a5a'; c.beginPath(); c.arc(x, y, w * 0.3, 0, TAU); c.fill();
            c.strokeStyle = '#3a2f1e'; c.lineWidth = 2; c.stroke();
            c.strokeStyle = '#8a7a5a'; c.lineWidth = 1.5;
            for (let i = 0; i < 6; i++) {
                const ang = (i / 6) * TAU;
                c.beginPath();
                c.moveTo(x + Math.cos(ang) * w * 0.3, y + Math.sin(ang) * w * 0.3);
                c.lineTo(x + Math.cos(ang) * w * 0.42, y + Math.sin(ang) * w * 0.42);
                c.stroke();
            }
            break;
        
        // --- billboard (horizontal default; supports vertical) ---
        case 'billboard':
            if (w >= h) {
                c.fillStyle = '#4a4a4a';
                c.fillRect(x - w * 0.35, y - h * 0.5, 5, h);
                c.fillRect(x + w * 0.35 - 5, y - h * 0.5, 5, h);
                c.fillStyle = '#e8e0d0'; c.fillRect(x - w / 2, y - h / 2, w, h * 0.65);
                c.strokeStyle = '#3a3a3a'; c.lineWidth = 2;
                c.strokeRect(x - w / 2, y - h / 2, w, h * 0.65);
                c.fillStyle = '#b53a2f'; c.fillRect(x - w * 0.4, y - h * 0.4, w * 0.35, h * 0.45);
                c.fillStyle = '#3a5a8a'; c.fillRect(x - w * 0.02, y - h * 0.4, w * 0.4, h * 0.45);
            } else {
                c.fillStyle = '#e8e0d0'; c.fillRect(x - w / 2, y - h * 0.4, w, h * 0.5);
                c.strokeStyle = '#3a3a3a'; c.lineWidth = 2;
                c.strokeRect(x - w / 2, y - h * 0.4, w, h * 0.5);
                c.fillStyle = '#4a4a4a'; c.fillRect(x - 3, y + h * 0.1, 6, h * 0.35);
                c.fillStyle = '#b53a2f'; c.fillRect(x - w * 0.4, y - h * 0.35, w * 0.35, h * 0.4);
                c.fillStyle = '#3a5a8a'; c.fillRect(x, y - h * 0.35, w * 0.4, h * 0.4);
            }
            break;
        
        // --- truck wreck ---
        case 'truck_wreck': {
            const horizontal = w >= h;
            c.fillStyle = 'rgba(0,0,0,0.4)'; c.fillRect(x - w / 2 + 10, y - h / 2 + 10, w, h);
            if (horizontal) {
                c.fillStyle = '#5a6a5a'; c.fillRect(x - w / 2, y - h / 2, w * 0.7, h);
                c.strokeStyle = '#2a332a'; c.lineWidth = 2.5; c.strokeRect(x - w / 2, y - h / 2, w * 0.7, h);
                c.fillStyle = '#6a7a6a'; c.fillRect(x + w * 0.05, y - h / 2 + 6, w * 0.4, h - 12);
                c.strokeStyle = '#2a332a'; c.strokeRect(x + w * 0.05, y - h / 2 + 6, w * 0.4, h - 12);
                c.fillStyle = '#1a2a2a'; c.fillRect(x + w * 0.3, y - h / 2 + 10, w * 0.12, h - 20);
                c.strokeStyle = '#1a1a1a'; c.lineWidth = 1.5;
                c.beginPath(); c.moveTo(x - w * 0.3, y); c.lineTo(x - w * 0.1, y + 6); c.stroke();
                c.beginPath(); c.moveTo(x + w * 0.15, y - h * 0.3); c.lineTo(x + w * 0.25, y - h * 0.15); c.stroke();
            } else {
                c.fillStyle = '#5a6a5a'; c.fillRect(x - w / 2, y - h / 2, w, h * 0.7);
                c.strokeStyle = '#2a332a'; c.lineWidth = 2.5; c.strokeRect(x - w / 2, y - h / 2, w, h * 0.7);
                c.fillStyle = '#6a7a6a'; c.fillRect(x - w / 2 + 6, y + h * 0.05, w - 12, h * 0.4);
                c.strokeStyle = '#2a332a'; c.strokeRect(x - w / 2 + 6, y + h * 0.05, w - 12, h * 0.4);
                c.fillStyle = '#1a2a2a'; c.fillRect(x - w / 2 + 10, y + h * 0.3, w - 20, h * 0.12);
            }
            break;
        }

        // --- rubble (soft cover pile) ---
        case 'rubble':
            c.fillStyle = 'rgba(0,0,0,0.25)'; c.beginPath(); c.arc(x + 10, y + 10, w / 2, 0, TAU); c.fill();
            c.fillStyle = '#5a5a55'; c.beginPath(); c.arc(x, y, w / 2, 0, TAU); c.fill();
            c.fillStyle = '#6a6a65';
            c.beginPath(); c.arc(x - w * 0.15, y - w * 0.15, w * 0.22, 0, TAU); c.fill();
            c.beginPath(); c.arc(x + w * 0.2, y - w * 0.05, w * 0.18, 0, TAU); c.fill();
            c.beginPath(); c.arc(x - w * 0.05, y + w * 0.2, w * 0.2, 0, TAU); c.fill();
            c.strokeStyle = '#3a3a35'; c.lineWidth = 1.5;
            c.beginPath(); c.arc(x, y, w / 2, 0, TAU); c.stroke();
            c.strokeStyle = '#7a7a75'; c.lineWidth = 1.5;
            c.beginPath(); c.moveTo(x - w * 0.3, y + w * 0.3); c.lineTo(x - w * 0.1, y + w * 0.25); c.stroke();
            break;

        // --- hedge (soft cover line) ---
        case 'hedge':
            c.fillStyle = 'rgba(0,0,0,0.25)'; rrect(c, x - w / 2 + 10, y - h / 2 + 10, w, h, 8); c.fill();
            c.fillStyle = '#2f5a33'; rrect(c, x - w / 2, y - h / 2, w, h, 8); c.fill();
            c.strokeStyle = '#1a3320'; c.lineWidth = 2; c.stroke();
            c.fillStyle = '#3d7a42';
            for (let i = 0; i < 6; i++) {
                const lx = x - w / 2 + 10 + (i % 3) * (w / 3);
                const ly = y - h / 2 + 6 + Math.floor(i / 3) * (h / 2);
                c.beginPath(); c.arc(lx, ly, 6, 0, TAU); c.fill();
            }
            break;
        
        // --- crater (ground decal) ---
        case 'crater':
            c.fillStyle = 'rgba(20, 16, 12, 0.75)'; c.beginPath(); c.arc(x, y, w / 2, 0, TAU); c.fill();
            c.fillStyle = 'rgba(40, 32, 24, 0.75)'; c.beginPath(); c.arc(x, y, w * 0.38, 0, TAU); c.fill();
            c.fillStyle = 'rgba(15, 12, 9, 0.9)'; c.beginPath(); c.arc(x, y, w * 0.22, 0, TAU); c.fill();
            c.strokeStyle = 'rgba(30, 22, 15, 0.6)'; c.lineWidth = 3;
            c.beginPath(); c.arc(x, y, w * 0.42, 0, TAU); c.stroke();
            c.strokeStyle = 'rgba(60, 45, 30, 0.4)'; c.lineWidth = 2;
            c.beginPath();
            for (let i = 0; i < 8; i++) {
                const ang = (i / 8) * TAU;
                c.moveTo(x + Math.cos(ang) * w * 0.4, y + Math.sin(ang) * w * 0.4);
                c.lineTo(x + Math.cos(ang) * w * 0.5, y + Math.sin(ang) * w * 0.5);
            }
            c.stroke();
            break;
        
        // --- parking (ground decal) ---
        case 'parking':
            c.fillStyle = '#3a3d3a'; c.fillRect(x - w / 2, y - h / 2, w, h);
            c.strokeStyle = 'rgba(255,255,255,0.15)'; c.lineWidth = 2;
            c.strokeRect(x - w / 2 + 4, y - h / 2 + 4, w - 8, h - 8);
            c.strokeStyle = 'rgba(230, 230, 230, 0.5)'; c.lineWidth = 3;
            const stalls = Math.max(2, Math.floor(w / 60));
            for (let i = 1; i < stalls; i++) {
                const px = x - w / 2 + (i / stalls) * w;
                c.beginPath(); c.moveTo(px, y - h / 2 + 8); c.lineTo(px, y + h / 2 - 8); c.stroke();
            }
            c.fillStyle = 'rgba(230, 230, 230, 0.55)';
            c.font = `bold ${Math.min(w, h) * 0.3}px sans-serif`;
            c.textAlign = 'center'; c.textBaseline = 'middle';
            c.fillText('P', x, y);
            break;
        default:
            // Фоллбек для неизвестных пропов
            c.fillStyle = '#ff00ff'; c.fillRect(x - w / 2, y - h / 2, w, h);
    }
}