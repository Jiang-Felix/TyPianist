import type { ReverbPreset } from '../core/game/types';

interface IrProfile {
  durationSec: number;
  decayRate: number;
  preDelaySec: number;
  hfDamping: number; // 0..1 one-pole lowpass smoothing factor for natural air absorption
  earlyReflections: Array<{ timeSec: number; gainL: number; gainR: number }>;
}

const PROFILES: Record<Exclude<ReverbPreset, 'dry'>, IrProfile> = {
  hall: {
    durationSec: 2.85,
    decayRate: 3.1,
    preDelaySec: 0.024,
    hfDamping: 0.62,
    earlyReflections: [
      { timeSec: 0.014, gainL: 0.34, gainR: 0.22 },
      { timeSec: 0.021, gainL: 0.20, gainR: 0.32 },
      { timeSec: 0.032, gainL: 0.26, gainR: 0.19 },
      { timeSec: 0.043, gainL: 0.16, gainR: 0.25 },
      { timeSec: 0.058, gainL: 0.21, gainR: 0.17 },
      { timeSec: 0.074, gainL: 0.14, gainR: 0.19 },
    ],
  },
  salon: {
    durationSec: 1.75,
    decayRate: 4.2,
    preDelaySec: 0.015,
    hfDamping: 0.54,
    earlyReflections: [
      { timeSec: 0.010, gainL: 0.36, gainR: 0.28 },
      { timeSec: 0.017, gainL: 0.24, gainR: 0.35 },
      { timeSec: 0.027, gainL: 0.22, gainR: 0.20 },
      { timeSec: 0.039, gainL: 0.15, gainR: 0.19 },
    ],
  },
  studio: {
    durationSec: 0.95,
    decayRate: 5.8,
    preDelaySec: 0.008,
    hfDamping: 0.45,
    earlyReflections: [
      { timeSec: 0.007, gainL: 0.32, gainR: 0.26 },
      { timeSec: 0.013, gainL: 0.22, gainR: 0.28 },
      { timeSec: 0.021, gainL: 0.16, gainR: 0.15 },
    ],
  },
};

/** Deterministic xorshift PRNG so reverb tone is smooth and repeatable across sessions. */
function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0xffffffff;
  };
}

/**
 * Generates a realistic true-stereo concert acoustic impulse response buffer
 * featuring wooden early reflections and frequency-damped diffuse reverberation tail.
 */
export function createAcousticImpulseResponse(
  ctx: BaseAudioContext,
  preset: Exclude<ReverbPreset, 'dry'>,
): AudioBuffer {
  const profile = PROFILES[preset];
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * profile.durationSec);
  const buffer = ctx.createBuffer(2, length, sampleRate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  const rngL = makeRng(preset === 'hall' ? 0x1a2b3c4d : preset === 'salon' ? 0x55aa3311 : 0x99887766);
  const rngR = makeRng(preset === 'hall' ? 0x7f6e5d4c : preset === 'salon' ? 0x331155aa : 0x66778899);

  // Inject crisp wooden early reflections
  for (const er of profile.earlyReflections) {
    const idx = Math.floor(er.timeSec * sampleRate);
    if (idx >= 0 && idx < length - 8) {
      // Soft 4-sample raised bell pulse avoids metallic ringing
      for (let k = 0; k < 4; k++) {
        const w = Math.sin(((k + 1) / 5) * Math.PI) * 0.55;
        left[idx + k] += er.gainL * w;
        right[idx + k] += er.gainR * w;
      }
    }
  }

  // Diffuse stereo late tail with time-progressive high-frequency air damping
  const preDelaySamples = Math.floor(profile.preDelaySec * sampleRate);
  let lpL = 0;
  let lpR = 0;
  let hpPrevL = 0;
  let hpOutL = 0;
  let hpPrevR = 0;
  let hpOutR = 0;

  for (let i = preDelaySamples; i < length; i++) {
    const t = (i - preDelaySamples) / (length - preDelaySamples);
    // Smooth onset envelope into diffuse tail (avoids sudden bump at preDelay)
    const fadeIn = Math.min(1, (i - preDelaySamples) / (sampleRate * 0.035));
    // Dual-slope natural hall decay
    const env =
      fadeIn *
      (0.72 * Math.exp(-profile.decayRate * t) + 0.28 * Math.exp(-profile.decayRate * 0.55 * t));

    const whiteL = rngL() * 2 - 1;
    const whiteR = rngR() * 2 - 1;

    // Progressive air absorption: damping strengthens gradually over tail time
    const alpha = Math.min(0.92, profile.hfDamping + t * 0.28);
    lpL = lpL * alpha + whiteL * (1 - alpha);
    lpR = lpR * alpha + whiteR * (1 - alpha);

    // Subtle stereo cross-diffusion for lush envelopment
    const crossL = lpL * 0.86 + lpR * 0.14;
    const crossR = lpR * 0.86 + lpL * 0.14;

    // Gentle high-pass (~90Hz) to keep bass reverb crystalline and mud-free
    hpOutL = 0.985 * (hpOutL + crossL - hpPrevL);
    hpPrevL = crossL;
    hpOutR = 0.985 * (hpOutR + crossR - hpPrevR);
    hpPrevR = crossR;

    left[i] += hpOutL * env * 0.42;
    right[i] += hpOutR * env * 0.42;
  }

  // Normalize RMS energy cleanly so switching presets keeps consistent perceived loudness
  let peak = 0;
  for (let i = 0; i < length; i++) {
    const a = Math.abs(left[i]);
    const b = Math.abs(right[i]);
    if (a > peak) peak = a;
    if (b > peak) peak = b;
  }
  if (peak > 0.001) {
    const norm = 0.72 / peak;
    for (let i = 0; i < length; i++) {
      left[i] *= norm;
      right[i] *= norm;
    }
  }

  return buffer;
}
