import type { TyPianistChart } from '../chart/types';
import type {
  FreePlayLogEntry,
  FreePlayStats,
  GameSettings,
  LiveGameStats,
  NoteStudyLogEntry,
  NotationMode,
  PlayMode,
} from '../game/types';

export interface UserStudySessionRecord {
  schemaVersion: 'typianist-study-v1';
  sessionId: string;
  exportedAt: string;
  piece: {
    id: string;
    title: string;
    composer: string;
    difficulty: number;
    totalNotes: number;
  };
  condition: {
    playMode: PlayMode;
    notationMode: NotationMode;
    scoreViewMode: GameSettings['scoreViewMode'];
    freeScrollMode: GameSettings['freeScrollMode'];
    scoreTheme: GameSettings['scoreTheme'];
    playbackRate: number;
    waterfallSpeed: number;
    audioOffsetMs: number;
    isAutoPlayRun: boolean;
  };
  summary: {
    score: number;
    grade: string;
    totalAccuracyPct: number;
    leftAccuracyPct: number;
    rightAccuracyPct: number;
    handAccuracyDeltaPct: number;
    maxCombo: number;
    leftMaxCombo: number;
    rightMaxCombo: number;
    meanOffsetMs: number;
    stdDevOffsetMs: number;
    leftMeanOffsetMs: number;
    rightMeanOffsetMs: number;
    earlyCount: number;
    lateCount: number;
    perfect: number;
    great: number;
    good: number;
    miss: number;
    judgedEvents: number;
    totalEvents: number;
  };
  freePlaySummary?: {
    totalHitsPlayed: number;
    totalNotesSounded: number;
    leftHits: number;
    rightHits: number;
    simultaneousHits: number;
    avgBpm: number;
    elapsedMs: number;
  };
  events: NoteStudyLogEntry[];
  freePlayEvents: FreePlayLogEntry[];
}

export interface BuildStudySessionParams {
  chart: TyPianistChart;
  settings: GameSettings;
  playMode: PlayMode;
  isAutoPlayRun: boolean;
  stats: LiveGameStats;
  freeStats: FreePlayStats;
  noteLogs: NoteStudyLogEntry[];
  freeLogs: FreePlayLogEntry[];
}

