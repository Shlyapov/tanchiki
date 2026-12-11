const PROPS = {
    road: {
        shape: 'rect',
        w: 200,
        h: 200,
        solid: false,
        blocksBullets: false,
        layer: -1,
        draw(c, p) {
            c.fillStyle = '#2a2a2a';
            c.fillRect(p.x - p.w / 2, p.y - p.h / 2, p.w, p.h);
            c.strokeStyle = '#1f1f1f';
            c.lineWidth = 4;
            c.strokeRect(p.x - p.w / 2, p.y - p.h / 2, p.w, p.h);

            c.strokeStyle = '#555555';
            c.lineWidth = 3;
            c.setLineDash([20, 15]);
            c.beginPath();
            if (p.w >= p.h) {
                c.moveTo(p.x - p.w / 2, p.y);
                c.lineTo(p.x + p.w / 2, p.y);
            } else {
                c.moveTo(p.x, p.y - p.h / 2);
                c.lineTo(p.x, p.y + p.h / 2);
            }
            c.stroke();
            c.setLineDash([]);
        }
    },

    concrete_pad: {
        shape: 'rect',
        w: 240,
        h: 240,
        solid: false,
        blocksBullets: false,
        layer: -1,
        draw(c, p) {
            const x = p.x - p.w / 2;
            const y = p.y - p.h / 2;
            c.fillStyle = '#363b38';
            c.fillRect(x, y, p.w, p.h);
            c.strokeStyle = 'rgba(255, 255, 255, 0.08)';
            c.lineWidth = 2;
            c.strokeRect(x + 6, y + 6, p.w - 12, p.h - 12);

            // Швы плит
            c.strokeStyle = 'rgba(0, 0, 0, 0.25)';
            c.beginPath();
            c.moveTo(p.x, y);
            c.lineTo(p.x, y + p.h);
            c.moveTo(x, p.y);
            c.lineTo(x + p.w, p.y);
            c.stroke();
        }
    },

    trench: {
        shape: 'rect',
        w: 220,
        h: 48,
        solid: false,
        blocksBullets: false,
        layer: -1,
        draw(c, p) {
            const x = p.x - p.w / 2;
            const y = p.y - p.h / 2;
            c.fillStyle = 'rgba(24, 21, 17, 0.72)';
            rrect(c, x, y, p.w, p.h, 8);
            c.fill();
            c.strokeStyle = 'rgba(92, 78, 58, 0.45)';
            c.lineWidth = 2;
            c.stroke();
        }
    },

    bridge: {
        shape: 'rect',
        w: 240,
        h: 130,
        solid: false,
        blocksBullets: false,
        layer: 0,
        draw(c, p) {
            const x = p.x - p.w / 2;
            const y = p.y - p.h / 2;
            c.fillStyle = '#5c4632';
            c.fillRect(x, y, p.w, p.h);

            // Доски поперек направления моста
            c.strokeStyle = '#3b2c1e';
            c.lineWidth = 2;
            if (p.w >= p.h) {
                for (let px = x + 12; px < x + p.w - 6; px += 14) {
                    c.beginPath();
                    c.moveTo(px, y);
                    c.lineTo(px, y + p.h);
                    c.stroke();
                }
                c.fillStyle = '#473626';
                c.fillRect(x, y, p.w, 8);
                c.fillRect(x, y + p.h - 8, p.w, 8);
            } else {
                for (let py = y + 12; py < y + p.h - 6; py += 14) {
                    c.beginPath();
                    c.moveTo(x, py);
                    c.lineTo(x + p.w, py);
                    c.stroke();
                }
                c.fillStyle = '#473626';
                c.fillRect(x, y, 8, p.h);
                c.fillRect(x + p.w - 8, y, 8, p.h);
            }
        }
    },

    tracks: {
        shape: 'rect',
        w: 400,
        h: 70,
        solid: false,
        blocksBullets: false,
        layer: -1,
        draw(c, p) {
            const x0 = p.x - p.w / 2;
            const y0 = p.y - p.h / 2;
            c.fillStyle = '#3b3734';
            c.fillRect(x0, y0, p.w, p.h);

            if (p.w >= p.h) {
                c.fillStyle = '#261e18';
                for (let x = x0 + 8; x < x0 + p.w - 8; x += 18) {
                    c.fillRect(x, y0 + 10, 7, p.h - 20);
                }
                c.fillStyle = '#7c8288';
                c.fillRect(x0, y0 + 18, p.w, 4);
                c.fillRect(x0, y0 + p.h - 22, p.w, 4);
            } else {
                c.fillStyle = '#261e18';
                for (let y = y0 + 8; y < y0 + p.h - 8; y += 18) {
                    c.fillRect(x0 + 10, y, p.w - 20, 7);
                }
                c.fillStyle = '#7c8288';
                c.fillRect(x0 + 18, y0, 4, p.h);
                c.fillRect(x0 + p.w - 22, y0, 4, p.h);
            }
        }
    },

    mud: {
        shape: 'circle',
        w: 130,
        solid: false,
        blocksBullets: false,
        layer: -1,
        draw(c, p) {
            c.fillStyle = 'rgba(42, 33, 24, 0.75)';
            c.beginPath();
            c.arc(p.x, p.y, p.w / 2, 0, TAU);
            c.fill();

            c.fillStyle = 'rgba(28, 21, 15, 0.65)';
            c.beginPath();
            c.arc(p.x + p.w * 0.08, p.y - p.w * 0.06, p.w * 0.32, 0, TAU);
            c.fill();
        }
    },

    water: {
        shape: 'rect',
        w: 220,
        h: 140,
        solid: false,
        blocksBullets: false,
        layer: 0,
        draw(c, p) {
            c.fillStyle = 'rgba(46, 108, 138, 0.65)';
            rrect(c, p.x - p.w / 2, p.y - p.h / 2, p.w, p.h, 14);
            c.fill();
            c.strokeStyle = 'rgba(130, 195, 220, 0.35)';
            c.lineWidth = 3;
            c.stroke();
        }
    },

    building: {
        shape: 'rect',
        w: 160,
        h: 160,
        solid: true,
        blocksBullets: true,
        layer: 1,
        draw(c, p) {
            const x = p.x - p.w / 2;
            const y = p.y - p.h / 2;
            c.fillStyle = 'rgba(0,0,0,0.35)';
            c.fillRect(x + 8, y + 8, p.w, p.h);

            c.fillStyle = '#474b52';
            c.fillRect(x, y, p.w, p.h);
            c.strokeStyle = '#25282c';
            c.lineWidth = 4;
            c.strokeRect(x, y, p.w, p.h);

            c.strokeStyle = '#5a5f68';
            c.lineWidth = 2;
            c.strokeRect(x + 10, y + 10, p.w - 20, p.h - 20);

            c.fillStyle = '#34373c';
            c.fillRect(p.x - 16, p.y - 16, 32, 32);
            c.strokeStyle = '#222428';
            c.strokeRect(p.x - 16, p.y - 16, 32, 32);
        }
    },

    bunker: {
        shape: 'rect',
        w: 110,
        h: 110,
        solid: true,
        blocksBullets: true,
        layer: 1,
        draw(c, p) {
            const x = p.x - p.w / 2;
            const y = p.y - p.h / 2;
            c.fillStyle = 'rgba(0,0,0,0.4)';
            rrect(c, x + 6, y + 6, p.w, p.h, 12);
            c.fill();

            c.fillStyle = '#525754';
            rrect(c, x, y, p.w, p.h, 12);
            c.fill();
            c.strokeStyle = '#2d302e';
            c.lineWidth = 4;
            c.stroke();

            c.fillStyle = '#3c403e';
            c.beginPath();
            c.arc(p.x, p.y, Math.min(p.w, p.h) * 0.26, 0, TAU);
            c.fill();
            c.strokeStyle = '#222524';
            c.lineWidth = 3;
            c.stroke();
        }
    },

    container: {
        shape: 'rect',
        w: 130,
        h: 64,
        solid: true,
        blocksBullets: true,
        layer: 1,
        draw(c, p) {
            const x = p.x - p.w / 2;
            const y = p.y - p.h / 2;
            c.fillStyle = 'rgba(0,0,0,0.35)';
            rrect(c, x + 5, y + 5, p.w, p.h, 4);
            c.fill();

            c.fillStyle = '#395d7a';
            rrect(c, x, y, p.w, p.h, 4);
            c.fill();
            c.strokeStyle = '#21384a';
            c.lineWidth = 3;
            c.stroke();

            // Гофры контейнера
            c.strokeStyle = 'rgba(165, 210, 240, 0.22)';
            c.lineWidth = 2;
            if (p.w >= p.h) {
                for (let gx = x + 14; gx < x + p.w - 10; gx += 14) {
                    c.beginPath();
                    c.moveTo(gx, y + 5);
                    c.lineTo(gx, y + p.h - 5);
                    c.stroke();
                }
            } else {
                for (let gy = y + 14; gy < y + p.h - 10; gy += 14) {
                    c.beginPath();
                    c.moveTo(x + 5, gy);
                    c.lineTo(x + p.w - 5, gy);
                    c.stroke();
                }
            }
        }
    },

    wall: {
        shape: 'rect',
        w: 60,
        h: 60,
        solid: true,
        blocksBullets: true,
        layer: 1,
        draw(c, p) {
            const x = p.x - p.w / 2;
            const y = p.y - p.h / 2;
            c.fillStyle = 'rgba(0,0,0,0.3)';
            rrect(c, x + 4, y + 4, p.w, p.h, 3);
            c.fill();

            c.fillStyle = '#5c5f66';
            rrect(c, x, y, p.w, p.h, 3);
            c.fill();
            c.strokeStyle = '#36393f';
            c.lineWidth = 3;
            c.stroke();
        }
    },

    low_wall: {
        shape: 'rect',
        w: 110,
        h: 32,
        solid: true,
        blocksBullets: false,
        layer: 1,
        draw(c, p) {
            const x = p.x - p.w / 2;
            const y = p.y - p.h / 2;
            c.fillStyle = '#686d73';
            rrect(c, x, y, p.w, p.h, 4);
            c.fill();
            c.strokeStyle = '#3b3e42';
            c.lineWidth = 2.5;
            c.stroke();

            // Светоотражающие секции
            c.fillStyle = '#d4a338';
            c.fillRect(x + 8, p.y - 3, 14, 6);
            c.fillRect(x + p.w - 22, p.y - 3, 14, 6);
        }
    },

    dragon_teeth: {
        shape: 'circle',
        w: 36,
        solid: true,
        blocksBullets: false,
        layer: 1,
        draw(c, p) {
            const r = p.w / 2;
            c.fillStyle = 'rgba(0,0,0,0.28)';
            c.beginPath();
            c.arc(p.x + 3, p.y + 3, r, 0, TAU);
            c.fill();

            c.fillStyle = '#66696e';
            c.beginPath();
            c.arc(p.x, p.y, r, 0, TAU);
            c.fill();
            c.strokeStyle = '#3a3c40';
            c.lineWidth = 2.5;
            c.stroke();

            c.fillStyle = '#4a4d52';
            c.beginPath();
            c.arc(p.x, p.y, r * 0.45, 0, TAU);
            c.fill();
        }
    },

    ruins: {
        shape: 'rect',
        w: 90,
        h: 50,
        solid: true,
        blocksBullets: false,
        layer: 1,
        draw(c, p) {
            const x = p.x - p.w / 2;
            const y = p.y - p.h / 2;
            c.fillStyle = '#4a4642';
            rrect(c, x, y, p.w, p.h, 6);
            c.fill();
            c.strokeStyle = '#2e2b28';
            c.lineWidth = 2;
            c.setLineDash([10, 6]);
            c.stroke();
            c.setLineDash([]);

            c.fillStyle = '#635e59';
            c.fillRect(x + 10, y + 10, p.w * 0.3, p.h * 0.35);
            c.fillRect(x + p.w * 0.55, y + p.h * 0.45, p.w * 0.3, p.h * 0.35);
        }
    },

    sandbags: {
        shape: 'rect',
        w: 80,
        h: 34,
        solid: true,
        blocksBullets: true,
        layer: 1,
        hp: 65,
        draw(c, p) {
            const x = p.x - p.w / 2;
            const y = p.y - p.h / 2;
            c.fillStyle = '#9c8a65';
            rrect(c, x, y, p.w, p.h, 8);
            c.fill();
            c.strokeStyle = '#5e523a';
            c.lineWidth = 2.5;
            c.stroke();

            c.beginPath();
            if (p.w >= p.h) {
                c.moveTo(x, p.y);
                c.lineTo(x + p.w, p.y);
                for (let sx = x + 20; sx < x + p.w - 10; sx += 20) {
                    c.moveTo(sx, y);
                    c.lineTo(sx, y + p.h);
                }
            } else {
                c.moveTo(p.x, y);
                c.lineTo(p.x, y + p.h);
                for (let sy = y + 20; sy < y + p.h - 10; sy += 20) {
                    c.moveTo(x, sy);
                    c.lineTo(x + p.w, sy);
                }
            }
            c.stroke();
        }
    },

    barricade: {
        shape: 'rect',
        w: 96,
        h: 28,
        solid: true,
        blocksBullets: true,
        layer: 1,
        hp: 50,
        draw(c, p) {
            const x = p.x - p.w / 2;
            const y = p.y - p.h / 2;
            c.fillStyle = '#7d562b';
            rrect(c, x, y, p.w, p.h, 4);
            c.fill();
            c.strokeStyle = '#473016';
            c.lineWidth = 2.5;
            c.stroke();

            // Полосы предупреждения
            c.fillStyle = '#d6a638';
            c.fillRect(x + 10, y + 5, 16, p.h - 10);
            c.fillRect(x + p.w - 26, y + 5, 16, p.h - 10);
        }
    },

    crate: {
        shape: 'rect',
        w: 44,
        h: 44,
        solid: true,
        blocksBullets: true,
        layer: 1,
        hp: 34,
        draw(c, p) {
            const x = p.x - p.w / 2;
            const y = p.y - p.h / 2;
            c.fillStyle = '#8a6334';
            rrect(c, x, y, p.w, p.h, 3);
            c.fill();
            c.strokeStyle = '#523819';
            c.lineWidth = 3;
            c.stroke();

            c.beginPath();
            c.moveTo(x + 4, y + 4);
            c.lineTo(x + p.w - 4, y + p.h - 4);
            c.stroke();
        }
    },

    barrel: {
        shape: 'circle',
        w: 32,
        solid: true,
        blocksBullets: true,
        layer: 1,
        hp: 15,
        draw(c, p) {
            c.fillStyle = '#a8322d';
            c.beginPath();
            c.arc(p.x, p.y, p.w / 2, 0, TAU);
            c.fill();
            c.strokeStyle = '#591815';
            c.lineWidth = 3;
            c.stroke();

            c.fillStyle = '#d9534f';
            c.beginPath();
            c.arc(p.x - 3, p.y - 3, p.w * 0.22, 0, TAU);
            c.fill();
        }
    },

    tree: {
        shape: 'circle',
        w: 58,
        solid: true,
        blocksBullets: false,
        layer: 1,
        draw(c, p) {
            c.fillStyle = 'rgba(0,0,0,0.28)';
            c.beginPath();
            c.arc(p.x + 5, p.y + 5, p.w / 2, 0, TAU);
            c.fill();

            c.fillStyle = '#26492b';
            c.beginPath();
            c.arc(p.x, p.y, p.w / 2, 0, TAU);
            c.fill();
            c.fillStyle = '#35663c';
            c.beginPath();
            c.arc(p.x - p.w * 0.1, p.y - p.w * 0.1, p.w * 0.34, 0, TAU);
            c.fill();
        }
    },

    bush: {
        shape: 'circle',
        w: 76,
        solid: false,
        blocksBullets: false,
        layer: 2,
        draw(c, p) {
            c.fillStyle = 'rgba(42, 82, 45, 0.78)';
            c.beginPath();
            c.arc(p.x, p.y, p.w / 2, 0, TAU);
            c.fill();
            c.fillStyle = 'rgba(58, 107, 61, 0.65)';
            c.beginPath();
            c.arc(p.x + 8, p.y - 6, p.w * 0.32, 0, TAU);
            c.fill();
        }
    }
};