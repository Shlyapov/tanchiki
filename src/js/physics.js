// Физика танков. Код разложен по подмодулям src/js/systems/physics/,
// этот файл — точка входа (barrel), чтобы существующие импорты не менялись.

export {
    toLocalProp,
    toWorldOffset,
    pointInProp,
    inWater,
    hasLOS,
    propBlocksPoint,
    sweepPropHit,
    pointOutsideBoundary,
    blockedAhead
} from './systems/physics/queries.js';

export { applyTankDriveAndGrip } from './systems/physics/drive.js';

export { collideObbVsObb, resolveTankHullProps, clampToMap } from './systems/physics/collision.js';

export { applyProjectileHullImpact, applyGunRecoil } from './systems/physics/impulses.js';

export { getNormalizedHullWeight, getHullCornersWorld, getHullMomentOfInertia } from './systems/physics/hull.js';

