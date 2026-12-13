export const GAME_CONFIG = {
    matchTime: 240, // 4 минуты
    respawnTime: 2.0
};


// Real size of each is equal to w-5; h-5
export const HULLS = {
    wasp: {
        name: 'Васп',
        desc: 'Компактный',
        w: 32,
        h: 27,
        turretOffsetX: -4,
        speed: 146,
        hp: 105,
        turretR: 8.5,
        turnRate: 2.15,
        weight: 0.9,
        pal: { body: '#5f8f5a', light: '#84c07a', track: '#273525', edge: '#31502d', turret: '#4c7748', gunDark: '#232320', gunLight: '#5c5c4c' }
    },
    hornet: {
        name: 'Хорнет',
        desc: 'Маневренный',
        w: 44,
        h: 31,
        turretOffsetX: -2,
        speed: 130,
        hp: 130,
        turretR: 10.5,
        turnRate: 1.9,
        weight: 1.85,
        pal: { body: '#4f8f7f', light: '#7ac9b9', track: '#243430', edge: '#2a4e48', turret: '#417c70', gunDark: '#1f2927', gunLight: '#4f6863' }
    },
    hunter: {
        name: 'Хантер',
        desc: 'Универсальный',
        w: 48,
        h: 33,
        turretOffsetX: 0,
        speed: 102,
        hp: 180,
        turretR: 11.5,
        turnRate: 1.5,
        weight: 2.75,
        pal: { body: '#4f6f8f', light: '#7aa3c9', track: '#222b35', edge: '#2a3c4e', turret: '#41607c', gunDark: '#1f2429', gunLight: '#4f5a68' }
    },
    viking: {
        name: 'Викинг',
        desc: 'Мощный',
        w: 54,
        h: 36,
        turretOffsetX: -2,
        speed: 88,
        hp: 225,
        turretR: 12.5,
        turnRate: 1.0,
        weight: 4.1,
        pal: { body: '#8f5f4f', light: '#c97a7a', track: '#352222', edge: '#4e2a2a', turret: '#7c4141', gunDark: '#291f1f', gunLight: '#684f4f' }
    },
    mammoth: {
        name: 'Мамонт',
        desc: 'Гигантский',
        w: 78,
        h: 46,
        turretOffsetX: 11,
        speed: 64,
        hp: 350,
        turretR: 15.5,
        turnRate: 0.65,
        weight: 5.4,
        pal: { body: '#7d6f45', light: '#a8975f', track: '#322c1b', edge: '#4a4127', turret: '#6b5f3c', gunDark: '#26241c', gunLight: '#565040' }
    }
};

export const GUNS = {
    smokey: { 
        name:'Смоки', desc:'Стандартная пушка.',
        reload:1.5, damage:25, speed:950, spread:0.03, range:800, 
        barrel:{len:30, w:8}, shellR:4, color:'#ffd15c', ideal:300, 
        recoil:2, w: 60, h: 24, turnRate: 3.5 
    },
    twins: { 
        name:'Твинс', desc:'Плазменный пулемет.',
        reload:0.25, damage:8, speed:650, spread:0.15, range:600, 
        barrel:{len:24, w:10}, shellR:6, color:'#35ff3f', ideal:250, 
        recoil:0.1, w: 67, h: 36, turnRate: 4.5 
    },
    ricochet: { 
        name:'Рикошет', desc:'Плазменные шары отскакивают от стен.',
        reload:0.45, damage:16, speed:550, spread:0.02, range:800, 
        barrel:{len:28, w:9}, shellR:5, color:'#ff5e00', ideal:350, 
        bounces:3, recoil:1, w: 55, h: 30, turnRate: 4.0 
    },
    thunder: { 
        name:'Гром', desc:'Тяжелый снаряд с уроном по площади.',
        reload:2.8, damage:70, speed:700, spread:0.05, range:900, 
        barrel:{len:38, w:12}, shellR:8, color:'#ffaa3a', ideal:400, 
        splash:175, recoil:10, w: 81, h: 32, turnRate: 2.5 
    },
    firebird: { 
        name:'Огнемет', desc:'Жжет врагов вблизи.',
        reload:0.075, damage:1.75, speed:360, spread:0.42, range:190, 
        barrel:{len:20, w:10}, shellR:6, color:'#ffa600', ideal:120, 
        isFlame:true, recoil:0, w: 50, h: 24, turnRate: 5.3 
    },
    freeze: { 
        name:'Фриз', desc:'Замораживает врагов, замедляя их.',
        reload:0.075, damage:1.25, speed:400, spread:0.47, range:230, 
        barrel:{len:20, w:10}, shellR:6, color:'#56c7ff', ideal:120, 
        isFreeze:true, recoil:0, w: 50, h: 24, turnRate: 5.5 
    },
    railgun: { 
        name:'Рельса', desc:'Снайперский луч.',
        reload:3.0, damage:80, speed:9999, spread:0, range:1200, 
        barrel:{len:46, w:7}, shellR:2, color:'#e065ff', ideal:600, 
        isHitscan:true, recoil:12, w:75, h: 28, turnRate: 1.5, chargeTime: 1.0 
    },
    hammer: { 
        name:'Хаммер', desc:'Дробовик.',
        reload:1.8, damage:15, speed:1200, spread:0.15, range:500, 
        barrel:{len:20, w:11}, shellR:2, color:'#ffd15c', ideal:200, 
        recoil:5, w: 55, h: 24, turnRate: 3.2, 
        pellets: 6,        // Количество дробинок
        clipSize: 3,       // Патронов в обойме
        clipReload: 3.5    // Время перезарядки всей обоймы
    },
    isida: { 
        name:'Изида', desc:'Лечит и жжет.',
        reload:0, damage:0, speed:0, spread:0, range:180, 
        barrel:{len:24, w:10}, shellR:0, color:'#31eb66', ideal:120, 
        isIsida:true, recoil:0, w: 55, h: 28, turnRate: 4.2 
    }
};