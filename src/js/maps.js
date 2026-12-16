// Переопределения названий и типов для известных карт
const MAP_OVERRIDES = {
    arena: { name: 'Арена', mapType: 1 },
    sectioned_complex: { name: 'Улица', mapType: 1 },
    ring: { name: 'Кольцо', mapType: 1 },
    ruined_city: { name: 'Город', mapType: 1 }
};

// ?raw без eager: true — Vite собирает только список имён файлов, не пытаясь парсить XML как JS/JSX
const mapFiles = import.meta.glob('/public/maps/*.xml', { query: '?raw', import: 'default' });

function createMapTemplate(id) {
    const fallbackName = id
        .split('_')
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');

    return {
        id,
        name: fallbackName,
        url: `./maps/${id}.xml`,
        mapType: 0
    };
}

const detectedEntries = Object.keys(mapFiles).map((filePath) => {
    const match = filePath.match(/\/([^/]+)\.xml$/i);
    const id = match ? match[1] : filePath;
    const baseTemplate = createMapTemplate(id);
    const override = MAP_OVERRIDES[id] || {};

    return {
        ...baseTemplate,
        ...override
    };
});

const knownOrder = Object.keys(MAP_OVERRIDES);
export const MAPS_MANIFEST = detectedEntries.sort((a, b) => {
    const idxA = knownOrder.indexOf(a.id);
    const idxB = knownOrder.indexOf(b.id);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.id.localeCompare(b.id);
});