export function buildUserStudySessionRecord(
  params: BuildStudySessionParams,
): UserStudySessionRecord {
  const { chart, settings, playMode, isAutoPlayRun, stats, freeStats, noteLogs, freeLogs } = params;
  const nowIso = new Date().toISOString();
  const sessionId = `study-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  return {
    schemaVersion: 'typianist-study-v1',
    sessionId,
    exportedAt: nowIso,
    piece: {
      id: chart.id,
      title: chart.metadata.title,
      composer: chart.metadata.composer,
      difficulty: chart.metadata.difficulty,
      totalNotes: chart.notes.length,
    },
    condition: {
      playMode,
      notationMode: settings.notationMode,
      scoreViewMode: settings.scoreViewMode,
      freeScrollMode: settings.freeScrollMode,
      scoreTheme: settings.scoreTheme,
      playbackRate: settings.playbackRate,
      waterfallSpeed: settings.waterfallSpeed,
      audioOffsetMs: settings.audioOffsetMs,
      isAutoPlayRun,
    },
    summary: {
      score: stats.score,
      grade: stats.grade,
      totalAccuracyPct: Number(stats.accuracy.toFixed(3)),
      leftAccuracyPct: Number(stats.leftHand.accuracy.toFixed(3)),
      rightAccuracyPct: Number(stats.rightHand.accuracy.toFixed(3)),
      handAccuracyDeltaPct: Number(
        Math.abs(stats.leftHand.accuracy - stats.rightHand.accuracy).toFixed(3),
      ),
      maxCombo: stats.maxCombo,
      leftMaxCombo: stats.leftHand.maxCombo,
      rightMaxCombo: stats.rightHand.maxCombo,
      meanOffsetMs: Number(stats.meanOffsetMs.toFixed(3)),
      stdDevOffsetMs: Number(stats.stdDevMs.toFixed(3)),
      leftMeanOffsetMs: Number(stats.leftHand.meanOffsetMs.toFixed(3)),
      rightMeanOffsetMs: Number(stats.rightHand.meanOffsetMs.toFixed(3)),
      earlyCount: stats.earlyCount,
      lateCount: stats.lateCount,
      perfect: stats.perfect,
      great: stats.great,
      good: stats.good,
      miss: stats.miss,
      judgedEvents: stats.judgedEvents,
      totalEvents: stats.totalEvents,
    },
    freePlaySummary:
      playMode === 'free'
        ? {
            totalHitsPlayed: freeStats.totalHitsPlayed,
            totalNotesSounded: freeStats.totalNotesSounded,
            leftHits: freeStats.leftCursor,
            rightHits: freeStats.rightCursor,
            simultaneousHits: freeStats.simultaneousHits,
            avgBpm: freeStats.avgBpm,
            elapsedMs: Math.round(freeStats.elapsedMs),
          }
        : undefined,
    events: noteLogs,
    freePlayEvents: freeLogs,
  };
}

export function serializeStudyJson(record: UserStudySessionRecord): string {
  return JSON.stringify(record, null, 2);
}

function escapeCsvField(val: string | number | boolean | null | undefined): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Serializes a UserStudySessionRecord into an analysis-ready RFC-4180 CSV (UTF-8 BOM)
 * compatible with Excel, pandas, R, and SPSS. Each row carries session metadata plus
 * per-event timing offset telemetry.
 */
export function serializeStudyCsv(record: UserStudySessionRecord): string {
  const isFree = record.condition.playMode === 'free';

  if (isFree) {
    const headers = [
      'session_id',
      'exported_at',
      'piece_title',
      'play_mode',
      'notation_mode',
      'free_scroll_mode',
      'total_hits',
      'left_hits',
      'right_hits',
      'simultaneous_hits',
      'avg_bpm',
      'event_index',
      'event_id',
      'measure',
      'hand',
      'tick',
      'elapsed_ms',
      'inter_tap_ms',
      'was_simultaneous',
      'midis',
    ];
    const rows: string[] = [headers.join(',')];
    const fs = record.freePlaySummary;

    if (record.freePlayEvents.length === 0) {
      rows.push(
        [
          record.sessionId,
          record.exportedAt,
          record.piece.title,
          record.condition.playMode,
          record.condition.notationMode,
          record.condition.freeScrollMode,
          fs?.totalHitsPlayed ?? 0,
          fs?.leftHits ?? 0,
          fs?.rightHits ?? 0,
          fs?.simultaneousHits ?? 0,
          fs?.avgBpm ?? 0,
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
        ]
          .map(escapeCsvField)
          .join(','),
      );
    } else {
      for (const ev of record.freePlayEvents) {
        rows.push(
          [
            record.sessionId,
            record.exportedAt,
            record.piece.title,
            record.condition.playMode,
            record.condition.notationMode,
            record.condition.freeScrollMode,
            fs?.totalHitsPlayed ?? 0,
            fs?.leftHits ?? 0,
            fs?.rightHits ?? 0,
            fs?.simultaneousHits ?? 0,
            fs?.avgBpm ?? 0,
            ev.index,
            ev.eventId,
            ev.measureNumber,
            ev.hand,
            ev.tick,
            ev.elapsedMs,
            ev.interTapMs ?? '',
            ev.wasSimultaneous,
            ev.midis.join(';'),
          ]
            .map(escapeCsvField)
            .join(','),
        );
      }
    }
    return '\uFEFF' + rows.join('\r\n');
  }

  const headers = [
    'session_id',
    'exported_at',
    'piece_title',
    'play_mode',
    'notation_mode',
    'playback_rate',
    'waterfall_speed',
    'total_accuracy_pct',
    'left_accuracy_pct',
    'right_accuracy_pct',
    'mean_offset_ms',
    'std_dev_offset_ms',
    'max_combo',
    'left_max_combo',
    'right_max_combo',
    'event_index',
    'event_id',
    'measure',
    'hand',
    'expected_ms',
    'actual_ms',
    'delta_ms',
    'judgment',
    'velocity',
    'midis',
    'is_auto_play',
  ];

  const rows: string[] = [headers.join(',')];
  const s = record.summary;

  if (record.events.length === 0) {
    rows.push(
      [
        record.sessionId,
        record.exportedAt,
        record.piece.title,
        record.condition.playMode,
        record.condition.notationMode,
        record.condition.playbackRate,
        record.condition.waterfallSpeed,
        s.totalAccuracyPct,
        s.leftAccuracyPct,
        s.rightAccuracyPct,
        s.meanOffsetMs,
        s.stdDevOffsetMs,
        s.maxCombo,
        s.leftMaxCombo,
        s.rightMaxCombo,
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        record.condition.isAutoPlayRun,
      ]
        .map(escapeCsvField)
        .join(','),
    );
  } else {
    for (const ev of record.events) {
      rows.push(
        [
          record.sessionId,
          record.exportedAt,
          record.piece.title,
          record.condition.playMode,
          record.condition.notationMode,
          record.condition.playbackRate,
          record.condition.waterfallSpeed,
          s.totalAccuracyPct,
          s.leftAccuracyPct,
          s.rightAccuracyPct,
          s.meanOffsetMs,
          s.stdDevOffsetMs,
          s.maxCombo,
          s.leftMaxCombo,
          s.rightMaxCombo,
          ev.index,
          ev.eventId,
          ev.measureNumber,
          ev.hand,
          ev.expectedTimeMs,
          ev.actualTimeMs ?? '',
          ev.deltaMs ?? '',
          ev.judgment,
          ev.velocity,
          ev.midis.join(';'),
          ev.isAutoPlay,
        ]
          .map(escapeCsvField)
          .join(','),
      );
    }
  }

  return '\uFEFF' + rows.join('\r\n');
}
