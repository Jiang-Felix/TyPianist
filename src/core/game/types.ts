import type { Hand, PlayableHitEvent } from '../chart/types';

export type Judgment = 'perfect' | 'great' | 'good' | 'miss';

export type PlayMode = 'standard' | 'free';

export type FreeScrollMode = 'independent' | 'synced';

export type FreeSyncGuidance = 'together' | 'left-first' | 'right-first' | 'done';

export type GamePhase = 'ready' | 'countdown' | 'playing' | 'paused' | 'finished';

export type NotationMode = 'staff' | 'waterfall';

export type ScoreViewMode = 'flow' | 'sheet';

export type ScoreTheme = 'ivory' | 'midnight';

export type ReverbPreset = 'hall' | 'salon' | 'studio' | 'dry';

export interface JudgmentWindows {
  perfectMs: number;
  greatMs: number;
  goodMs: number;
  earlyBadMs: number;
}

export const DEFAULT_JUDGMENT_WINDOWS: JudgmentWindows = {
  perfectMs: 48,
  greatMs: 90,
  goodMs: 135,
  earlyBadMs: 185,
};

export interface HitJudgmentRecord {
  eventId: string;
  hand: Hand;
  judgment: Judgment;
  /** Signed timing error in ms: negative = Early, positive = Late, null = auto late miss */
  deltaMs: number | null;
  judgedAtSongMs: number;
  event: PlayableHitEvent;
  isAutoPlay?: boolean;
}

export interface HandStatsBreakdown {
  totalEvents: number;
  judgedEvents: number;
  perfect: number;
  great: number;
  good: number;
  miss: number;
  accuracy: number; // 0..100
  combo: number;
  maxCombo: number;
  earlyCount: number;
  lateCount: number;
  meanOffsetMs: number;
  stdDevMs: number;
}

export interface NoteStudyLogEntry {
  index: number;
  eventId: string;
  measureNumber: number;
  hand: Hand;
  expectedTimeMs: number;
  actualTimeMs: number | null;
  deltaMs: number | null;
  judgment: Judgment;
  midis: number[];
  velocity: number;
  isAutoPlay: boolean;
}

export interface FreePlayLogEntry {
  index: number;
  eventId: string;
  measureNumber: number;
  hand: Hand;
  tick: number;
  elapsedMs: number;
  interTapMs: number | null;
  midis: number[];
  wasSimultaneous: boolean;
}

export interface LiveGameStats {
  score: number;
  maxScore: number;
  accuracy: number; // 0..100
  combo: number;
  maxCombo: number;
  perfect: number;
  great: number;
  good: number;
  miss: number;
  totalEvents: number;
  judgedEvents: number;
  earlyCount: number;
  lateCount: number;
  meanOffsetMs: number;
  stdDevMs: number;
  recentOffsetsMs: number[];
  allOffsetsMs: number[];
  leftOffsetsMs: number[];
  rightOffsetsMs: number[];
  leftHand: HandStatsBreakdown;
  rightHand: HandStatsBreakdown;
  grade: 'S+' | 'S' | 'A' | 'B' | 'C' | 'D';
  isFullCombo: boolean;
  isAllPerfect: boolean;
}

export interface FreePlayStats {
  leftCursor: number;
  rightCursor: number;
  leftTotal: number;
  rightTotal: number;
  leftMeasure: number;
  rightMeasure: number;
  totalHitsPlayed: number;
  totalNotesSounded: number;
  simultaneousHits: number;
  liveBpm: number;
  avgBpm: number;
  elapsedMs: number;
  syncGuidance: FreeSyncGuidance;
  /** Positive means right hand is ahead in musical beats; negative means left is ahead */
  handLeadBeats: number;
  isFinished: boolean;
}

export interface GameSettings {
  playMode: PlayMode;
  notationMode: NotationMode;
  freeScrollMode: FreeScrollMode;
  scoreViewMode: ScoreViewMode;
  scoreTheme: ScoreTheme;
  /** Waterfall note falling speed multiplier (0.5 .. 2.5, default 1.0) */
  waterfallSpeed: number;
  /** Show horizontal measure/beat reference grid & section badges in Waterfall mode */
  waterfallShowGrid: boolean;
  playbackRate: number; // 0.5 .. 1.25
  audioOffsetMs: number; // -150 .. +150
  masterVolume: number; // 0 .. 1
  reverbPreset: ReverbPreset;
  reverbWet: number; // 0 .. 1
  metronomeEnabled: boolean;
  countInEnabled: boolean;
  autoPlay: boolean;
  showKeyPreview: boolean;
  showHandColorsOnNotes: boolean;
  showKeyboardHints: boolean;
}

export const DEFAULT_GAME_SETTINGS: GameSettings = {
  playMode: 'standard',
  notationMode: 'staff',
  freeScrollMode: 'independent',
  scoreViewMode: 'flow',
  scoreTheme: 'ivory',
  waterfallSpeed: 1.0,
  waterfallShowGrid: true,
  playbackRate: 1.0,
  audioOffsetMs: 0,
  masterVolume: 0.85,
  reverbPreset: 'hall',
  reverbWet: 0.34,
  metronomeEnabled: false,
  countInEnabled: true,
  autoPlay: false,
  showKeyPreview: true,
  showHandColorsOnNotes: true,
  showKeyboardHints: true,
};
