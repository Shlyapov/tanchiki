import { GUNS } from '../config.js';

export const Images = {};
export const SVGs = {};
const TintedCache = {};

function svgToBase64(svgString) {
    const bytes = new TextEncoder().encode(svgString);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return 'data:image/svg+xml;base64,' + btoa(bin);
}

function isSemiTransparentElement(el) {
    const fo = el.getAttribute('fill-opacity');
    const so = el.getAttribute('stroke-opacity');
    const op = el.getAttribute('opacity');
    const style = el.getAttribute('style') || '';
    const fill = el.getAttribute('fill') || '';

    if (fo !== null && parseFloat(fo) < 1) return true;
    if (so !== null && parseFloat(so) < 1) return true;
    if (op !== null && parseFloat(op) < 1) return true;
    if (fill.includes('rgba(')) return true;
    if (/opacity\s*:\s*0?\.\d+/i.test(style)) return true;

    return false;
}

function getGunColorByKey(key) {
    // key вида "gun_smokey", "gun_railgun", "gun_isida_orb" и т.п.
    if (!key || !key.startsWith('gun_')) return '#ffffff';
    const gunId = key.slice(4);
    const gunCfg = GUNS[gunId];
    return (gunCfg && gunCfg.color) ? gunCfg.color : '#ffffff';
}

