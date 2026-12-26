import type { WeaponId } from '../sim/types';

type AudioContextCtor = new () => AudioContext;

function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private engineOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private driftSource: AudioBufferSourceNode | null = null;
  private driftGain: GainNode | null = null;

  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;

  private muted = false;
  private volume = 0.8;
  private disposed = false;

  unlock(): void {
    if (this.disposed) return;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => undefined);
      }
      return;
    }
    const Ctor = getAudioContextCtor();
    if (!Ctor) return;
    try {
      const ctx = new Ctor();
      this.ctx = ctx;
      this.buildGraph(ctx);
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => undefined);
      }
    } catch {
      this.ctx = null;
      this.master = null;
    }
  }

  private buildGraph(ctx: AudioContext): void {
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : this.volume;
    master.connect(ctx.destination);
    this.master = master;

    // 1 second of white noise reused by drift + one-shot SFX
    const buffer = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate)), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;

    // Engine loop: sawtooth + lowpass
    const engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 320;
    const engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start();
    this.engineOsc = engineOsc;
    this.engineFilter = engineFilter;
    this.engineGain = engineGain;

    // Drift screech: bandpass noise
    const driftSource = ctx.createBufferSource();
    driftSource.buffer = buffer;
    driftSource.loop = true;
    const driftFilter = ctx.createBiquadFilter();
    driftFilter.type = 'bandpass';
    driftFilter.frequency.value = 1900;
    driftFilter.Q.value = 1.4;
    const driftGain = ctx.createGain();
    driftGain.gain.value = 0;
    driftSource.connect(driftFilter);
    driftFilter.connect(driftGain);
    driftGain.connect(master);
    driftSource.start();
    this.driftSource = driftSource;
    this.driftGain = driftGain;

    // Police siren: dual-tone sine
    const sirenOsc = ctx.createOscillator();
    sirenOsc.type = 'sine';
    sirenOsc.frequency.value = 660;
    const sirenGain = ctx.createGain();
    sirenGain.gain.value = 0;
    sirenOsc.connect(sirenGain);
    sirenGain.connect(master);
    sirenOsc.start();
    this.sirenOsc = sirenOsc;
    this.sirenGain = sirenGain;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    const ctx = this.ctx;
    const master = this.master;
    if (ctx && master) {
      try {
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setValueAtTime(muted ? 0 : this.volume, ctx.currentTime);
      } catch {
        master.gain.value = muted ? 0 : this.volume;
      }
    }
    if (muted) {
      this.silenceContinuous();
    }
  }

  private silenceContinuous(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      const t = ctx.currentTime;
      this.engineGain?.gain.setValueAtTime(0, t);
      this.driftGain?.gain.setValueAtTime(0, t);
      this.sirenGain?.gain.setValueAtTime(0, t);
    } catch {
      // ignore audio scheduling failures
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  setVolume(v: number): void {
    this.volume = clamp01(v);
    const ctx = this.ctx;
    const master = this.master;
    if (ctx && master && !this.muted) {
      try {
        master.gain.setValueAtTime(this.volume, ctx.currentTime);
      } catch {
        master.gain.value = this.volume;
      }
    }
  }

  getVolume(): number {
    return this.volume;
  }

  updateContinuous(
    engineSpeedNorm: number,
    drifting: boolean,
    nearestPoliceDist: number,
    inVehicle = true,
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.muted) {
      this.silenceContinuous();
      return;
    }
    try {
      const t = ctx.currentTime;
      const speed = clamp01(engineSpeedNorm);

      if (this.engineOsc && this.engineFilter && this.engineGain) {
        this.engineOsc.frequency.setTargetAtTime(55 + speed * 135, t, 0.05);
        this.engineFilter.frequency.setTargetAtTime(320 + speed * 1400, t, 0.05);
        this.engineGain.gain.setTargetAtTime(inVehicle ? 0.018 + speed * 0.06 : 0, t, 0.08);
      }

      if (this.driftGain) {
        this.driftGain.gain.setTargetAtTime(drifting ? 0.14 : 0, t, 0.05);
      }

      if (this.sirenOsc && this.sirenGain) {
        if (nearestPoliceDist < 60) {
          const att = Math.max(0, 1 - nearestPoliceDist / 60);
          this.sirenGain.gain.setTargetAtTime(0.12 * att, t, 0.1);
          const flip = Math.floor(t / 0.45) % 2 === 0;
          this.sirenOsc.frequency.setTargetAtTime(flip ? 660 : 880, t, 0.03);
        } else {
          this.sirenGain.gain.setTargetAtTime(0, t, 0.1);
        }
      }
    } catch {
      // ignore audio scheduling failures
    }
  }

  private ready(): AudioContext | null {
    if (this.disposed || this.muted) return null;
    const ctx = this.ctx;
    if (!ctx || !this.master) return null;
    return ctx;
  }

  private playNoise(
    ctx: AudioContext,
    duration: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    peakGain: number,
    delay = 0,
  ): void {
    if (!this.noiseBuffer || !this.master) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freqStart, t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(peakGain, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(t0);
    src.stop(t0 + duration + 0.02);
  }

  private playTone(
    ctx: AudioContext,
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    duration: number,
    peakGain: number,
    delay = 0,
  ): void {
    if (!this.master) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(peakGain, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  playGunshot(weapon: WeaponId, distance: number): void {
    const ctx = this.ready();
    if (!ctx) return;
    const att = clamp01(1 - distance / 90);
    if (att <= 0.01) return;
    try {
      if (weapon === 'pistol') {
        this.playNoise(ctx, 0.12, 'bandpass', 1800, 600, 0.28 * att);
        this.playTone(ctx, 'square', 240, 70, 0.1, 0.16 * att);
      } else if (weapon === 'smg') {
        this.playNoise(ctx, 0.07, 'highpass', 2200, 1200, 0.2 * att);
        this.playTone(ctx, 'square', 320, 110, 0.06, 0.1 * att);
      } else {
        this.playNoise(ctx, 0.28, 'lowpass', 1400, 300, 0.42 * att);
        this.playTone(ctx, 'sawtooth', 130, 38, 0.22, 0.24 * att);
      }
    } catch {
      // ignore audio failures
    }
  }

  playExplosion(distance: number): void {
    const ctx = this.ready();
    if (!ctx) return;
    const att = clamp01(1 - distance / 120);
    if (att <= 0.01) return;
    try {
      this.playTone(ctx, 'sine', 75, 24, 0.7, 0.5 * att);
      this.playNoise(ctx, 0.9, 'lowpass', 900, 120, 0.45 * att);
    } catch {
      // ignore audio failures
    }
  }

  playRobbery(): void {
    const ctx = this.ready();
    if (!ctx) return;
    try {
      this.playTone(ctx, 'square', 660, 660, 0.09, 0.12);
      this.playTone(ctx, 'square', 880, 880, 0.09, 0.12, 0.1);
      this.playTone(ctx, 'sine', 1318.5, 1318.5, 0.22, 0.12, 0.22);
    } catch {
      // ignore audio failures
    }
  }

  playGlassSmash(distance = 0): void {
    const ctx = this.ready();
    if (!ctx) return;
    const att = clamp01(1 - distance / 70);
    if (att <= 0.01) return;
    try {
      this.playNoise(ctx, 0.24, 'highpass', 4200, 1600, 0.32 * att);
      this.playTone(ctx, 'triangle', 2100, 900, 0.16, 0.14 * att);
      this.playTone(ctx, 'sine', 3200, 1800, 0.1, 0.08 * att, 0.04);
    } catch {
      // ignore audio failures
    }
  }

  playAlarm(distance = 0): void {
    const ctx = this.ready();
    if (!ctx) return;
    const att = clamp01(1 - distance / 90);
    if (att <= 0.01) return;
    try {
      this.playTone(ctx, 'square', 880, 880, 0.14, 0.07 * att);
      this.playTone(ctx, 'square', 660, 660, 0.14, 0.07 * att, 0.16);
      this.playTone(ctx, 'square', 880, 880, 0.14, 0.07 * att, 0.32);
    } catch {
      // ignore audio failures
    }
  }

  playSpray(): void {
    const ctx = this.ready();
    if (!ctx) return;
    try {
      this.playNoise(ctx, 0.65, 'bandpass', 2600, 1100, 0.2);
      this.playTone(ctx, 'sine', 520, 780, 0.35, 0.06, 0.25);
    } catch {
      // ignore audio failures
    }
  }

  playCrash(distance: number): void {
    const ctx = this.ready();
    if (!ctx) return;
    const att = clamp01(1 - distance / 80);
    if (att <= 0.01) return;
    try {
      this.playNoise(ctx, 0.22, 'bandpass', 900, 300, 0.3 * att);
      this.playTone(ctx, 'triangle', 180, 60, 0.18, 0.14 * att);
    } catch {
      // ignore audio failures
    }
  }

  playCashChime(): void {
    const ctx = this.ready();
    if (!ctx) return;
    try {
      this.playTone(ctx, 'sine', 880, 880, 0.1, 0.12);
      this.playTone(ctx, 'sine', 1318.5, 1318.5, 0.16, 0.12, 0.09);
    } catch {
      // ignore audio failures
    }
  }

  playWasted(): void {
    const ctx = this.ready();
    if (!ctx) return;
    try {
      this.playTone(ctx, 'sawtooth', 170, 42, 0.65, 0.22);
      this.playNoise(ctx, 0.35, 'lowpass', 420, 90, 0.2);
    } catch {
      // ignore audio failures
    }
  }

  playPickup(): void {
    const ctx = this.ready();
    if (!ctx) return;
    try {
      this.playTone(ctx, 'sine', 660, 660, 0.08, 0.1);
      this.playTone(ctx, 'sine', 990, 990, 0.12, 0.1, 0.07);
    } catch {
      // ignore audio failures
    }
  }

  playMissionComplete(): void {
    const ctx = this.ready();
    if (!ctx) return;
    try {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        this.playTone(ctx, 'triangle', freq, freq, 0.2, 0.12, idx * 0.09);
      });
    } catch {
      // ignore audio failures
    }
  }

  playMissionFail(): void {
    const ctx = this.ready();
    if (!ctx) return;
    try {
      this.playTone(ctx, 'sawtooth', 392, 330, 0.22, 0.1);
      this.playTone(ctx, 'sawtooth', 294, 196, 0.3, 0.1, 0.2);
    } catch {
      // ignore audio failures
    }
  }

  dispose(): void {
    this.disposed = true;
    try {
      this.engineOsc?.stop();
      this.driftSource?.stop();
      this.sirenOsc?.stop();
    } catch {
      // ignore
    }
    try {
      void this.ctx?.close().catch(() => undefined);
    } catch {
      // ignore
    }
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.engineOsc = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.driftSource = null;
    this.driftGain = null;
    this.sirenOsc = null;
    this.sirenGain = null;
  }
}
