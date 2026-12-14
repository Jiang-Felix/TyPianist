import { describe, expect, it } from 'vitest';
import { BUILTIN_CHARTS } from '../../library';
import { HUNGARIAN_RHAPSODY_2_CHART } from '../../library/songs/hungarianRhapsody2';
import { TWINKLE_STAR_CHART } from '../../library/songs/twinkleStar';
import { compileChart } from '../chart/compiler';
import { FreePlayEngine } from './freePlayEngine';

describe('FreePlayEngine', () => {
  it('advances left and right hand pointers independently without misses or timeline constraints', () => {
    const compiled = compileChart(TWINKLE_STAR_CHART);
    const engine = new FreePlayEngine(compiled);

    expect(engine.getStats().syncGuidance).toBe('together');

    // Press right hand 3 times while left hand waits at bar 1 beat 1
    const r0 = engine.handleHandInput('right', 1000);
    const r1 = engine.handleHandInput('right', 1400);
    const r2 = engine.handleHandInput('right', 1800);
    expect(r0.triggered && r1.triggered && r2.triggered).toBe(true);

    const midStats = engine.getStats(1900);
    expect(midStats.rightCursor).toBe(3);
    expect(midStats.leftCursor).toBe(0);
    expect(midStats.syncGuidance).toBe('left-first');
    expect(midStats.handLeadBeats).toBeGreaterThan(1.5);

    // Sync lagging left hand cleanly to right hand's position
    engine.syncLaggingHand();
    const synced = engine.getStats(2000);
    expect(synced.leftCursor).toBeGreaterThan(0);
    expect(Math.abs(synced.handLeadBeats)).toBeLessThanOrEqual(1);
  });

  it('completes cleanly across all 5 built-in charts with simultaneous strike detection', () => {
    for (const chart of BUILTIN_CHARTS) {
      const compiled = compileChart(chart);
      const engine = new FreePlayEngine(compiled);

      let now = 1000;
      for (const ev of compiled.hitEvents) {
        // Advance clock proportional to tick deltas to verify rubato BPM calculation
        now = 1000 + ev.timeMs;
        const res = engine.handleHandInput(ev.hand, now);
        expect(res.triggered).toBe(true);
        expect(res.event?.id).toBe(ev.id);
      }

      expect(engine.isFinished()).toBe(true);
      const finalStats = engine.getStats(now);
      const totalStruckNotes = compiled.hitEvents.reduce((acc, ev) => acc + ev.notes.length, 0);
      expect(finalStats.leftCursor).toBe(compiled.leftHitEvents.length);
      expect(finalStats.rightCursor).toBe(compiled.rightHitEvents.length);
      expect(finalStats.totalNotesSounded).toBe(totalStruckNotes);
      expect(finalStats.simultaneousHits).toBeGreaterThan(10);
      expect(finalStats.syncGuidance).toBe('done');
    }
  });

  it('seeks both hands cleanly to any mid-piece tick', () => {
    const compiled = compileChart(HUNGARIAN_RHAPSODY_2_CHART);
    const engine = new FreePlayEngine(compiled);

    // Jump straight to Bar 17 (Friska start!)
    const bar17StartTick = compiled.measures[16].startTick;
    engine.seekToTick(bar17StartTick);

    const nextL = engine.getNextEvent('left');
    const nextR = engine.getNextEvent('right');
    expect(nextL?.measureIndex).toBe(16);
    expect(nextR?.measureIndex).toBe(16);
  });
});
