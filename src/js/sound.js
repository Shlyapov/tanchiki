import { clamp } from './utils.js';
import { G } from './game.js';

function getWorldAttenuation(x, y, maxDist = 1150, minGain = 0.05) {
    if (typeof x !== 'number' || typeof y !== 'number') return 1;

    let refX = null;
    let refY = null;

    if (G && G.player && G.player.alive) {
        refX = G.player.x;
        refY = G.player.y;
    } else if (G && G.cam) {
        refX = G.cam.x + (typeof innerWidth === 'number' ? innerWidth * 0.5 : 640);
        refY = G.cam.y + (typeof innerHeight === 'number' ? innerHeight * 0.5 : 360);
    }

    if (typeof refX !== 'number' || typeof refY !== 'number') return 1;

    const d = Math.hypot(x - refX, y - refY);
    if (d <= 140) return 1;
    if (d >= maxDist) return 0;

    const t = 1 - (d - 140) / (maxDist - 140);
    // Плавная кривая затухания, чтобы вдалеке звук не обрубался резко
    const curved = t * t * (3 - 2 * t);
    return Math.max(minGain, curved);
}

class SoundEngine {
    constructor() {
        this.ctx = null;
        this.master = null;
        this.muted = false;
        this.volume = 0.35;

        this._engineOsc = null;
        this._engineGain = null;
        this._lastIsidaTick = 0;
    }

    unlock() {
        if (this.muted) return null;
        if (!this.ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return null;
            this.ctx = new AudioCtx();
            this.master = this.ctx.createGain();
            this.master.gain.value = this.volume;
            this.master.connect(this.ctx.destination);
        }
        if (this.ctx.state === 'suspended') {
            this.ctx.resume().catch(() => {});
        }
        return this.ctx;
    }

    setMuted(m) {
        this.muted = Boolean(m);
        if (this.master && this.ctx) {
            this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
        }
    }

    playShot(gunId, gun = null, x = null, y = null) {
        const ctx = this.unlock();
        if (!ctx || this.muted) return;

        const att = getWorldAttenuation(x, y, 1300, 0.06);
        if (att <= 0) return;

        const now = ctx.currentTime;
        const id = gunId || (gun && gun.id) || 'default';

        if (id === 'railgun') {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(620, now);
            osc.frequency.exponentialRampToValueAtTime(75, now + 0.22);

            gain.gain.setValueAtTime(0.28 * att, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

            osc.connect(gain);
            gain.connect(this.master);
            osc.start(now);
            osc.stop(now + 0.25);
            return;
        }

        if (id === 'ricochet') {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(420, now);
            osc.frequency.exponentialRampToValueAtTime(160, now + 0.12);

            gain.gain.setValueAtTime(0.2 * att, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

            osc.connect(gain);
            gain.connect(this.master);
            osc.start(now);
            osc.stop(now + 0.14);
            return;
        }

        if (id === 'thunder') {
            this._noiseBurst(0.24, 340, 0.32 * att);
            this._punchOsc(130, 38, 0.22, 0.3 * att, 'triangle');
            return;
        }

        const pitchMult = id === 'twins' ? 1.25 : (id === 'hammer' ? 0.78 : 1.0);
        const jitter = 0.94 + Math.random() * 0.12;
        this._punchOsc(190 * pitchMult * jitter, 52 * pitchMult, 0.11, 0.24 * att, 'square');
        this._noiseBurst(0.07, 900 * pitchMult, 0.14 * att);
    }

    playHit(isTank = true, isBounce = false, x = null, y = null) {
        const ctx = this.unlock();
        if (!ctx || this.muted) return;

        const att = getWorldAttenuation(x, y, 1050, 0.04);
        if (att <= 0) return;

        const now = ctx.currentTime;

        if (isBounce) {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(520 + Math.random() * 140, now);
            osc.frequency.exponentialRampToValueAtTime(240, now + 0.08);
            gain.gain.setValueAtTime(0.16 * att, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
            osc.connect(gain);
            gain.connect(this.master);
            osc.start(now);
            osc.stop(now + 0.09);
            return;
        }

        if (isTank) {
            this._punchOsc(260, 95, 0.07, 0.18 * att, 'triangle');
        } else {
            this._noiseBurst(0.05, 650, 0.11 * att);
        }
    }

    playExplosion(big = false, x = null, y = null) {
        const ctx = this.unlock();
        if (!ctx || this.muted) return;

        const att = getWorldAttenuation(x, y, big ? 1500 : 1000, 0.06);
        if (att <= 0) return;

        const dur = big ? 0.48 : 0.22;
        const vol = (big ? 0.38 : 0.2) * att;
        this._noiseBurst(dur, big ? 260 : 480, vol);
        this._punchOsc(big ? 95 : 140, 28, dur, vol, 'sine');
    }

    updateIsidaSound(isHealing = false, x = null, y = null) {
        const ctx = this.unlock();
        if (!ctx || this.muted) return;

        const att = getWorldAttenuation(x, y, 800, 0.03);
        if (att <= 0) return;

        const now = ctx.currentTime;
        if (now - this._lastIsidaTick < 0.08) return;
        this._lastIsidaTick = now;

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const baseFreq = isHealing ? 540 : 310;
        osc.frequency.setValueAtTime(baseFreq + Math.random() * 50, now);
        osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.18, now + 0.07);

        gain.gain.setValueAtTime(0.07 * att, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

        osc.connect(gain);
        gain.connect(this.master);
        osc.start(now);
        osc.stop(now + 0.08);
    }

    updateDriveHum(speedRatio = 0, turnRatio = 0, active = false) {
        if (!this.ctx || !this.master) return;
        const now = this.ctx.currentTime;

        if (!active || this.muted) {
            if (this._engineGain) {
                this._engineGain.gain.setTargetAtTime(0.0001, now, 0.08);
            }
            return;
        }

        if (!this._engineOsc) {
            this._engineOsc = this.ctx.createOscillator();
            this._engineGain = this.ctx.createGain();
            this._engineOsc.type = 'sawtooth';
            this._engineOsc.frequency.value = 55;
            this._engineGain.gain.value = 0.0001;
            this._engineOsc.connect(this._engineGain);
            this._engineGain.connect(this.master);
            this._engineOsc.start(now);
        }

        const load = clamp(Math.max(Math.abs(speedRatio), Math.abs(turnRatio) * 0.7), 0, 1);
        const targetFreq = 48 + load * 68;
        const targetGain = 0.015 + load * 0.065;

        this._engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.06);
        this._engineGain.gain.setTargetAtTime(targetGain, now, 0.06);
    }

    _punchOsc(startFreq, endFreq, duration, gainPeak, type = 'triangle') {
        const ctx = this.ctx;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(Math.max(20, startFreq), now);
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);

        gain.gain.setValueAtTime(Math.max(0.0002, gainPeak), now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

        osc.connect(gain);
        gain.connect(this.master);
        osc.start(now);
        osc.stop(now + duration + 0.01);
    }

    _noiseBurst(duration, cutoffFreq, gainPeak) {
        const ctx = this.ctx;
        const now = ctx.currentTime;
        const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
        const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < sampleCount; i++) {
            data[i] = Math.random() * 2 - 1;
        }

        const src = ctx.createBufferSource();
        src.buffer = buffer;

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(cutoffFreq, now);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(Math.max(0.0002, gainPeak), now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.master);
        src.start(now);
        src.stop(now + duration + 0.01);
    }
}

export const sfx = new SoundEngine();