export const GAME_CONFIG = {
    matchTime: 240, // 4 минуты
    respawnTime: 2.0,
    cameraAhead: 0.5
};


// Real size of each is equal to w-5; h-5
export const HULLS = {
    wasp: {
        name: 'Васп',
        desc: 'Самый легкий и быстрый корпус. Обладает невероятной скоростью и динамикой, но требует осторожности из-за слабой брони.',
        w: 32,
        h: 27,
        turretOffsetX: -4,
        speed: 126,
        hp: 105,
        turretR: 8.5,
        turnRate: 2.75,
        weight: 1.3,
        pal: { body: '#888888'}
    },
    hornet: {
        name: 'Хорнет',
        desc: 'Скоростной разведывательный корпус с отличной маневренностью. Идеален для стремительных атак и резких уклонений.',
        w: 39,
        h: 26,
        turretOffsetX: -2,
        speed: 110,
        hp: 130,
        turretR: 10.5,
        turnRate: 2.0,
        weight: 1.8,
        pal: { body: '#888888'}
    },
    hunter: {
        name: 'Хантер',
        desc: 'Сбалансированный средний корпус. Отлично сочетает достойную броню, уверенную скорость и устойчивость в бою.',
        w: 43,
        h: 28,
        turretOffsetX: 0,
        speed: 82,
        hp: 180,
        turretR: 11.5,
        turnRate: 2.0,
        weight: 2.35,
        pal: { body: '#888888'}
    },
    viking: {
        name: 'Викинг',
        desc: 'Мощный штурмовой корпус с усиленной броней и низким центром тяжести. Не сбивается с прицела даже под плотным огнем.',
        w: 54,
        h: 36,
        turretOffsetX: -2,
        speed: 68,
        hp: 225,
        turretR: 12.5,
        turnRate: 1.85,
        weight: 3.6,
        pal: { body: '#888888'}
    },
    mammoth: {
        name: 'Мамонт',
        desc: 'Сверхтяжелая крепость на гусеницах. Медленный и неповоротливый, но способный выдержать колоссальный урон.',
        w: 56,
        h: 35,
        turretOffsetX: 11,
        speed: 44,
        hp: 350,
        turretR: 15.5,
        turnRate: 0.95,
        weight: 5.0,
        pal: { body: '#888888'}
    }
};

export const GUNS = {
    smokey: { 
        name:'Смоки', desc:'Универсальная пушка с высокой скорострельностью.',
        reload:1.5, damage:25, speed:1500, spread:0.0, range:9999, 
        barrel:{len:30, w:8}, shellR:4, color:'#cfa847', ideal:350, 
        recoil:5, w: 60, h: 24, turnRate: 2.75 , turretTurnUpRate: 2.75
    },
    twins: { 
        name:'Твинс', desc:'Двуствольный плазменный пулемет. Засыпает врагов бесконечным градом снарядов без перезарядки.',
        reload:0.25, damage:8, speed:650, spread:0.025, range:700, 
        barrel:{len:24, w:10}, muzzles: [{ y: -7 }, { y:  7 },], alternateMuzzles: true,
        pellets: 1, shellR:12, color:'#2ce2fa', ideal:275, 
        recoil:0.1, w: 67, h: 36, turnRate: 2.75, turretTurnUpRate: 4.25,
    },
    ricochet: { 
        name:'Рикошет', desc:'Стреляет плазменными зарядами, которые отскакивают от стен и позволяют достать врага за укрытием.',
        reload:0.45, damage:20, speed:650, spread:0.002, range:900, 
        barrel:{len:28, w:9}, shellR:12, color:'#ffe045', ideal:350, 
        bounces:9999, recoil:7, w: 55, h: 30, turnRate: 2.0, turretTurnUpRate: 4.0,
        ammoMax: 50, ammoDrain: 10, ammoRegen: 10, ammoStopOnEmpty: false, isRicochet:true
    },
    thunder: { 
        name:'Гром', desc:'Крупнокалиберное орудие, стреляющее разрывными снарядами. Наносит урон всем врагам в радиусе взрыва.',
        reload:2.5, damage:70, speed:1500, spread:0.0, range:9999, 
        barrel:{len:35, w:12}, shellR:8, color:'#d59137', ideal:350, 
        splash:100, recoil:13, w: 78, h: 26, turnRate: 2.0, turretTurnUpRate: 2.75 
    },
    firebird: { 
        name:'Огнемет', desc:'Выпускает струю горящей смеси, поджигая противников в ближнем бою и нанося урон даже после атаки.',
        reload:0.045, damage:0.18, speed:360, spread:0.42, range:190, 
        barrel:{len:20, w:10}, shellR:6, color:'#ff7a1a', ideal:120,
        isFlame:true, recoil:0, w: 50, h: 24, turnRate: 3.5, turretTurnUpRate: 5.25,
        ammoMax: 100, ammoDrain: 20, ammoRegen: 25, ammoResume: 5, ammoStopOnEmpty: true
    },
    freeze: { 
        name:'Фриз', desc:'Охлаждает и замораживает вражеские танки на близкой дистанции, резко снижая их скорость и поворот башни.',
        reload:0.045, damage:0.32, speed:400, spread:0.37, range:230, 
        barrel:{len:20, w:10}, shellR:6, color:'#7fd4ff', ideal:120,
        isFreeze:true, recoil:0, w: 50, h: 24, turnRate: 3.25, turretTurnUpRate: 4.75,
        ammoMax: 100, ammoDrain: 20, ammoRegen: 20, ammoStopOnEmpty: true
    },
    railgun: { 
        name:'Рельса', desc:'Дальнобойная пушка с мощным пробивным лучом. Прошивает несколько танков насквозь после короткой зарядки.',
        reload:3.25, damage:80, speed:9999, spread:0, range:9999, 
        barrel:{len:43, w:7}, shellR:2, color:'#b85fec', ideal:600, 
        isHitscan:true, recoil:15, w:62, h: 22, turnRate: 1.25, turretTurnUpRate: 1.75, chargeTime: 1.0 
    },
    hammer: { 
        name:'Молоток', desc:'Тяжелый танковый дробовик. Выстреливает плотным залпом дроби, разрывающим врагов в упор.',
        reload:1.8, damage:15, speed:1200, spread:0.15, range:500, 
        barrel:{len:20, w:11}, shellR:2, color:'#f1d170', ideal:245, 
        recoil:5, w: 55, h: 24, turnRate: 2.75, turretTurnUpRate: 2.75, 
        pellets: 6, clipSize: 3, clipReload: 3.5
    },
    isida: { 
        name:'Изида', desc:'Ближнебойная нано-пушка. Высасывает энергию из противников и восстанавливает броню союзникам.',
        damage:0, speed:0, spread:0, range:180, 
        barrel:{len:16, w:16}, shellR:0, ideal:120, color:'#76e62e',
        isIsida:true, recoil:0, w: 30, h: 19, turnRate: 3.5, turretTurnUpRate: 5.25,
        ammoMax: 100, ammoDrain: 15, ammoRegen: 25, ammoStopOnEmpty: true
    }
};