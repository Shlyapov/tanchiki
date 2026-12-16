export const Images = {};
export const SVGs = {};
const TintedCache = {};

// Вспомогательная функция для конвертации текста SVG в картинку без багов Canvas
function svgToBase64(svgString) {
    return 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svgString)));
}

export function loadImage(key, url) {
    return new Promise((resolve) => {
        const fullUrl = `${import.meta.env.BASE_URL}${url}`;
        let imgLoaded = false;
        let textLoaded = false;
        
        const check = () => { if (imgLoaded && textLoaded) resolve(); };

        // 1. Грузим как картинку (фоллбек)
        const img = new Image();
        img.onload = () => { Images[key] = img; imgLoaded = true; check(); };
        img.onerror = () => { imgLoaded = true; check(); };
        img.src = fullUrl;

        // 2. Грузим как текст для манипуляций с цветом
        fetch(fullUrl)
            .then(res => res.text())
            .then(text => { 
                SVGs[key] = text; 
                
                // ВЫТАСКИВАЕМ РАЗМЕРЫ ИЗ SVG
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
    
    // Загружаем пушки
    const guns = ['smokey', 'thunder', 'railgun', 'twins', 'ricochet', 'freeze', 'firebird', 'isida', 'hammer']; 
    for (const g of guns) {
        promises.push(loadImage(`gun_${g}`, `assets/guns/${g}.svg`));
    }

    // Загружаем шарик для Изиды
    promises.push(loadImage('gun_isida_orb', `assets/guns/isida_orb.svg`));

    // Загружаем КОРПУСА
    const hulls = ['wasp', 'hornet', 'hunter', 'viking', 'mammoth'];
    for (const h of hulls) {
        promises.push(loadImage(`hull_${h}`, `assets/hulls/${h}.svg`));
    }

    await Promise.all(promises);
    console.log('Все ассеты успешно загружены!');
}

function imageToDataURL(img, w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    return c.toDataURL('image/png');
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
    
    const dims = SVGs[key + '_dims'];
    const w = dims ? dims.w : 64;
    const h = dims ? dims.h : 64;
    const vx = dims ? dims.x : 0;
    const vy = dims ? dims.y : 0;

    const oc = document.createElement('canvas');
    oc.width = w; 
    oc.height = h;
    const octx = oc.getContext('2d');
    
    const finalColor = color || '#888888';
    let finalSvg = svgText;

    if (paintImg) {
        // Конвертируем текстуру краски в base64, чтобы SVG мог её отрендерить
        const paintDataUrl = imageToDataURL(paintImg, w, h);

        // Создаем SVG-паттерн: сначала базовый цвет, поверх него текстура краски с прозрачностью 0.65
        const defsBlock = `
        <defs>
            <pattern id="tankPaintPattern" patternUnits="userSpaceOnUse" x="${vx}" y="${vy}" width="${w}" height="${h}">
        <rect x="0" y="0" width="${w}" height="${h}" fill="${finalColor}" />
        <image href="${paintDataUrl}" x="0" y="0" width="${w}" height="${h}" style="mix-blend-mode: multiply;" preserveAspectRatio="none" />
    </pattern>
        </defs>`;

        // Вставляем <defs> сразу после открывающего тега <svg ...>
        finalSvg = finalSvg.replace(/(<svg[^>]*>)/i, `$1${defsBlock}`);

        // Заменяем ВСЕ упоминания currentColor на наш паттерн
        finalSvg = finalSvg.replace(/currentColor/gi, 'url(#tankPaintPattern)');
    } else {
        // Без краски — просто меняем currentColor на цвет
        finalSvg = finalSvg.replace(/currentColor/gi, finalColor);
    }

    const renderedImg = new Image();
    renderedImg.onload = () => {
        octx.clearRect(0, 0, w, h);
        octx.drawImage(renderedImg, 0, 0, w, h);
        TintedCache[cacheKey] = oc;
        delete TintedCache[cacheKey + '_loading'];
    };
    renderedImg.onerror = () => { 
        delete TintedCache[cacheKey + '_loading']; 
    };
    renderedImg.src = svgToBase64(finalSvg);

    return Images[key];
}

export function clearPaintCache() {
    for (const key in TintedCache) {
        delete TintedCache[key];
    }
}