import { WeatherType } from './types';

function makeDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 256;
  const buffer = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buffer);
  const deg = Math.PI / 180;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

export class ProceduralAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;

  // Multi-layer Twin-Turbo V8 Engine synth
  private subOsc: OscillatorNode | null = null;
  private growlOsc: OscillatorNode | null = null;
  private screamOsc: OscillatorNode | null = null;
  private engFilter: BiquadFilterNode | null = null;
  private engGain: GainNode | null = null;

  // Dynamic Turbo Spool Whistle
  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;

  // Tire screech / gravel / wet road
  private driftFilter: BiquadFilterNode | null = null;
  private driftGain: GainNode | null = null;

  // Wind rush + biome weather ambience
  private ambFilter: BiquadFilterNode | null = null;
  private ambGain: GainNode | null = null;

  private muted = false;
  private unlocked = false;
  private engineStyle: 'v8_gt' | 'suv_turbo' | 'muscle_v8' = 'v8_gt';
  private lastGear = 1;
  private lastThrottle = 0;
  private lastRpm = 1100;

  public unlock() {
    if (this.unlocked) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.48;
      this.masterGain.connect(this.ctx.destination);

      // Shared white noise buffer
      const bufferSize = this.ctx.sampleRate * 2;
      this.noiseBuf = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Soft-clipping wave shaper for aggressive authentic supercar exhaust grit
      const shaper = this.ctx.createWaveShaper();
      shaper.curve = makeDistortionCurve(18);
      shaper.oversample = '2x';

      this.engFilter = this.ctx.createBiquadFilter();
      this.engFilter.type = 'lowpass';
      this.engFilter.frequency.value = 420;
      this.engFilter.Q.value = 1.8;

      this.engGain = this.ctx.createGain();
      this.engGain.gain.value = 0;

      // Sub-bass rumble
      this.subOsc = this.ctx.createOscillator();
      this.subOsc.type = 'triangle';
      this.subOsc.frequency.value = 44;

      // Primary V8 cylinder growl
      this.growlOsc = this.ctx.createOscillator();
      this.growlOsc.type = 'sawtooth';
      this.growlOsc.frequency.value = 88;

      // High harmonic redline scream
      this.screamOsc = this.ctx.createOscillator();
      this.screamOsc.type = 'sawtooth';
      this.screamOsc.frequency.value = 176;

      const screamGain = this.ctx.createGain();
      screamGain.gain.value = 0.28;

      this.subOsc.connect(shaper);
      this.growlOsc.connect(shaper);
      this.screamOsc.connect(screamGain);
      screamGain.connect(shaper);
      shaper.connect(this.engFilter);
      this.engFilter.connect(this.engGain);
      this.engGain.connect(this.masterGain);

      this.subOsc.start();
      this.growlOsc.start();
      this.screamOsc.start();

      // Twin-Turbo spool whistle
      this.turboOsc = this.ctx.createOscillator();
      this.turboOsc.type = 'sine';
      this.turboOsc.frequency.value = 1200;
      this.turboGain = this.ctx.createGain();
      this.turboGain.gain.value = 0;
      this.turboOsc.connect(this.turboGain);
      this.turboGain.connect(this.masterGain);
      this.turboOsc.start();

      // Tire screech / off-road gravel
      const driftSrc = this.ctx.createBufferSource();
      driftSrc.buffer = this.noiseBuf;
      driftSrc.loop = true;
      this.driftFilter = this.ctx.createBiquadFilter();
      this.driftFilter.type = 'bandpass';
      this.driftFilter.frequency.value = 1480;
      this.driftFilter.Q.value = 2.8;
      this.driftGain = this.ctx.createGain();
      this.driftGain.gain.value = 0;
      driftSrc.connect(this.driftFilter);
      this.driftFilter.connect(this.driftGain);
      this.driftGain.connect(this.masterGain);
      driftSrc.start();

      // Ambient wind / rain / surf bed
      const ambSrc = this.ctx.createBufferSource();
      ambSrc.buffer = this.noiseBuf;
      ambSrc.loop = true;
      this.ambFilter = this.ctx.createBiquadFilter();
      this.ambFilter.type = 'lowpass';
      this.ambFilter.frequency.value = 420;
      this.ambGain = this.ctx.createGain();
      this.ambGain.gain.value = 0.06;
      ambSrc.connect(this.ambFilter);
      this.ambFilter.connect(this.ambGain);
      this.ambGain.connect(this.masterGain);
      ambSrc.start();

      this.unlocked = true;
    } catch {
      // Ignore Web Audio unsupported errors gracefully
    }
  }

  public setMuted(m: boolean) {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.48, this.ctx.currentTime, 0.06);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setEngineStyle(style: 'v8_gt' | 'suv_turbo' | 'muscle_v8') {
    this.engineStyle = style;
  }

  public playExhaustPop(intensity = 0.8) {
    if (!this.ctx || !this.masterGain || !this.noiseBuf || this.muted) return;
    const now = this.ctx.currentTime;

    // Punchy low exhaust crack
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.085);
    g.gain.setValueAtTime(0.24 * intensity, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);

    // Filtered crackle burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 780 + Math.random() * 520;
    bp.Q.value = 1.4;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.22 * intensity, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.075);
  }

  public playBlowOffValve() {
    if (!this.ctx || !this.masterGain || !this.noiseBuf || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(3400, now);
    bp.frequency.exponentialRampToValueAtTime(1400, now + 0.24);
    bp.Q.value = 3.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.28);
  }

  public update(
    activeDriving: boolean,
    rpm: number,
    gear: number,
    throttle: number,
    isDrifting: boolean,
    isOffRoad: boolean,
    speedKmh: number,
    isNitro: boolean,
    weather: WeatherType
  ): { didShiftPop: boolean } {
    let didShiftPop = false;
    if (!this.unlocked || !this.ctx || !this.subOsc || !this.growlOsc || !this.screamOsc || !this.engGain || !this.engFilter) {
      return { didShiftPop };
    }
    const now = this.ctx.currentTime;

    if (!activeDriving) {
      this.engGain.gain.setTargetAtTime(0.0, now, 0.12);
      this.turboGain?.gain.setTargetAtTime(0.0, now, 0.12);
      this.driftGain?.gain.setTargetAtTime(0.0, now, 0.1);
      this.ambGain?.gain.setTargetAtTime(0.07, now, 0.25);
      return { didShiftPop };
    }

    // Trigger authentic exhaust pop on upshifts or high-RPM throttle lift-off!
    if (gear > this.lastGear && speedKmh > 25) {
      this.playExhaustPop(0.9);
      didShiftPop = true;
    }
    if (this.lastThrottle > 0.5 && throttle < 0.2 && this.lastRpm > 5400) {
      this.playBlowOffValve();
      this.playExhaustPop(0.55);
      didShiftPop = true;
    }
    this.lastGear = gear;
    this.lastThrottle = throttle;
    this.lastRpm = rpm;

    const rNorm = Math.min(1, Math.max(0, rpm / 8500));
    const pitchMult = this.engineStyle === 'muscle_v8' ? 0.72 : this.engineStyle === 'suv_turbo' ? 0.84 : 1.0;
    const base = (36 + rNorm * 145 + (isNitro ? 24 : 0)) * pitchMult;

    this.subOsc.frequency.setTargetAtTime(base, now, 0.04);
    this.growlOsc.frequency.setTargetAtTime(base * 2.0, now, 0.04);
    this.screamOsc.frequency.setTargetAtTime(base * (this.engineStyle === 'muscle_v8' ? 2.98 : 3.98), now, 0.04);

    this.engFilter.frequency.setTargetAtTime(240 + rNorm * 2200 + throttle * 520 + (isNitro ? 480 : 0), now, 0.05);
    this.engGain.gain.setTargetAtTime(0.05 + throttle * 0.13 + (isNitro ? 0.06 : 0), now, 0.05);

    if (this.turboOsc && this.turboGain) {
      this.turboOsc.frequency.setTargetAtTime(980 + rNorm * 3200 + (isNitro ? 700 : 0), now, 0.08);
      this.turboGain.gain.setTargetAtTime(throttle * Math.pow(rNorm, 1.4) * (isNitro ? 0.045 : 0.025), now, 0.08);
    }

    if (this.driftGain && this.driftFilter) {
      const driftAmt = isDrifting && speedKmh > 16 ? 0.125 : isOffRoad && speedKmh > 15 ? 0.06 : 0;
      this.driftFilter.frequency.setTargetAtTime(isOffRoad ? 440 : 1550, now, 0.06);
      this.driftGain.gain.setTargetAtTime(driftAmt, now, 0.06);
    }

    if (this.ambGain && this.ambFilter) {
      const isRain = weather === 'rain' || weather === 'storm';
      this.ambFilter.frequency.setTargetAtTime(isRain ? 1850 : 320 + speedKmh * 5.2, now, 0.18);
      this.ambGain.gain.setTargetAtTime(isRain ? 0.22 : weather === 'dust' ? 0.14 : 0.04 + Math.min(speedKmh / 210, 0.14), now, 0.2);
    }

    return { didShiftPop };
  }

  public playDiscoveryChime() {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t = now + idx * 0.085;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.68);
    });
  }

  public playImpact(strength = 0.6) {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.16);
    g.gain.setValueAtTime(Math.min(0.32, strength * 0.32), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playThunder() {
    if (!this.ctx || !this.masterGain || !this.noiseBuf || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(340, now);
    lp.frequency.exponentialRampToValueAtTime(65, now + 2.4);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.32, now + 0.09);
    g.gain.exponentialRampToValueAtTime(0.001, now + 2.6);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 2.7);
  }

  public playEventChime() {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [587.33, 739.99, 880.0, 1174.66];
    notes.forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.value = f;
      const t = now + idx * 0.065;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.16, t + 0.018);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.46);
    });
  }

  public dispose() {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
