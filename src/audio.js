/**
 * AMB-01 - Minimal Tactile Audio Feedback (Web Audio API)
 * Crisp, quiet mechanical clicks only. Zero ambient drone, zero whooshes, zero synth chords.
 */
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = false;
    this.initialized = false;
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
    this.master.gain.setTargetAtTime(this.enabled ? 0.55 : 0.0, now, 0.04);

    if (this.enabled) {
      this.playClick('chrome');
    } else {
      this._suspendTimer = window.setTimeout(() => {
        this._suspendTimer = 0;
        if (!this.enabled && this.ctx && this.ctx.state === 'running') {
          this.ctx.suspend().catch(() => {});
        }
      }, 250);
    }
    return this.enabled;
  }

  playClick(accent = 'chrome') {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const freqs = {
      chrome: 860,
      violet: 620,
      amber: 740,
      orange: 680,
      cyan: 1020,
    };
    const f0 = freqs[accent] || 820;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(f0 * 0.45, now + 0.028);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.06, now + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);

    osc.connect(g);
    g.connect(this.master);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
    osc.start(now);
    osc.stop(now + 0.036);
  }

  playPulse() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.12);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.055, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

    osc.connect(g);
    g.connect(this.master);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
    osc.start(now);
    osc.stop(now + 0.24);
  }
}

export const sound = new SoundEngine();
