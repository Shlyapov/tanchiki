// ИИ ботов. Код разложен по подмодулям src/js/systems/bot/,
// этот файл — точка входа (barrel), чтобы существующие импорты не менялись.

export { isPointBlockedForBot } from './systems/bot/navGrid.js';
export { isCloseRangeGun } from './systems/bot/targeting.js';
export { updateBot, moveTowards } from './systems/bot/movement.js';
