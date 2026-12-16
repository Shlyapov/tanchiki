// Расходуемый боезапас орудия.
// Включается конфигом (`ammoMax`), без привязки к типу орудия:
// подходит и для потоковых (огнемёт/фриз/изида), и для обычных пушек.
//
// Непрерывные орудия тратят `ammoDrain` единиц в секунду, остальные —
// `ammoDrain` единиц за каждый фактический выстрел.
// `ammoStopOnEmpty`:
//   true  — при 0 стрельба прекращается до отпускания курка
//           (последний неполный выстрел разрешён);
//   false — после опустошения нужно накопить минимум `ammoDrain` аммо,
//           чтобы выстрелить ещё раз (авто-возобновление при удержании).
import { clamp } from '../../utils.js';

function isContinuousGun(g) {
    if (!g) return false;
    return !!(g.isIsida || g.isFlame || g.isFreeze || g.id === 'isida' || g.id === 'firebird' || g.id === 'freeze');
}

export function isAmmoGun(g) {
    return !!(g && typeof g.ammoMax === 'number' && g.ammoMax > 0);
}

function getDrain(g) {
    return (typeof g.ammoDrain === 'number' && g.ammoDrain > 0) ? g.ammoDrain : 10;
}

function getRegen(g) {
    return (typeof g.ammoRegen === 'number' && g.ammoRegen >= 0) ? g.ammoRegen : 6;
}

function stopsOnEmpty(g) {
    return g.ammoStopOnEmpty !== false;
}

function getAmmo(t) {
    const g = t.gun;
    if (typeof t.ammo !== 'number' || !Number.isFinite(t.ammo)) return g.ammoMax;
    return clamp(t.ammo, 0, g.ammoMax);
}

export function canAmmoFire(t) {
    const g = t && t.gun;
    if (!isAmmoGun(g)) return true;

    const ammo = getAmmo(t);
    if (ammo <= 0) return false;

    const stop = stopsOnEmpty(g);
    const drain = getDrain(g);

    if (isContinuousGun(g)) {
        if (stop) return !t._ammoEmpty;
        // При удержании курка после опустошения ждём минимум ammoDrain,
        // но уже начатую стрельбу не обрываем на пороге — только на 0.
        if (t._ammoEmpty) return ammo >= drain;
        return true;
    }

    // Обычные орудия: выстрел стоит ammoDrain.
    if (stop) return !t._ammoEmpty;
    return ammo >= drain;
}

// Вызывается из fire() для фактического выстрела обычного орудия.
// Для непрерывных орудий запас тратится во времени в updateAmmo().
export function consumeAmmoShot(t) {
    const g = t && t.gun;
    if (!isAmmoGun(g) || isContinuousGun(g)) return true;
    if (!canAmmoFire(t)) return false;

    const drain = getDrain(g);
    if (stopsOnEmpty(g)) {
        // Последний выстрел может добить остаток до нуля.
        t.ammo = Math.max(0, getAmmo(t) - drain);
    } else {
        const ammo = getAmmo(t);
        if (ammo < drain) return false;
        t.ammo = ammo - drain;
    }

    if (t.ammo <= 0) {
        t.ammo = 0;
        t._ammoEmpty = true;
    }
    return true;
}

// Возвращает true, если орудие действительно стреляет в этом тике
// (для непрерывных орудий запас израсходован на dt).
// Иначе восстанавливает запас и возвращает false.
export function updateAmmo(t, dt, wantsFire) {
    const g = t && t.gun;
    if (!t || !isAmmoGun(g) || !(dt > 0)) return false;

    const max = g.ammoMax;
    const drain = getDrain(g);
    const regen = getRegen(g);
    const continuous = isContinuousGun(g);
    const stop = stopsOnEmpty(g);

    t.ammo = getAmmo(t);
    if (t.ammo <= 0) {
        t.ammo = 0;
        t._ammoEmpty = true;
    }

    // Отпустили курок — снимаем блокировку «стоп при опустошении».
    if (!wantsFire && stop) {
        t._ammoEmpty = false;
    }
    // Режим с минимальным порогом: накопили ammoDrain — можно стрелять снова.
    if (!stop && t._ammoEmpty && t.ammo >= drain) {
        t._ammoEmpty = false;
    }

    if (wantsFire && canAmmoFire(t)) {
        if (continuous) {
            t.ammo = Math.max(0, t.ammo - drain * dt);
            if (t.ammo <= 0) {
                t.ammo = 0;
                t._ammoEmpty = true;
                return false;
            }
            return true;
        }
        // Обычные орудия тратят заряд в fire(); пока курок нажат,
        // запас не восстанавливается.
        //return true;
    }

    // Не стреляем (курок отпущен или оружие заблокировано пустым запасом).
    t.ammo = Math.min(max, t.ammo + regen * dt);
    if (!stop && t._ammoEmpty && t.ammo >= drain) {
        t._ammoEmpty = false;
    }
    return false;
}
