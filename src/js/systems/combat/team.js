// Команды и правила урона.
import { isFreeForAll } from '../../state.js';

export function isSameTeam(a, b) {
    if (!a || !b) return false;
    if (isFreeForAll()) {
        return typeof a === 'object' && typeof b === 'object' && a === b;
    }
    const aFriendly = (a === 'player' || a === 'ally' || (typeof a === 'object' && (a.team === 'player' || a.team === 'ally')));
    const bFriendly = (b === 'player' || b === 'ally' || (typeof b === 'object' && (b.team === 'player' || b.team === 'ally')));
    return aFriendly === bFriendly;
}

export function canDamageTank(attackerOrTeam, target) {
    if (!target || !target.alive || target.dead || target.spawnTimer > 0) return false;

    // Разрешаем Рикошету попадать в своего владельца после хотя бы одного отскока от стены
    const isBouncedRicochetSelf = Boolean(
    attackerOrTeam &&
    typeof attackerOrTeam === 'object' &&
    attackerOrTeam.owner === target &&
    attackerOrTeam._hasBounced
    );
    if (isBouncedRicochetSelf) return true;

    const source = (attackerOrTeam && attackerOrTeam.owner) ? attackerOrTeam.owner : attackerOrTeam;
    if (isFreeForAll()) {
        if (typeof source === 'object' && source && source === target) {
            return false;
        }
        return true;
    }
    const attackerTeam = (typeof source === 'object' && source) ? source.team : source;
    if (!attackerTeam) return true;
    return !isSameTeam(attackerTeam, target.team);
}

export function canSplashDamageTank(shooterTeam, owner, target) {
    if (!target || !target.alive || target.dead || target.spawnTimer > 0) return false;
    if (owner && target === owner) return true;
    if (isFreeForAll()) return true;
    const team = owner ? owner.team : shooterTeam;
    if (!team) return true;
    return !isSameTeam(team, target.team);
}
