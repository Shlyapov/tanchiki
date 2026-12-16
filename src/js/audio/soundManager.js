const createFallbackHowl = () => ({
    play() { return 0; },
    stop() {},
    volume() {},
    rate() {}
});

const createFallbackHowler = () => ({
    volume() {}
});

function resolveHowler() {
    const HowlRef = typeof window !== 'undefined' ? window.Howl : undefined;
    const HowlerRef = typeof window !== 'undefined' ? window.Howler : undefined;
    return {
        Howl: typeof HowlRef === 'function' ? HowlRef : createFallbackHowl,
        Howler: HowlerRef && typeof HowlerRef.volume === 'function' ? HowlerRef : createFallbackHowler()
    };
}

class SoundManager {
    constructor() {
        this.sounds = new Map();
        this.lastPlayedAt = new Map();
        this.activeLoops = new Map(); // id -> soundId
        this.muted = false;
        this.masterVolume = 0.7;
    }

    register(id, src, options = {}) {
        const { Howl } = resolveHowler();
        const howl = new Howl({
            src: Array.isArray(src) ? src : [src],
            volume: options.volume ?? 1,
            rate: options.rate ?? 1,
            loop: options.loop ?? false,
            preload: options.preload ?? true
        });
        this.sounds.set(id, {
            howl,
            cooldownMs: options.cooldownMs ?? 60,
            isLoop: Boolean(options.loop)
        });
    }

     play(id, { volumeScale = 1, rate, onEnd } = {}) {
        if (this.muted) return;
        const entry = this.sounds.get(id);
        if (!entry) {
            // console.warn('[SOUND missing]', id); // Тоже можно убрать
            return;
        }
        // console.log('[SOUND play]', id, { ... });

        const now = performance.now();
        const prev = this.lastPlayedAt.get(id) ?? -Infinity;
        if (now - prev < entry.cooldownMs) {
            if (typeof onEnd === 'function') onEnd();
            return;
        }
        this.lastPlayedAt.set(id, now);

        const soundId = entry.howl.play();
        if (!this._lastSoundIds) this._lastSoundIds = new Map();
        if (soundId !== undefined && soundId !== null) {
            this._lastSoundIds.set(id, soundId);
        }

        if (typeof volumeScale === 'number') {
            entry.howl.volume(Math.max(0, Math.min(1, volumeScale)), soundId);
        }
        if (typeof rate === 'number') {
            entry.howl.rate(rate, soundId);
        }
        if (typeof onEnd === 'function') {
            if (soundId !== undefined && soundId !== null && typeof entry.howl.once === 'function') {
                entry.howl.once('end', onEnd, soundId);
            } else {
                onEnd();
            }
        }
        const state = typeof entry.howl.state === 'function' ? entry.howl.state() : 'unknown';
        return soundId;
    }

    playLoop(key, { soundId: baseSoundId, volumeScale = 1, rate } = {}) {
        const entry = this.sounds.get(baseSoundId || key);
        if (!entry) return;

        if (this.muted) {
            this.stopLoop(key);
            return;
        }

        const clampedVol = Math.max(0, Math.min(1, volumeScale));
        let rec = this.activeLoops.get(key);

        if (!rec) {
            const playedId = entry.howl.play();
            if (playedId === undefined || playedId === null) return;
            rec = { soundId: playedId, howl: entry.howl };
            this.activeLoops.set(key, rec);
        }

        rec.howl.volume(clampedVol, rec.soundId);
        if (typeof rate === 'number') {
            rec.howl.rate(rate, rec.soundId);
        }
        return rec.soundId;
    }

    stopLoop(key) {
        const rec = this.activeLoops.get(key);
        if (rec && rec.howl && rec.soundId !== undefined && rec.soundId !== null) {
            rec.howl.stop(rec.soundId);
        }
        this.activeLoops.delete(key);
    }

    stopAllLoops() {
        for (const id of Array.from(this.activeLoops.keys())) {
            this.stopLoop(id);
        }
    }

    setMasterVolume(vol) {
        this.masterVolume = Math.max(0, Math.min(1, vol));
        const { Howler } = resolveHowler();
        Howler.volume(this.muted ? 0 : this.masterVolume);
    }

