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

export function getTintedImage(key, color, paintImg = null) {
    if (paintImg && !paintImg._id) {
        paintImg._id = Math.random().toString(36).slice(2);
    }
    const paintKey = paintImg ? paintImg._id : 'none';
    const cacheKey = `${key}_${color}_${paintKey}`;
    
    // Если готово - отдаем готовую картинку
    if (TintedCache[cacheKey]) return TintedCache[cacheKey];
    // Если сейчас грузится - отдаем базовый серый SVG (чтобы танк не исчезал)
    if (TintedCache[cacheKey + '_loading']) return Images[key];

    const baseImg = Images[key];
    const svgText = SVGs[key];
    if (!svgText) return baseImg; 
    TintedCache[cacheKey + '_loading'] = true;
    
    const dims = SVGs[key + '_dims'];
    const oc = document.createElement('canvas');
    // Размер холста теперь берется из viewBox
    oc.width = dims ? dims.w : 128; 
    oc.height = dims ? dims.h : 128;
    const octx = oc.getContext('2d');
    
    const finalColor = color || '#888888';
    const coloredSvg = svgText.replace(/currentColor/g, finalColor);
    const coloredImg = new Image();

    coloredImg.onload = () => {
        octx.clearRect(0, 0, oc.width, oc.height);
        // Рисуем картинку ровно в её натуральных пропорциях
        octx.drawImage(coloredImg, 0, 0, oc.width, oc.height);

        if (!paintImg) {
            TintedCache[cacheKey] = oc;
            delete TintedCache[cacheKey + '_loading'];
            return;
        }

        octx.globalCompositeOperation = 'source-atop';
        octx.globalAlpha = 0.65;
        octx.drawImage(paintImg, 0, 0, oc.width, oc.height);
        octx.globalAlpha = 1.0;

        const metalDoc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
        const allEls = metalDoc.querySelectorAll('*');
        allEls.forEach(el => {
            if (el.tagName === 'svg') return;
            const fill = el.getAttribute('fill');
            const stroke = el.getAttribute('stroke');
            if ((fill && fill.includes('currentColor')) || (stroke && stroke.includes('currentColor'))) {
                el.style.display = 'none';
            }
        });

        const metalImg = new Image();
        metalImg.onload = () => {
            octx.globalCompositeOperation = 'source-over';
            octx.drawImage(metalImg, 0, 0, oc.width, oc.height);
            TintedCache[cacheKey] = oc;
            delete TintedCache[cacheKey + '_loading'];
        };
        metalImg.onerror = () => { 
            TintedCache[cacheKey] = oc;
            delete TintedCache[cacheKey + '_loading'];
        }
        metalImg.src = svgToBase64(new XMLSerializer().serializeToString(metalDoc));
    };
    
    coloredImg.onerror = () => { delete TintedCache[cacheKey + '_loading']; };
    coloredImg.src = svgToBase64(coloredSvg);

    return Images[key]; // Возвращаем базовый спрайт, пока грузимся
}

export function clearPaintCache() {
    for (const key in TintedCache) {
        delete TintedCache[key];
    }
}