import { midiToFrequency } from '../core/chart/pitch';
import type { Articulation } from '../core/chart/types';
import type { ReverbPreset } from '../core/game/types';
import { createAcousticImpulseResponse } from './impulseResponse';

export interface PlayNoteParams {
  midi: number;
  velocity: number; // 0.05 .. 1.0
  durationSec: number;
  delaySec?: number; // optional roll / micro-arpeggio / grace offset
  articulation?: Articulation;
  pedaled?: boolean;
}

interface ActiveVoice {
  stopAt: (when: number, fadeSec?: number) => void;
  startedAt: number;
  expectedEndAt: number;
  midi: number;
}

const MAX_POLYPHONY = 64;

/**
 * Concert Grand Piano Web Audio Synthesizer.
 *
 * Acoustic modeling highlights:
 * - Register-tailored PeriodicWave harmonic banks (5 zones across A0..C8)
 * - Unison multi-string subtle detuning for authentic acoustic warmth & shimmer
 * - Stretched-partial upper harmonic layer with faster decay (real string physics)
 * - Pitch-tracked wooden hammer-felt attack transient
 * - Velocity-sensitive dynamic lowpass filter envelope
 * - Dual-slope prompt/aftersound string decay + smooth anti-click damper release
 * - Pianist-perspective stereo soundstage panning (bass left -> treble right)
 * - Spruce soundboard EQ + True-Stereo Concert Hall Convolution Reverb + Mastering Limiter
 */
