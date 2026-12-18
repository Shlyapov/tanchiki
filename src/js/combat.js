// Боевая система. Код разложен по подмодулям src/js/systems/combat/,
// этот файл — точка входа (barrel), чтобы существующие импорты не менялись.

export { isFreeForAll } from './state.js';

export { isSameTeam, canDamageTank, canSplashDamageTank } from './systems/combat/team.js';
export { lineIntersectsProp, lineIntersectsSegmentProps, hasMapLineOfSight } from './systems/combat/los.js';
export { spawnSolidCircle, spawnFadeCircle, spawnGlow, spawnPenetrationSparks, spawnHealPlus, spawnTurretHitParticles, explode, updateParticles } from './systems/combat/particles.js';
export { healTank, damageTank, damageProp, splashDamage, updateTankStatuses, hasStatusEffects, needsHealing } from './systems/combat/damage.js';
export { stopTankStreamLoops } from './systems/combat/streams.js';
export { isIsidaTargetStillValid, findIsidaTarget, updateIsida } from './systems/combat/isida.js';
export { updateTankWeapons, fire, fireRailgunBeam } from './systems/combat/weapons.js';
export { applyBulletKnockback, applyRailKnockback, isBulletOutsideMap, updateBullets, updateBeams, buildRicochetPreview } from './systems/combat/bullets.js';
