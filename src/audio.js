/**
 * AMB · 01 — Procedural Spatial Sound Engine (Web Audio API)
 * Pure synthesized tactile chrome acoustics with zero external audio files.
 * Optimized: pre-allocated noise buffer (zero scroll GC), auto-suspend when
 * muted or tab hidden (0% idle CPU), and clean one-shot node disconnection.
 */
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.ambientGain = null;
    this.whooshBuffer = null;
    this.enabled = false;
    this.initialized = false;
    this.lastScrollWhoosh = 0;
    this._suspendTimer = 0;

    document.addEventListener('visibilitychange', () => {
      if (!this.ctx || !this.enabled) return;
      if (document.hidden) {
        if (this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
      } else if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    });
  }

  _initContext() {
    if (this.initialized) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.0;
    this.master.connect(this.ctx.destination);

    // Subtle warm luxury ambient drone (C2 + G2 + D3 + G3 airy shimmer)
    this.ambientGain = this.ctx.createGain();
    this.ambientGain.gain.value = 0.0;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 340;
    lp.Q.value = 1.2;
    this.ambientGain.connect(lp);
    lp.connect(this.master);

    const freqs = [65.41, 98.0, 146.83, 196.0];
    for (let idx = 0; idx < freqs.length; idx++) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.value = freqs[idx];
      g.gain.value = idx === 0 ? 0.07 : 0.028 / (idx + 0.5);
      osc.connect(g);
      g.connect(this.ambientGain);
      osc.start();
    }

    // Pre-allocate filtered white-noise buffer once (avoids 20k sample alloc on every scroll)
    const len = Math.floor(this.ctx.sampleRate * 0.42);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
    }
    this.whooshBuffer = buf;

    this.initialized = true;
  }

  async toggle(forceState = null) {
    this._initContext();
    if (!this.ctx) return false;

    if (this._suspendTimer) {
      clearTimeout(this._suspendTimer);
      this._suspendTimer = 0;
    }

    this.enabled = forceState !== null ? forceState : !this.enabled;
    if (this.enabled && this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(this.enabled ? 0.85 : 0.0, now, 0.08);
    this.ambientGain.gain.cancelScheduledValues(now);
    this.ambientGain.gain.setTargetAtTime(this.enabled ? 0.55 : 0.0, now, 0.35);

    if (this.enabled) {
      this.playPowerOn();
    } else {
      // Suspend AudioContext after fade-out so idle audio thread uses 0% CPU
      this._suspendTimer = window.setTimeout(() => {
        this._suspendTimer = 0;
        if (!this.enabled && this.ctx && this.ctx.state === 'running') {
          this.ctx.suspend().catch(() => {});
        }
      }, 450);
    }
    return this.enabled;
  }

  /** Soft metallic chrome micro-click on hover */
  playHoverTick(pitch = 1.0) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(1680 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(640 * pitch, now + 0.032);

    filter.type = 'bandpass';
    filter.frequency.value = 1900 * pitch;
    filter.Q.value = 3.2;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.045, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    osc.onended = () => {
      osc.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
    osc.start(now);
    osc.stop(now + 0.045);
  }

  /** Tactile precision switch click */
  playClick(accent = 'chrome') {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const baseFreqs = {
      chrome: 920,
      violet: 580,
      amber: 740,
      orange: 660,
      cyan: 1180,
    };
    const f0 = baseFreqs[accent] || 880;

    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const g2 = this.ctx.createGain();

    osc.type = 'sine';
    osc2.type = 'triangle';
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(f0 * 0.88, now + 0.14);
    osc2.frequency.setValueAtTime(f0 * 2.0, now);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.09, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    g2.gain.value = 0.25;

    osc.connect(g);
    osc2.connect(g2);
    g2.connect(g);
    g.connect(this.master);

    osc.onended = () => {
      osc.disconnect();
      osc2.disconnect();
      g2.disconnect();
      g.disconnect();
    };
    osc.start(now);
    osc2.start(now);
    osc.stop(now + 0.18);
    osc2.stop(now + 0.18);
  }

  /** Silky spatial camera transition whoosh when changing 3D chapters */
  playTransitionWhoosh(direction = 1) {
    if (!this.enabled || !this.ctx || !this.whooshBuffer) return;
    const now = this.ctx.currentTime;
    if (now - this.lastScrollWhoosh < 0.35) return;
    this.lastScrollWhoosh = now;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.whooshBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2.4;
    if (direction >= 0) {
      bp.frequency.setValueAtTime(260, now);
      bp.frequency.exponentialRampToValueAtTime(1450, now + 0.22);
      bp.frequency.exponentialRampToValueAtTime(420, now + 0.42);
    } else {
      bp.frequency.setValueAtTime(1200, now);
      bp.frequency.exponentialRampToValueAtTime(320, now + 0.38);
    }

    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.0001, now);
    ng.gain.linearRampToValueAtTime(0.075, now + 0.14);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

    noise.connect(bp);
    bp.connect(ng);
    ng.connect(this.master);
    noise.onended = () => {
      noise.disconnect();
      bp.disconnect();
      ng.disconnect();
    };
    noise.start(now);

    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(direction >= 0 ? 78 : 112, now);
    sub.frequency.exponentialRampToValueAtTime(direction >= 0 ? 115 : 72, now + 0.35);
    sg.gain.setValueAtTime(0.0001, now);
    sg.gain.linearRampToValueAtTime(0.08, now + 0.08);
    sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
    sub.connect(sg);
    sg.connect(this.master);
    sub.onended = () => {
      sub.disconnect();
      sg.disconnect();
    };
    sub.start(now);
    sub.stop(now + 0.38);
  }

  /** Magnetic precision servo shimmer for 3D Exploded View */
  playExplodeServo(expanding = true) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = expanding ? [220, 329.63, 440, 659.25] : [659.25, 440, 329.63, 220];

    for (let i = 0; i < notes.length; i++) {
      const freq = notes[i];
      const t = now + i * 0.055;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * (expanding ? 1.06 : 0.94), t + 0.18);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.055, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      osc.connect(g);
      g.connect(this.master);
      osc.onended = () => {
        osc.disconnect();
        g.disconnect();
      };
      osc.start(t);
      osc.stop(t + 0.24);
    }
  }

  /** Electric cyan/orange neural pulse surge sound */
  playNeuralPulse() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const freqs = [293.66, 440.0, 587.33, 880.0, 1174.66];
    for (let i = 0; i < freqs.length; i++) {
      const f = freqs[i];
      const t = now + i * 0.032;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 1.015, t + 0.45);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.055 / (1 + i * 0.18), t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      osc.connect(g);
      g.connect(this.master);
      osc.onended = () => {
        osc.disconnect();
        g.disconnect();
      };
      osc.start(t);
      osc.stop(t + 0.6);
    }
  }

  /** Crystalline welcome chime when sound turns ON */
  playPowerOn() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [392.0, 587.33, 783.99];
    for (let idx = 0; idx < notes.length; idx++) {
      const t = now + idx * 0.06;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(notes[idx], t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.06, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      osc.connect(g);
      g.connect(this.master);
      osc.onended = () => {
        osc.disconnect();
        g.disconnect();
      };
      osc.start(t);
      osc.stop(t + 0.48);
    }
  }

  /** Lush warm major-9th confirmation chord on 1.000 € reservation */
  playReserveConfirm() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const chord = [261.63, 329.63, 392.0, 493.88, 587.33];
    for (let idx = 0; idx < chord.length; idx++) {
      const t = now + idx * 0.048;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(chord[idx], t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.075 / (1 + idx * 0.12), t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.15);
      osc.connect(g);
      g.connect(this.master);
      osc.onended = () => {
        osc.disconnect();
        g.disconnect();
      };
      osc.start(t);
      osc.stop(t + 1.2);
    }
  }
}

export const sound = new SoundEngine();
