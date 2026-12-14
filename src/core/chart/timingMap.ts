import type { TempoEvent } from './types';

interface TempoSegment {
  startTick: number;
  endTick: number; // Infinity for last segment
  startMs: number;
  endMs: number; // Infinity for last segment
  startBpm: number;
  endBpm: number;
  isLinear: boolean;
}

/**
 * Bidirectional Tick <-> Milliseconds timing engine supporting step and linear tempo ramps
 * (e.g. ritardando / accelerando) with exact integration and O(log N) binary lookup.
 */
export class TimingMap {
  public readonly ppq: number;
  private readonly segments: TempoSegment[] = [];

  constructor(ppq: number, rawTempoMap: TempoEvent[]) {
    this.ppq = Math.max(1, ppq);
    const sorted = [...rawTempoMap]
      .filter((t) => Number.isFinite(t.tick) && Number.isFinite(t.bpm) && t.bpm > 0)
      .sort((a, b) => a.tick - b.tick);

    // Deduplicate same-tick entries (keep last)
    const deduped: TempoEvent[] = [];
    for (const ev of sorted) {
      if (deduped.length > 0 && deduped[deduped.length - 1].tick === ev.tick) {
        deduped[deduped.length - 1] = ev;
      } else {
        deduped.push(ev);
      }
    }

    if (deduped.length === 0 || deduped[0].tick > 0) {
      deduped.unshift({ tick: 0, bpm: deduped[0]?.bpm ?? 100, curve: 'step' });
    }

    let currentMs = 0;
    for (let i = 0; i < deduped.length; i++) {
      const cur = deduped[i];
      const next = deduped[i + 1];

      if (!next) {
        this.segments.push({
          startTick: cur.tick,
          endTick: Infinity,
          startMs: currentMs,
          endMs: Infinity,
          startBpm: cur.bpm,
          endBpm: cur.bpm,
          isLinear: false,
        });
      } else {
        const deltaTicks = next.tick - cur.tick;
        const isLinear = next.curve === 'linear' && Math.abs(next.bpm - cur.bpm) > 0.001;
        const durationMs = this.integrateDurationMs(deltaTicks, cur.bpm, isLinear ? next.bpm : cur.bpm, isLinear);
        this.segments.push({
          startTick: cur.tick,
          endTick: next.tick,
          startMs: currentMs,
          endMs: currentMs + durationMs,
          startBpm: cur.bpm,
          endBpm: isLinear ? next.bpm : cur.bpm,
          isLinear,
        });
        currentMs += durationMs;
      }
    }
  }

  private integrateDurationMs(
    deltaTicks: number,
    bpm0: number,
    bpm1: number,
    isLinear: boolean,
  ): number {
    if (deltaTicks <= 0) return 0;
    const deltaBeats = deltaTicks / this.ppq;
    if (!isLinear || Math.abs(bpm1 - bpm0) < 1e-6) {
      return (deltaBeats * 60_000) / bpm0;
    }
    // Linear BPM ramp over beat interval: B(u) = bpm0 + (bpm1 - bpm0) * (u / deltaBeats)
    // Integral of 60000 / B(u) du from 0 to deltaBeats = 60000 * deltaBeats * ln(bpm1/bpm0) / (bpm1 - bpm0)
    return (60_000 * deltaBeats * Math.log(bpm1 / bpm0)) / (bpm1 - bpm0);
  }

  public tickToMs(tick: number): number {
    if (tick < 0) {
      const seg = this.segments[0];
      return (tick / this.ppq) * (60_000 / seg.startBpm);
    }

    // Binary search segment containing tick
    let lo = 0;
    let hi = this.segments.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >>> 1;
      if (this.segments[mid].startTick <= tick) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }
    const seg = this.segments[lo];
    const dt = tick - seg.startTick;
    if (!seg.isLinear || !Number.isFinite(seg.endTick)) {
      return seg.startMs + ((dt / this.ppq) * 60_000) / seg.startBpm;
    }
    const totalSegTicks = seg.endTick - seg.startTick;
    const frac = dt / totalSegTicks;
    const bpmAtTick = seg.startBpm + (seg.endBpm - seg.startBpm) * frac;
    return seg.startMs + this.integrateDurationMs(dt, seg.startBpm, bpmAtTick, true);
  }

  public msToTick(ms: number): number {
    if (ms < 0) {
      const seg = this.segments[0];
      return (ms * seg.startBpm * this.ppq) / 60_000;
    }

    let lo = 0;
    let hi = this.segments.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >>> 1;
      if (this.segments[mid].startMs <= ms) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }
    const seg = this.segments[lo];
    const dMs = ms - seg.startMs;
    if (!seg.isLinear || !Number.isFinite(seg.endTick)) {
      return seg.startTick + (dMs * seg.startBpm * this.ppq) / 60_000;
    }
    // Inverse of t(x) = 60000 * (L/ppq) / (b1 - b0) * ln((b0 + (b1-b0)*x/L) / b0)
    const L = seg.endTick - seg.startTick;
    const deltaBpm = seg.endBpm - seg.startBpm;
    const exponent = (dMs * deltaBpm * this.ppq) / (60_000 * L);
    const bpmAtMs = seg.startBpm * Math.exp(exponent);
    const frac = (bpmAtMs - seg.startBpm) / deltaBpm;
    return seg.startTick + frac * L;
  }

  public getBpmAtTick(tick: number): number {
    if (tick <= 0) return this.segments[0].startBpm;
    let lo = 0;
    let hi = this.segments.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >>> 1;
      if (this.segments[mid].startTick <= tick) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }
    const seg = this.segments[lo];
    if (!seg.isLinear || !Number.isFinite(seg.endTick)) {
      return seg.startBpm;
    }
    const frac = (tick - seg.startTick) / (seg.endTick - seg.startTick);
    return seg.startBpm + (seg.endBpm - seg.startBpm) * frac;
  }
}