export class ConcertPianoEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private soundboardInput: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private hammerNoiseBuffer: AudioBuffer | null = null;
  private registerWaves: PeriodicWave[] = [];
  private overtoneWaves: PeriodicWave[] = [];
  private readonly irCache = new Map<string, AudioBuffer>();
  private readonly activeVoices: ActiveVoice[] = [];

  private volume = 0.85;
  private reverbPreset: ReverbPreset = 'hall';
  private reverbWet = 0.34;

  public get audioContext(): AudioContext | null {
    return this.ctx;
  }

  public get currentTime(): number {
    return this.ctx ? this.ctx.currentTime : performance.now() / 1000;
  }

  public async ensureReady(): Promise<AudioContext> {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
      this.setupGraph(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    return this.ctx;
  }

  private setupGraph(ctx: AudioContext): void {
    // Voice summing bus -> Soundboard resonant EQ -> Dry + Reverb -> Compressor -> Master
    this.soundboardInput = ctx.createGain();
    this.soundboardInput.gain.value = 0.88;

    const lowWarmth = ctx.createBiquadFilter();
    lowWarmth.type = 'lowshelf';
    lowWarmth.frequency.value = 175;
    lowWarmth.gain.value = 2.6;

    const bodyResonance = ctx.createBiquadFilter();
    bodyResonance.type = 'peaking';
    bodyResonance.frequency.value = 340;
    bodyResonance.Q.value = 1.1;
    bodyResonance.gain.value = 1.8;

    const midDeHarsh = ctx.createBiquadFilter();
    midDeHarsh.type = 'peaking';
    midDeHarsh.frequency.value = 1420;
    midDeHarsh.Q.value = 1.4;
    midDeHarsh.gain.value = -2.2;

    const airPresence = ctx.createBiquadFilter();
    airPresence.type = 'peaking';
    airPresence.frequency.value = 3400;
    airPresence.Q.value = 0.85;
    airPresence.gain.value = 1.4;

    const highSmooth = ctx.createBiquadFilter();
    highSmooth.type = 'lowpass';
    highSmooth.frequency.value = 11500;
    highSmooth.Q.value = 0.5;

    this.soundboardInput
      .connect(lowWarmth)
      .connect(bodyResonance)
      .connect(midDeHarsh)
      .connect(airPresence)
      .connect(highSmooth);

    this.dryGain = ctx.createGain();
    this.wetGain = ctx.createGain();
    this.convolver = ctx.createConvolver();

    const reverbPreFilter = ctx.createBiquadFilter();
    reverbPreFilter.type = 'lowpass';
    reverbPreFilter.frequency.value = 6800;

    highSmooth.connect(this.dryGain);
    highSmooth.connect(reverbPreFilter);
    reverbPreFilter.connect(this.convolver);
    this.convolver.connect(this.wetGain);

    // Mastering bus compressor prevents clipping during thick fortissimo pedaled chords
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.knee.value = 14;
    compressor.ratio.value = 3.2;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.16;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.volume;

    this.dryGain.connect(compressor);
    this.wetGain.connect(compressor);
    compressor.connect(this.masterGain);
    this.masterGain.connect(ctx.destination);

    this.buildPeriodicWaves(ctx);
    this.buildHammerNoiseBuffer(ctx);
    this.applyReverbPreset(this.reverbPreset, this.reverbWet);
  }

  private buildPeriodicWaves(ctx: AudioContext): void {
    // 5 register-specific warm acoustic piano harmonic profiles (fundamental + body harmonics)
    const profiles: number[][] = [
      // 0: Sub-bass (A0..F2) — rich harmonic spine, softer fundamental like real bass strings
      [0, 0.58, 0.95, 0.78, 0.62, 0.44, 0.34, 0.22, 0.16, 0.12, 0.08, 0.05, 0.03],
      // 1: Bass (F#2..E3) — warm cello-like body
      [0, 0.85, 0.76, 0.48, 0.34, 0.22, 0.14, 0.09, 0.055, 0.035, 0.02],
      // 2: Mid (F3..B4) — singing Steinway core
      [0, 1.0, 0.56, 0.30, 0.17, 0.10, 0.055, 0.032, 0.018],
      // 3: Upper Mid (C5..B5) — crystalline bell clarity
      [0, 1.0, 0.42, 0.19, 0.09, 0.045, 0.02],
      // 4: Treble (C6..C8) — pure singing high strings
      [0, 1.0, 0.28, 0.11, 0.04],
    ];

    const overtoneProfiles: number[][] = [
      [0, 0.0, 0.55, 0.72, 0.52, 0.38, 0.26, 0.18, 0.12],
      [0, 0.0, 0.62, 0.50, 0.32, 0.20, 0.12, 0.07],
      [0, 0.0, 0.70, 0.44, 0.24, 0.13, 0.06],
      [0, 0.0, 0.72, 0.34, 0.14, 0.05],
      [0, 0.0, 0.68, 0.22, 0.07],
    ];

    this.registerWaves = profiles.map((amps) => {
      const real = new Float32Array(amps.length);
      const imag = new Float32Array(amps.length);
      for (let i = 1; i < amps.length; i++) {
        imag[i] = amps[i];
      }
      return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
    });

    this.overtoneWaves = overtoneProfiles.map((amps) => {
      const real = new Float32Array(amps.length);
      const imag = new Float32Array(amps.length);
      for (let i = 1; i < amps.length; i++) {
        imag[i] = amps[i];
      }
      return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
    });
  }

  private buildHammerNoiseBuffer(ctx: AudioContext): void {
    const length = Math.floor(ctx.sampleRate * 0.06);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Warm pink-ish shaped hammer felt impulse
    let prev = 0;
    for (let i = 0; i < length; i++) {
      const env = Math.exp(-i / (ctx.sampleRate * 0.009));
      const white = Math.random() * 2 - 1;
      prev = prev * 0.55 + white * 0.45;
      data[i] = prev * env;
    }
    this.hammerNoiseBuffer = buf;
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
  }

  public applyReverbPreset(preset: ReverbPreset, wet: number): void {
    this.reverbPreset = preset;
    this.reverbWet = Math.max(0, Math.min(1, wet));
    if (!this.ctx || !this.dryGain || !this.wetGain || !this.convolver) return;

    const now = this.ctx.currentTime;
    if (preset === 'dry' || this.reverbWet <= 0.005) {
      this.dryGain.gain.setTargetAtTime(1.0, now, 0.03);
      this.wetGain.gain.setTargetAtTime(0.0, now, 0.03);
      return;
    }

    let ir = this.irCache.get(preset);
    if (!ir) {
      ir = createAcousticImpulseResponse(this.ctx, preset);
      this.irCache.set(preset, ir);
    }
    if (this.convolver.buffer !== ir) {
      this.convolver.buffer = ir;
    }
    // Equal-power-ish dry/wet blend so hall sounds rich without burying direct clarity
    const dryLevel = 1 - this.reverbWet * 0.25;
    const wetLevel = this.reverbWet * 1.15;
    this.dryGain.gain.setTargetAtTime(dryLevel, now, 0.04);
    this.wetGain.gain.setTargetAtTime(wetLevel, now, 0.04);
  }

  private getRegisterIndex(midi: number): number {
    if (midi <= 41) return 0; // A0..F2
    if (midi <= 52) return 1; // F#2..E3
    if (midi <= 71) return 2; // F3..B4
    if (midi <= 83) return 3; // C5..B5
    return 4;                 // C6..C8
  }

  /**
   * Triggers a single expressive concert grand piano note with authored velocity & duration.
   */
  public playNote(params: PlayNoteParams): void {
    if (!this.ctx || !this.soundboardInput) {
      void this.ensureReady().then(() => this.playNote(params));
      return;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const startTime = now + Math.max(0, params.delaySec ?? 0);
    const midi = Math.max(21, Math.min(108, Math.round(params.midi)));
    const vel = Math.max(0.06, Math.min(1, params.velocity));
    const art = params.articulation ?? 'normal';

    // Prune completed voices & gently damp excessive same-pitch overlap (keeps 1 warm tail!)
    this.pruneVoices(now);
    const samePitchVoices = this.activeVoices.filter(
      (v) => v.midi === midi && v.startedAt < startTime - 0.012,
    );
    if (samePitchVoices.length >= 1) {
      // Smooth 58ms crossfade keeps lyrical repeated melodies connected while keeping fast runs clean
      const dampFade = params.pedaled ? 0.09 : 0.058;
      for (let i = 0; i < samePitchVoices.length; i++) {
        samePitchVoices[i].stopAt(startTime, dampFade);
      }
    }
    while (this.activeVoices.length >= MAX_POLYPHONY) {
      const oldest = this.activeVoices.shift();
      oldest?.stopAt(now, 0.045);
    }

    // Subtle Railsback stretched tuning: bass slightly flat (-3c), extreme treble slightly bright (+6c)
    const railsbackCents = ((midi - 60) / 48) ** 3 * 7;
    const freq = midiToFrequency(midi) * Math.pow(2, railsbackCents / 1200);
    const regIdx = this.getRegisterIndex(midi);

    // Pitch-dependent natural string decay time (long bass resonance, sparkling high treble)
    const normalizedPitch = (midi - 21) / 87; // 0 (A0) .. 1 (C8)
    const naturalDecaySec = 7.6 * Math.pow(0.145, normalizedPitch);
    const minHold = art === 'staccato' ? 0.135 : art === 'legato' ? 0.18 : 0.145;
    const holdDuration = Math.max(minHold, Math.min(params.durationSec, naturalDecaySec + 1.6));

    // Smooth Steinway felt damper release:
    // - staccato: crisp yet resonant (145ms treble -> 205ms bass, never a dry click!)
    // - legato / tenuto: lush silky overlap release (270ms -> 380ms) so melodies truly sing!
    const baseRelease =
      art === 'staccato'
        ? 0.145 + (1 - normalizedPitch) * 0.065
        : art === 'legato' || art === 'tenuto'
          ? 0.27 + (1 - normalizedPitch) * 0.12
          : 0.20 + (1 - normalizedPitch) * 0.11;
    const releaseSec = baseRelease + (params.pedaled ? 0.095 : 0);
    const releaseStart = startTime + holdDuration;
    const voiceEndTime = releaseStart + releaseSec + 0.05;

    // Velocity curve (perceptually smooth concert dynamic range)
    const amp = Math.pow(vel, 1.4) * (0.28 + (1 - normalizedPitch) * 0.07);
    const accentBoost = art === 'accent' ? 1.12 : 1.0;
    const peakGain = amp * accentBoost;

    // Voice output panner (pianist's perspective: low left -0.36, high right +0.36)
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-0.4, Math.min(0.4, (normalizedPitch - 0.5) * 0.76));
    panner.connect(this.soundboardInput);

    // Velocity-sensitive dynamic lowpass filter (bright hammer impact -> singing wood sustain)
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.7;
    const pedalBloom = params.pedaled ? 1.16 : 1.0;
    const maxCutoff = Math.min(14500, (freq * (2.7 + Math.pow(vel, 1.3) * 11.5) + 560) * pedalBloom);
    const sustainCutoff = Math.min(6800, (freq * (1.7 + vel * 2.55) + 290) * pedalBloom);
    filter.frequency.setValueAtTime(maxCutoff, startTime);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(130, sustainCutoff),
      startTime + (art === 'legato' ? 0.36 : 0.26) + (1 - normalizedPitch) * 0.58,
    );
    filter.connect(panner);

    // Main dual-slope string envelope (cantabile fuller plateau for legato/tenuto!)
    const mainEnv = ctx.createGain();
    const attackSec =
      art === 'legato'
        ? 0.0045 + (1 - vel) * 0.0055
        : 0.0025 + (1 - vel) * 0.004;
    const stage1Span = (art === 'legato' || art === 'tenuto' ? 0.24 : 0.17) + (1 - normalizedPitch) * 0.24;
    const stage1Time = startTime + Math.min(holdDuration * 0.85, stage1Span);
    const stage1Ratio =
      art === 'legato' || art === 'tenuto'
        ? 0.58 + (1 - normalizedPitch) * 0.12
        : 0.48 + (1 - normalizedPitch) * 0.14;
    const stage1Level = Math.max(0.0002, peakGain * stage1Ratio);
    const tailEndLevel = Math.max(
      0.00015,
      stage1Level * Math.exp(-Math.max(0, holdDuration - stage1Span) / Math.max(0.55, naturalDecaySec)),
    );

    mainEnv.gain.setValueAtTime(0.0001, startTime);
    mainEnv.gain.linearRampToValueAtTime(peakGain, startTime + attackSec);
    mainEnv.gain.exponentialRampToValueAtTime(stage1Level, stage1Time);
    if (releaseStart > stage1Time + 0.02) {
      mainEnv.gain.exponentialRampToValueAtTime(tailEndLevel, releaseStart);
    }
    mainEnv.gain.exponentialRampToValueAtTime(0.0001, releaseStart + releaseSec);
    mainEnv.gain.linearRampToValueAtTime(0, voiceEndTime);
    mainEnv.connect(filter);

    // Unison String Oscillators (2 detuned strings -> lush organic acoustic beat)
    const oscA = ctx.createOscillator();
    oscA.setPeriodicWave(this.registerWaves[regIdx]);
    oscA.frequency.setValueAtTime(freq, startTime);

    const oscB = ctx.createOscillator();
    oscB.setPeriodicWave(this.registerWaves[regIdx]);
    const unisonCents = midi < 40 ? 0.55 : midi < 76 ? 1.15 : 1.55;
    oscB.frequency.setValueAtTime(freq * Math.pow(2, unisonCents / 1200), startTime);

    const mixA = ctx.createGain();
    mixA.gain.value = 0.56;
    const mixB = ctx.createGain();
    mixB.gain.value = 0.44;
    oscA.connect(mixA).connect(mainEnv);
    oscB.connect(mixB).connect(mainEnv);

    // Stretched Upper-Partial Layer (models steel wire inharmonicity & faster high-harmonic decay!)
    const oscOver = ctx.createOscillator();
    oscOver.setPeriodicWave(this.overtoneWaves[regIdx]);
    // Slight positive inharmonicity stretch (~+2..+5 cents) on upper partials
    const stretchCents = 1.8 + normalizedPitch * 3.2;
    oscOver.frequency.setValueAtTime(freq * Math.pow(2, stretchCents / 1200), startTime);

    const overEnv = ctx.createGain();
    const overPeak = peakGain * (0.14 + Math.pow(vel, 1.6) * 0.36);
    const overDecay = Math.min(holdDuration, 0.22 + (1 - normalizedPitch) * 0.72);
    overEnv.gain.setValueAtTime(0.0001, startTime);
    overEnv.gain.linearRampToValueAtTime(overPeak, startTime + 0.002);
    overEnv.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.max(0.06, overDecay));
    oscOver.connect(overEnv).connect(filter);

    // Hammer Felt Strike Transient (pitch-tracked woody thump + soft felt click)
    let noiseSrc: AudioBufferSourceNode | null = null;
    if (this.hammerNoiseBuffer) {
      noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = this.hammerNoiseBuffer;

      const hammerFilter = ctx.createBiquadFilter();
      hammerFilter.type = 'bandpass';
      hammerFilter.frequency.value = Math.min(4800, Math.max(240, freq * 2.1 + 320));
      hammerFilter.Q.value = 1.3;

      const hammerGain = ctx.createGain();
      hammerGain.gain.value = Math.pow(vel, 1.35) * (0.11 + (art === 'accent' ? 0.05 : 0));

      noiseSrc.connect(hammerFilter).connect(hammerGain).connect(panner);
      noiseSrc.start(startTime);
    }

    oscA.start(startTime);
    oscB.start(startTime);
    oscOver.start(startTime);

    oscA.stop(voiceEndTime);
    oscB.stop(voiceEndTime);
    oscOver.stop(Math.min(voiceEndTime, startTime + overDecay + 0.05));

    let stopped = false;
    const stopAt = (when: number, fadeSec = 0.06) => {
      if (stopped) return;
      stopped = true;
      const t = Math.max(ctx.currentTime, when);
      try {
        mainEnv.gain.cancelScheduledValues(t);
        mainEnv.gain.setTargetAtTime(0.0001, t, fadeSec / 3);
        const finalT = t + fadeSec + 0.02;
        oscA.stop(finalT);
        oscB.stop(finalT);
        oscOver.stop(finalT);
      } catch {
        // already stopped
      }
    };

    const voice: ActiveVoice = {
      stopAt,
      startedAt: startTime,
      expectedEndAt: voiceEndTime,
      midi,
    };
    this.activeVoices.push(voice);

    oscA.onended = () => {
      stopped = true;
      const idx = this.activeVoices.indexOf(voice);
      if (idx >= 0) this.activeVoices.splice(idx, 1);
      try {
        panner.disconnect();
      } catch {
        // ignore
      }
    };
  }

  /**
   * Plays a subtle muted wooden key-tap feedback when player taps outside any note window (optional ultra-soft tactile feel).
   */
  public playSoftKeyTap(): void {
    if (!this.ctx || !this.soundboardInput || !this.hammerNoiseBuffer) return;
    if (this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.hammerNoiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;

    const gain = ctx.createGain();
    gain.gain.value = 0.032;

    src.connect(filter).connect(gain).connect(this.soundboardInput);
    src.start(now);
  }

  public releaseAll(fadeSec = 0.09): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    while (this.activeVoices.length > 0) {
      const v = this.activeVoices.pop();
      v?.stopAt(now, fadeSec);
    }
  }

  private pruneVoices(now: number): void {
    for (let i = this.activeVoices.length - 1; i >= 0; i--) {
      if (this.activeVoices[i].expectedEndAt < now) {
        this.activeVoices.splice(i, 1);
      }
    }
  }
}
