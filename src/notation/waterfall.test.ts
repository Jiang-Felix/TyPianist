import { describe, expect, it } from 'vitest';
import { compileChart } from '../core/chart/compiler';
import { MAX_PIANO_MIDI, MIN_PIANO_MIDI } from '../core/chart/pitch';
import { HUNGARIAN_RHAPSODY_2_CHART } from '../library/songs/hungarianRhapsody2';
import { MOONLIGHT_SONATA_3_CHART } from '../library/songs/moonlightSonata3';
import {
  BLACK_KEY_WIDTH_RATIO,
  computePianoGeometry,
  PIANO_WHITE_KEY_COUNT,
} from './pianoGeometry';
import {
  computeFreeLookaheadBeats,
  computeWaterfallLookaheadMs,
  findVisibleTimeWindow,
  stepCriticallyDampedSpring,
  type IndexedWaterfallNote,
} from './waterfallRenderer';

describe('Shared 88-Key Piano Geometry', () => {
  it('computes exact subpixel-aligned 88 keys spanning [0, width] across viewport widths', () => {
    for (const width of [640, 1280, 1440, 1920, 2560]) {
      const layout = computePianoGeometry(width);
      expect(layout.keys.length).toBe(88);
      expect(layout.byMidi.size).toBe(88);

      const whites = layout.keys.filter((k) => !k.isBlack);
      const blacks = layout.keys.filter((k) => k.isBlack);
      expect(whites.length).toBe(PIANO_WHITE_KEY_COUNT);
      expect(blacks.length).toBe(36);

      // White keys partition [0, width] continuously with zero gaps or drift
      expect(whites[0].midi).toBe(MIN_PIANO_MIDI);
      expect(whites[whites.length - 1].midi).toBe(MAX_PIANO_MIDI);
      expect(whites[0].x).toBeCloseTo(0, 6);
      expect(whites[whites.length - 1].x + whites[whites.length - 1].w).toBeCloseTo(width, 6);

      for (let i = 1; i < whites.length; i++) {
        expect(whites[i].x).toBeCloseTo(whites[i - 1].x + whites[i - 1].w, 6);
      }

      // Every black key stays inside [0, width] and matches exact width ratio
      for (const b of blacks) {
        expect(b.w).toBeCloseTo(layout.whiteWidth * BLACK_KEY_WIDTH_RATIO, 6);
        expect(b.x).toBeGreaterThan(0);
        expect(b.x + b.w).toBeLessThan(width);
      }

      // Every waterfall lane sits cleanly inside its key bounds with positive width
      for (const k of layout.keys) {
        expect(k.laneW).toBeGreaterThan(0);
        expect(k.laneX).toBeGreaterThanOrEqual(k.x);
        expect(k.laneX + k.laneW).toBeLessThanOrEqual(k.x + k.w + 1e-6);
        expect(k.centerX).toBeCloseTo(k.x + k.w * 0.5, 6);
      }

      // Middle C (MIDI 60) octave seam is present
      expect(layout.octaveSeamXs.some((s) => s.midi === 60 && s.octave === 4)).toBe(true);
    }
  });
});

describe('Waterfall Renderer Algorithms (Culling, Speed Scaling, Spring Physics)', () => {
  it('culls 6,700+ Liszt notes in O(log N) without ever missing an active sustained tail', () => {
    const compiled = compileChart(HUNGARIAN_RHAPSODY_2_CHART);
    const notes: IndexedWaterfallNote[] = compiled.allNotes
      .filter((cn) => !cn.note.grace)
      .map((cn) => ({
        cn,
        midi: cn.note.midi,
        hand: cn.note.hand,
        startMs: cn.startMs + (cn.note.rollOffsetMs ?? 0),
        endMs: Math.max(cn.startMs + 45, cn.notatedEndMs) + (cn.note.rollOffsetMs ?? 0),
        startTick: cn.note.tick,
        endTick: cn.note.tick + Math.max(30, cn.note.durationTicks),
        velocity: cn.note.velocity,
        isStaccato: cn.note.articulation === 'staccato',
        isLegato: cn.note.articulation === 'legato',
        isAccent: cn.note.articulation === 'accent',
        isTenuto: cn.note.articulation === 'tenuto',
        isPedaled: cn.isPedaled,
        rollOffsetMs: cn.note.rollOffsetMs ?? 0,
        hitEventId: cn.hitEventId,
      }))
      .sort((a, b) => a.startMs - b.startMs || a.midi - b.midi);

    const prefixMax = new Array<number>(notes.length);
    let maxEnd = -Infinity;
    for (let i = 0; i < notes.length; i++) {
      if (notes[i].endMs > maxEnd) maxEnd = notes[i].endMs;
      prefixMax[i] = maxEnd;
    }

    const totalMs = compiled.totalDurationMs;
    for (let step = 0; step <= 20; step++) {
      const t = (totalMs * step) / 20;
      const wStart = t - 140;
      const wEnd = t + 1950;
      const { startIdx, endIdx } = findVisibleTimeWindow(notes, prefixMax, wStart, wEnd);

      // Verify zero false negatives vs brute-force scan across all 6,600+ notes
      for (let i = 0; i < notes.length; i++) {
        const intersects = notes[i].endMs >= wStart && notes[i].startMs <= wEnd;
        if (intersects) {
          expect(i).toBeGreaterThanOrEqual(startIdx);
          expect(i).toBeLessThan(endIdx);
        }
      }

      // Culled window stays compact (< 8% of total score) for smooth 120fps rendering
      expect(endIdx - startIdx).toBeLessThan(500);
    }
  });

  it('integrates critically damped Free-Mode spring physics monotonically with zero overshoot across 25/60/120Hz', () => {
    for (const fps of [25, 60, 120]) {
      const dt = 1 / fps;
      let val = 0;
      let vel = 0;
      const target = 480;
      let prev = -1;

      const steps = Math.ceil(fps * 0.65);
      for (let i = 0; i < steps; i++) {
        const res = stepCriticallyDampedSpring(val, vel, target, dt, 19.5);
        val = res.value;
        vel = res.velocity;
        // Strictly monotonic non-decreasing and zero overshoot past target
        expect(val).toBeGreaterThanOrEqual(prev - 1e-6);
        expect(val).toBeLessThanOrEqual(target + 1e-6);
        prev = val;
      }

      expect(val).toBeCloseTo(target, 1);
      expect(Math.abs(vel)).toBeLessThan(1);
    }
  });

  it('scales lookahead duration & Free-Mode beats cleanly with waterfallSpeed clamping', () => {
    expect(computeWaterfallLookaheadMs(1.0)).toBeCloseTo(1950, 3);
    expect(computeWaterfallLookaheadMs(2.0)).toBeCloseTo(975, 3);
    expect(computeWaterfallLookaheadMs(0.1)).toBeCloseTo(computeWaterfallLookaheadMs(0.5), 3);
    expect(computeWaterfallLookaheadMs(9.0)).toBeCloseTo(computeWaterfallLookaheadMs(2.5), 3);
    expect(computeWaterfallLookaheadMs(Number.NaN)).toBeCloseTo(1950, 3);

    expect(computeFreeLookaheadBeats(1.0)).toBeCloseTo(4.4, 3);
    expect(computeFreeLookaheadBeats(2.0)).toBeCloseTo(2.2, 3);

    // Quick sanity check on Moonlight 3rd compiled event structure
    const moonlight = compileChart(MOONLIGHT_SONATA_3_CHART);
    expect(moonlight.leftHitEvents.length).toBeGreaterThan(500);
    expect(moonlight.rightHitEvents.length).toBeGreaterThan(1800);
  });
});