export function getTintedImage(key, color, paintImg = null) {
    if (paintImg && !paintImg._id) {
        paintImg._id = Math.random().toString(36).slice(2);
    }

    const paintKey = paintImg ? paintImg._id : 'none';
    const cacheKey = `${key}_${color}_${paintKey}`;

    if (TintedCache[cacheKey]) return TintedCache[cacheKey];
    if (TintedCache[cacheKey + '_loading']) return Images[key];

    const baseImg = Images[key];
    const svgText = SVGs[key];
    if (!svgText) return baseImg;

    TintedCache[cacheKey + '_loading'] = true;

    const RASTER_SCALE = 2;

    const dims = SVGs[key + '_dims'];
    const viewW = dims ? dims.w : 64;
    const viewH = dims ? dims.h : 64;

    const w = Math.round(viewW * RASTER_SCALE);
    const h = Math.round(viewH * RASTER_SCALE);

    const oc = document.createElement('canvas');
    oc.width = w;
    oc.height = h;
    const octx = oc.getContext('2d');
    octx.imageSmoothingEnabled = true;

    const finalColor = color || '#ffffff';
    const gunColor = getGunColorByKey(key);

    // 1. Базовый слой: currentColor -> цвет корпуса/башни, gunColor -> цвет пушки
    const coloredSvg = svgText
        .replace(/currentColor/gi, finalColor)
        .replace(/gunColor/gi, gunColor);
    const coloredImg = new Image();

    coloredImg.onload = () => {
        octx.clearRect(0, 0, w, h);
        octx.drawImage(coloredImg, 0, 0, w, h);

        if (!paintImg) {
            TintedCache[cacheKey] = oc;
            delete TintedCache[cacheKey + '_loading'];
            return;
        }

        // 2. Ключевой слой: currentColor -> маркер, по которому строим маску.
        // gunColor в маске превращаем в чёрный, чтобы краска НЕ заливала
        // акценты пушки (цвет из конфига).
        const KEY_COLOR = '#ff00ff';
        const keySvg = svgText
            .replace(/currentColor/gi, KEY_COLOR)
            .replace(/gunColor/gi, '#000000');
        const keyImg = new Image();

        keyImg.onload = () => {
            const keyCanvas = document.createElement('canvas');
            keyCanvas.width = w;
            keyCanvas.height = h;
            const kctx = keyCanvas.getContext('2d');
            kctx.drawImage(keyImg, 0, 0, w, h);

            const keyData = kctx.getImageData(0, 0, w, h);
            const maskCanvas = document.createElement('canvas');
            maskCanvas.width = w;
            maskCanvas.height = h;
            const mctx = maskCanvas.getContext('2d');
            const maskData = mctx.createImageData(w, h);

            for (let i = 0; i < keyData.data.length; i += 4) {
                const r = keyData.data[i];
                const g = keyData.data[i + 1];
                const b = keyData.data[i + 2];
                const a = keyData.data[i + 3];

                if (a > 0 && r > 0 && b > 0 && g < r * 0.6 && g < b * 0.6) {
                    maskData.data[i] = 255;
                    maskData.data[i + 1] = 255;
                    maskData.data[i + 2] = 255;
                    maskData.data[i + 3] = a;
                }
            }
            mctx.putImageData(maskData, 0, 0);

            // 3. Слой краски: картинка, обрезанная маской currentColor
            const paintCanvas = document.createElement('canvas');
            paintCanvas.width = w;
            paintCanvas.height = h;
            const pctx = paintCanvas.getContext('2d');
            pctx.drawImage(paintImg, 0, 0, w, h);
            pctx.globalCompositeOperation = 'destination-in';
            pctx.drawImage(maskCanvas, 0, 0);
            pctx.globalCompositeOperation = 'source-over';

            // 4. Накладываем краску на базовый слой
            octx.globalCompositeOperation = 'source-over';
            octx.globalAlpha = 1.0;
            octx.drawImage(paintCanvas, 0, 0);

            // 5. Полупрозрачные детали SVG поверх краски
            const detailsDoc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
            const detailsEls = detailsDoc.querySelectorAll('*');
            let hasDetails = false;

            detailsEls.forEach(el => {
                if (el.tagName === 'svg') return;

                const fill = el.getAttribute('fill');
                const stroke = el.getAttribute('stroke');
                if (fill && fill.includes('currentColor')) el.setAttribute('fill', finalColor);
                if (fill && fill.includes('gunColor')) el.setAttribute('fill', gunColor);
                if (stroke && stroke.includes('currentColor')) el.setAttribute('stroke', finalColor);
                if (stroke && stroke.includes('gunColor')) el.setAttribute('stroke', gunColor);

                if (!isSemiTransparentElement(el)) {
                    el.style.display = 'none';
                } else {
                    hasDetails = true;
                }
            });

            if (!hasDetails) {
                TintedCache[cacheKey] = oc;
                delete TintedCache[cacheKey + '_loading'];
                return;
            }

            const detailsImg = new Image();
            detailsImg.onload = () => {
                octx.drawImage(detailsImg, 0, 0, w, h);
                TintedCache[cacheKey] = oc;
                delete TintedCache[cacheKey + '_loading'];
            };
            detailsImg.onerror = () => {
                TintedCache[cacheKey] = oc;
                delete TintedCache[cacheKey + '_loading'];
            };
            detailsImg.src = svgToBase64(new XMLSerializer().serializeToString(detailsDoc));
        };

        keyImg.onerror = () => {
            TintedCache[cacheKey] = oc;
            delete TintedCache[cacheKey + '_loading'];
        };

        keyImg.src = svgToBase64(keySvg);
    };

    coloredImg.onerror = () => {
        delete TintedCache[cacheKey + '_loading'];
    };

    coloredImg.src = svgToBase64(coloredSvg);

    return Images[key];
}

export function loadImage(key, url) {
    return new Promise((resolve) => {
        const fullUrl = `${import.meta.env.BASE_URL}${url}`;
        let imgLoaded = false;
        let textLoaded = false;

        const check = () => { if (imgLoaded && textLoaded) resolve(); };

        const img = new Image();
        img.onload = () => { Images[key] = img; imgLoaded = true; check(); };
        img.onerror = () => { imgLoaded = true; check(); };
        img.src = fullUrl;

        fetch(fullUrl)
            .then(res => res.text())
            .then(text => {
                SVGs[key] = text;

                const match = text.match(/viewBox="([^"]+)"/);
                if (match) {
                    const p = match[1].trim().split(/[\s,]+/).map(Number);
                    if (p.length === 4) {
                        SVGs[key + '_dims'] = { x: p[0], y: p[1], w: p[2], h: p[3] };
                    }
                }

                textLoaded = true;
                check();
            })
            .catch(() => { textLoaded = true; check(); });
    });
}

