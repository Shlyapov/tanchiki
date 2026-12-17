// Боевой профиль бота: как конкретный корпус должен играть конкретным орудием.
// Дистанция боя берётся из gun.ideal (как у башен), а манера движения зависит
// от класса корпуса (лёгкий / средний / тяжёлый).
import { clamp } from '../../utils.js';

export function getGunIdeal(gun) {
    if (!gun) return 320;
    if (typeof gun.ideal === 'number' && gun.ideal > 0) return gun.ideal;
    if (gun.isIsida || gun.isFlame || gun.isFreeze) return 120;
    const range = gun.range || 700;
    if (range >= 1200) return 500;
    return clamp(range * 0.5, 140, 400);
}

export function getGunStyle(gun) {
    if (!gun) return 'mid';
    if (gun.isIsida) return 'support';
    if (gun.isFlame || gun.isFreeze) return 'close';
    const ideal = getGunIdeal(gun);
    if (ideal >= 450) return 'long';
    if (ideal <= 265) return 'close';
    return 'mid';
}

export function getHullClass(hull) {
    if (!hull) return 'medium';
    const hp = hull.hp || 150;
    const speed = hull.speed || 100;
    const weight = hull.weight || 2;
    if (hp >= 280 || speed <= 72 || weight >= 4.2) return 'heavy';
    if (speed >= 124 || hp <= 135) return 'light';
    return 'medium';
}

export function getBotProfile(b) {
    if (!b) return null;
    if (b._botProfile && b._botProfile._hullId === b.hullId && b._botProfile._gunId === b.gunId) {
        return b._botProfile;
    }

    const gun = b.gun || {};
    const hull = b.hull || {};
    const gunStyle = getGunStyle(gun);
    const hullClass = getHullClass(hull);
    const ideal = getGunIdeal(gun);
    const isIsida = !!gun.isIsida;
    const movementStyle = isIsida ? 'close' : gunStyle;

    let behavior;
    if (isIsida) {
        behavior = 'medic';
    } else if (hullClass === 'heavy') {
        behavior = movementStyle === 'close' ? 'juggernaut' : 'bastion';
    } else if (hullClass === 'light') {
        behavior = movementStyle === 'close' ? 'raider' : 'skirmisher';
    } else if (movementStyle === 'close') {
        behavior = 'assault';
    } else if (movementStyle === 'long') {
        behavior = 'marksman';
    } else {
        behavior = 'linefighter';
    }

    const role = movementStyle === 'close' ? 'short' : (movementStyle === 'long' ? 'long' : 'mid');

    let engageRange;
    if (movementStyle === 'close') {
        engageRange = Math.max(55, ideal * (hullClass === 'heavy' ? 0.64 : 0.74));
    } else if (movementStyle === 'long') {
        engageRange = Math.max(340, ideal * 0.9);
    } else {
        engageRange = ideal;
    }

    const rangeTol = movementStyle === 'close'
        ? 26
        : (movementStyle === 'long'
            ? clamp(ideal * 0.16, 55, 100)
            : clamp(ideal * 0.13, 24, 52));

    const retreatThreshold = behavior === 'juggernaut'
        ? 0
        : (hullClass === 'heavy' ? 0.22 : (hullClass === 'light' ? 0.34 : 0.29));

    const orbit = (hullClass === 'heavy')
        ? 0
        : (hullClass === 'light'
            ? (movementStyle === 'long' ? 0.4 : 0.7)
            : (movementStyle === 'long' ? 0.2 : 0.32));

    const backoff = behavior === 'juggernaut'
        ? 0
        : (hullClass === 'heavy' ? 0.3 : (hullClass === 'medium' ? 0.5 : 0.65));

    const profile = {
        _hullId: b.hullId,
        _gunId: b.gunId,
        gunStyle,
        movementStyle,
        hullClass,
        behavior,
        role,
        ideal,
        engageRange,
        rangeTol,
        retreatThreshold,
        orbit,
        backoff,
        fireCone: movementStyle === 'close' ? 0.55 : (movementStyle === 'long' ? 0.2 : 0.26),
        waypointRadius: hullClass === 'heavy' ? 54 : (hullClass === 'light' ? 34 : 44),
        repathInterval: hullClass === 'heavy' ? 1.3 : 1.1
    };

    b._botProfile = profile;
    return profile;
}
