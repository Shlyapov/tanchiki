// Остановка зацикленных звуков оружия (огнемёт/фриз/изида).
import { G } from '../../state.js';
import { soundManager } from '../../audio/soundManager.js';

export function stopTankStreamLoops(t) {
    if (!t) return;
    if (t._uid) {
        soundManager.stopLoop(`freeze_loop_${t._uid}`);
        soundManager.stopLoop(`flame_loop_${t._uid}`);
        soundManager.stopLoop(`isida_loop_${t._uid}`);
    }
    if (t === G.player) {
        soundManager.stopLoop('freeze_loop');
        soundManager.stopLoop('flame_loop');
        soundManager.stopLoop('isida_loop');
    }
}