    toggleMute() {
        this.muted = !this.muted;
        if (this.muted) {
            this.stopAllLoops();
        }
        const { Howler } = resolveHowler();
        Howler.volume(this.muted ? 0 : this.masterVolume);
        return this.muted;
    }
    stop(id) {
        const entry = this.sounds.get(id);
        if (!entry || !entry.howl) return;
        const lastId = this._lastSoundIds?.get(id);
        if (lastId !== undefined && lastId !== null) {
            entry.howl.stop(lastId);
        } else {
            entry.howl.stop();
        }
    }
}

export const soundManager = new SoundManager();

let soundsInitialized = false;

export function initGameSounds() {
    // startGame() вызывается после каждого боя — не создаём Howl-объекты заново
    if (soundsInitialized) return;
    soundsInitialized = true;

    const AUDIO_PATH = import.meta.env.BASE_URL + 'audio/mp3/';
    // Смоки
    soundManager.register('smokey_shot', [AUDIO_PATH + 'smoky_shot.mp3'], { cooldownMs: 65 });
    soundManager.register('smokey_hit', [AUDIO_PATH + 'smoky_hit.mp3'], { cooldownMs: 45 });

    // Твинс (только выстрел)
    soundManager.register('twins_shot', [AUDIO_PATH + 'twins_shot.mp3'], { cooldownMs: 50 });

    // Рикошет (отдельно выстрел и отскок)
    soundManager.register('ricochet_shot', [AUDIO_PATH + 'ricochet_shot.mp3'], { cooldownMs: 65 });
    soundManager.register('ricochet_bounce', [AUDIO_PATH + 'ricochet.mp3'], { cooldownMs: 45 });
    soundManager.register('ricochet_hit', [AUDIO_PATH + 'ricochet_hit.mp3'], { cooldownMs: 45 });

    // Гром (выстрел и попадание)
    soundManager.register('thunder_shot', [AUDIO_PATH + 'thunder_shot.mp3'], { cooldownMs: 85 });
    soundManager.register('thunder_hit', [AUDIO_PATH + 'thunder_hit.mp3'], { cooldownMs: 55 });

    // Изида (зацикленный звук)
    soundManager.register('isida_loop', [AUDIO_PATH + 'isida.mp3'], { loop: true, cooldownMs: 40 });

    // Фриз (зацикленный звук)
    soundManager.register('freeze_loop', [AUDIO_PATH + 'freeze.mp3'], { loop: true, cooldownMs: 40 });

    // Огнемёт (зацикленный звук)
    soundManager.register('flame_loop', [AUDIO_PATH + 'firebird.mp3'], { loop: true, cooldownMs: 40 });

    // Рельса и прочие пушки на всякий случай
    soundManager.register('railgun_shot', [AUDIO_PATH + 'railgun.mp3'], { cooldownMs: 90 });
    soundManager.register('hammer_shot', [AUDIO_PATH + 'hammer_shot.mp3'], { cooldownMs: 75 });
    //soundManager.register('default_shot', [AUDIO_PATH + 'smoky_shot.mp3'], { cooldownMs: 60 });
    //soundManager.register('default_hit', [AUDIO_PATH + 'smoky_hit.mp3'], { cooldownMs: 45 });

    // Взрыв танка (и разрушение пропа)
    soundManager.register('tank_explode', [AUDIO_PATH + 'tank_explosion.mp3'], { cooldownMs: 80 });
    soundManager.register('prop_explode', [AUDIO_PATH + 'mine_explosion.mp3'], { cooldownMs: 60 });

    // Клик по кнопкам интерфейса
    soundManager.register('ui_click', [AUDIO_PATH + 'ui_click.mp3'], { cooldownMs: 60 });

    // Езда: сначала стартовый звук, затем зацикленная версия
    soundManager.register('engine_accelerate', [AUDIO_PATH + 'engine_accelerate.mp3'], { loop: false, cooldownMs: 0 });
    soundManager.register('engine_motion', [AUDIO_PATH + 'engine_motion.mp3'], { loop: true, cooldownMs: 40 });
    soundManager.register('engine_idle', [AUDIO_PATH + 'engine_idle.mp3'], { loop: true, cooldownMs: 40 });
}