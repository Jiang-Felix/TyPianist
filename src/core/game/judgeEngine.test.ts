import { describe, expect, it } from 'vitest';
import { TWINKLE_STAR_CHART } from '../../library/songs/twinkleStar';
import { compileChart } from '../chart/compiler';
import { JudgeEngine } from './judgeEngine';
import { resolveHandForKeyCode } from './keyZones';

describe('Keyboard Left/Right Split', () => {
  it('maps left-half codes to left hand and right-half codes to right hand', () => {
    expect(resolveHandForKeyCode('KeyA')).toBe('left');
    expect(resolveHandForKeyCode('KeyF')).toBe('left');
    expect(resolveHandForKeyCode('KeyQ')).toBe('left');
    expect(resolveHandForKeyCode('KeyZ')).toBe('left');
    expect(resolveHandForKeyCode('Digit3')).toBe('left');

    expect(resolveHandForKeyCode('KeyJ')).toBe('right');
    expect(resolveHandForKeyCode('KeyK')).toBe('right');
    expect(resolveHandForKeyCode('KeyP')).toBe('right');
    expect(resolveHandForKeyCode('Slash')).toBe('right');
    expect(resolveHandForKeyCode('Numpad5')).toBe('right');

    expect(resolveHandForKeyCode('Space')).toBeNull();
    expect(resolveHandForKeyCode('Escape')).toBeNull();
  });
});

describe('JudgeEngine', () => {
  it('judges simultaneous left/right chords independently and scores 1,000,000 on All Perfect', () => {
    const compiled = compileChart(TWINKLE_STAR_CHART);
    const engine = new JudgeEngine(compiled);

    for (const ev of compiled.hitEvents) {
      const res = engine.handleHandInput(ev.hand, ev.timeMs + 5, 1.0);
      expect(res.type).toBe('judged');
      expect(res.record?.judgment).toBe('perfect');
    }

    const stats = engine.getStats();
    expect(stats.score).toBe(1_000_000);
    expect(stats.accuracy).toBe(100);
    expect(stats.isAllPerfect).toBe(true);
    expect(stats.isFullCombo).toBe(true);
    expect(stats.grade).toBe('S+');
  });

  it('classifies Great, Good, Miss and resets combo on miss', () => {
    const compiled = compileChart(TWINKLE_STAR_CHART);
    const engine = new JudgeEngine(compiled);

    const r0 = compiled.rightHitEvents[0];
    const r1 = compiled.rightHitEvents[1];
    const r2 = compiled.rightHitEvents[2];

    expect(engine.handleHandInput('right', r0.timeMs + 70, 1.0).record?.judgment).toBe('great');
    expect(engine.handleHandInput('right', r1.timeMs - 110, 1.0).record?.judgment).toBe('good');
    expect(engine.getStats().combo).toBe(2);

    // Sweep past r2 without hitting
    const misses = engine.sweepMisses(r2.timeMs + 160, 1.0);
    expect(misses.some((m) => m.eventId === r2.id)).toBe(true);
    expect(engine.getStats().combo).toBe(0);
    expect(engine.getStats().miss).toBeGreaterThanOrEqual(1);
  });

  it('ignores dead-air taps far from upcoming notes without false miss', () => {
    const compiled = compileChart(TWINKLE_STAR_CHART);
    const engine = new JudgeEngine(compiled);
    const res = engine.handleHandInput('left', -800, 1.0);
    expect(res.type).toBe('empty');
    expect(engine.getStats().miss).toBe(0);
  });

  it('tracks independent Left/Right accuracy, maxCombo, mean offset, and per-note study logs', () => {
    const compiled = compileChart(TWINKLE_STAR_CHART);
    const engine = new JudgeEngine(compiled);

    // Strike first 3 left-hand events slightly early (-20ms -> perfect)
    for (let i = 0; i < 3; i++) {
      const ev = compiled.leftHitEvents[i];
      engine.handleHandInput('left', ev.timeMs - 20, 1.0);
    }
    // Strike first 2 right-hand events slightly late (+70ms -> great) and miss the 3rd
    for (let i = 0; i < 2; i++) {
      const ev = compiled.rightHitEvents[i];
      engine.handleHandInput('right', ev.timeMs + 70, 1.0);
    }
    const r2 = compiled.rightHitEvents[2];
    engine.sweepMisses(r2.timeMs + 160, 1.0);

    const stats = engine.getStats();
    expect(stats.leftHand.perfect).toBe(3);
    expect(stats.leftHand.accuracy).toBeCloseTo(100, 2);
    expect(stats.leftHand.maxCombo).toBe(3);
    expect(stats.leftHand.meanOffsetMs).toBeCloseTo(-20, 1);

    expect(stats.rightHand.great).toBe(2);
    expect(stats.rightHand.miss).toBeGreaterThanOrEqual(1);
    expect(stats.rightHand.maxCombo).toBe(2);
    expect(stats.rightHand.meanOffsetMs).toBeCloseTo(70, 1);
    expect(stats.rightHand.accuracy).toBeLessThan(stats.leftHand.accuracy);

    const logs = engine.getStudyLogs();
    expect(logs.length).toBe(stats.judgedEvents);
    expect(logs.filter((l) => l.hand === 'left').length).toBe(stats.leftHand.judgedEvents);
    expect(logs.some((l) => l.judgment === 'miss' && l.deltaMs === null)).toBe(true);
  });
});
