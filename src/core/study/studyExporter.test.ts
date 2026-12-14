import { describe, expect, it } from 'vitest';
import { TWINKLE_STAR_CHART } from '../../library/songs/twinkleStar';
import { compileChart } from '../chart/compiler';
import { FreePlayEngine } from '../game/freePlayEngine';
import { JudgeEngine } from '../game/judgeEngine';
import { DEFAULT_GAME_SETTINGS } from '../game/types';
import {
  buildUserStudySessionRecord,
  serializeStudyCsv,
  serializeStudyJson,
} from './studyExporter';

describe('User Study Session Diagnostics & Export (JSON / CSV)', () => {
  it('exports complete Standard Mode study records with per-hand accuracy and per-note CSV rows', () => {
    const compiled = compileChart(TWINKLE_STAR_CHART);
    const judge = new JudgeEngine(compiled);
    const free = new FreePlayEngine(compiled);

    for (let i = 0; i < 4; i++) {
      const l = compiled.leftHitEvents[i];
      const r = compiled.rightHitEvents[i];
      judge.handleHandInput('left', l.timeMs - 15, 1.0);
      judge.handleHandInput('right', r.timeMs + 60, 1.0);
    }

    const record = buildUserStudySessionRecord({
      chart: TWINKLE_STAR_CHART,
      settings: { ...DEFAULT_GAME_SETTINGS, notationMode: 'waterfall', waterfallSpeed: 1.4 },
      playMode: 'standard',
      isAutoPlayRun: false,
      stats: judge.getStats(),
      freeStats: free.getStats(),
      noteLogs: judge.getStudyLogs(),
      freeLogs: free.getStudyLogs(),
    });

    expect(record.schemaVersion).toBe('typianist-study-v1');
    expect(record.condition.notationMode).toBe('waterfall');
    expect(record.condition.waterfallSpeed).toBe(1.4);
    expect(record.summary.leftAccuracyPct).toBeCloseTo(100, 2);
    expect(record.summary.rightAccuracyPct).toBeCloseTo(78, 2);
    expect(record.summary.handAccuracyDeltaPct).toBeCloseTo(22, 2);
    expect(record.events.length).toBe(8);

    // JSON round-trip validity
    const jsonStr = serializeStudyJson(record);
    const parsed = JSON.parse(jsonStr);
    expect(parsed.summary.maxCombo).toBe(8);
    expect(parsed.events.length).toBe(8);

    // CSV validity (UTF-8 BOM + header + 8 event rows)
    const csv = serializeStudyCsv(record);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines.length).toBe(1 + 8);
    expect(lines[0]).toContain('left_accuracy_pct');
    expect(lines[0]).toContain('right_accuracy_pct');
    expect(lines[0]).toContain('delta_ms');
    expect(lines[1]).toContain('waterfall');
  });

  it('exports Free Play Mode rubato study records cleanly to CSV & JSON', () => {
    const compiled = compileChart(TWINKLE_STAR_CHART);
    const judge = new JudgeEngine(compiled);
    const free = new FreePlayEngine(compiled);

    free.handleHandInput('left', 1000);
    free.handleHandInput('right', 1020);
    free.handleHandInput('right', 1480);

    const record = buildUserStudySessionRecord({
      chart: TWINKLE_STAR_CHART,
      settings: { ...DEFAULT_GAME_SETTINGS, playMode: 'free', freeScrollMode: 'independent' },
      playMode: 'free',
      isAutoPlayRun: false,
      stats: judge.getStats(),
      freeStats: free.getStats(1500),
      noteLogs: judge.getStudyLogs(),
      freeLogs: free.getStudyLogs(),
    });

    expect(record.freePlaySummary?.totalHitsPlayed).toBe(3);
    expect(record.freePlaySummary?.simultaneousHits).toBe(1);
    expect(record.freePlayEvents.length).toBe(3);

    const csv = serializeStudyCsv(record);
    const lines = csv.slice(1).split('\r\n');
    expect(lines.length).toBe(1 + 3);
    expect(lines[0]).toContain('free_scroll_mode');
    expect(lines[0]).toContain('inter_tap_ms');
    expect(lines[2]).toContain('true'); // simultaneous hit logged
  });
});
