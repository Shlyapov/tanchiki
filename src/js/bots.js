// ИИ ботов. Код разложен по подмодулям src/js/systems/bot/,
// этот файл — точка входа (barrel), чтобы существующие импорты не менялись.

export { isPointBlockedForBot } from './systems/bot/navGrid.js';
export { updateBot } from './systems/bot/movement.js';