export async function loadAllAssets() {
    const promises = [];

    const guns = ['smokey', 'thunder', 'railgun', 'twins', 'ricochet', 'freeze', 'firebird', 'isida', 'hammer'];
    for (const g of guns) {
        promises.push(loadImage(`gun_${g}`, `assets/guns/${g}.svg`));
    }

    promises.push(loadImage('gun_isida_orb', `assets/guns/isida_orb.svg`));

    const hulls = ['wasp', 'hornet', 'hunter', 'viking', 'mammoth'];
    for (const h of hulls) {
        promises.push(loadImage(`hull_${h}`, `assets/hulls/${h}.svg`));
    }

    await Promise.all(promises);
    console.log('Все ассеты успешно загружены!');
}

export function clearPaintCache() {
    for (const key in TintedCache) {
        delete TintedCache[key];
    }
}

// ---- Кэш спрайтов эффектов (не зависит от краски игрока) ----
const SpriteCache = {};
const SpritePromises = {};
const DEFAULT_SPRITE_RASTER_SCALE = 1;

function requestTintedSprite(key, color, rasterScale = DEFAULT_SPRITE_RASTER_SCALE) {
    const finalColor = color || '#ffffff';
    const cacheKey = `${key}_${finalColor}_s${rasterScale}`;
    if (SpriteCache[cacheKey]) return Promise.resolve(SpriteCache[cacheKey]);
    if (SpritePromises[cacheKey]) return SpritePromises[cacheKey];

    const promise = new Promise((resolve) => {
        const svgText = SVGs[key];
        if (!svgText) {
            resolve(Images[key] || null);
            return;
        }

        const dims = SVGs[key + '_dims'];
        const viewW = dims ? dims.w : 64;
        const viewH = dims ? dims.h : 64;
        const canvasW = Math.max(1, Math.round(viewW * rasterScale));
        const canvasH = Math.max(1, Math.round(viewH * rasterScale));

        const oc = document.createElement('canvas');
        oc.width = canvasW;
        oc.height = canvasH;
        const octx = oc.getContext('2d');

        let finalSvg = svgText.replace(/<svg\b([^>]*)>/i, (m, attrs) => {
            const cleaned = attrs.replace(/\s(width|height)="[^"]*"/gi, '');
            return `<svg${cleaned} width="${canvasW}" height="${canvasH}">`;
        });
        finalSvg = finalSvg.replace(/currentColor/gi, finalColor);

        const renderedImg = new Image();
        renderedImg.onload = () => {
            octx.clearRect(0, 0, canvasW, canvasH);
            octx.drawImage(renderedImg, 0, 0, canvasW, canvasH);
            SpriteCache[cacheKey] = oc;
            resolve(oc);
        };
        renderedImg.onerror = () => resolve(Images[key] || null);
        renderedImg.src = svgToBase64(finalSvg);
    });

    SpritePromises[cacheKey] = promise;
    promise.then(() => {
        delete SpritePromises[cacheKey];
    });
    return promise;
}

export function preloadTintedSprite(key, color = '#ffffff', rasterScale = DEFAULT_SPRITE_RASTER_SCALE) {
    const finalColor = color || '#ffffff';
    const cacheKey = `${key}_${finalColor}_s${rasterScale}`;
    if (SpriteCache[cacheKey]) return Promise.resolve(SpriteCache[cacheKey]);
    if (SpritePromises[cacheKey]) return SpritePromises[cacheKey];
    return requestTintedSprite(key, finalColor, rasterScale);
}

export function getTintedSprite(key, color = '#ffffff', rasterScale = DEFAULT_SPRITE_RASTER_SCALE) {
    const finalColor = color || '#ffffff';
    const cacheKey = `${key}_${finalColor}_s${rasterScale}`;
    if (SpriteCache[cacheKey]) return SpriteCache[cacheKey];
    if (!SpritePromises[cacheKey]) requestTintedSprite(key, finalColor, rasterScale);
    return Images[key] || null;
}