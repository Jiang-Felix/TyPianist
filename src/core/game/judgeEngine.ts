import type { CompiledChart, Hand, PlayableHitEvent } from '../chart/types';
import {
  DEFAULT_JUDGMENT_WINDOWS,
  type HandStatsBreakdown,
  type HitJudgmentRecord,
  type Judgment,
  type JudgmentWindows,
  type LiveGameStats,
  type NoteStudyLogEntry,
} from './types';

export interface InputResolution {
  type: 'judged' | 'empty';
  hand: Hand;
  record?: HitJudgmentRecord;
}

const JUDGMENT_WEIGHTS: Record<Judgment, number> = {
  perfect: 1.0,
  great: 0.78,
  good: 0.48,
  miss: 0,
};

interface MutableHandAccumulator {
  perfect: number;
  great: number;
  good: number;
  miss: number;
  combo: number;
  maxCombo: number;
  earlyCount: number;
  lateCount: number;
  weightedSum: number;
  offsetsMs: number[];
}

function createHandAcc(): MutableHandAccumulator {
  return {
    perfect: 0,
    great: 0,
    good: 0,
    miss: 0,
    combo: 0,
    maxCombo: 0,
    earlyCount: 0,
    lateCount: 0,
    weightedSum: 0,
    offsetsMs: [],
  };
}

function resetHandAcc(acc: MutableHandAccumulator): void {
  acc.perfect = 0;
  acc.great = 0;
  acc.good = 0;
  acc.miss = 0;
  acc.combo = 0;
  acc.maxCombo = 0;
  acc.earlyCount = 0;
  acc.lateCount = 0;
  acc.weightedSum = 0;
  acc.offsetsMs.length = 0;
}

function computeOffsetStats(offsets: readonly number[]): { mean: number; stdDev: number } {
  if (offsets.length === 0) return { mean: 0, stdDev: 0 };
  let sum = 0;
  for (let i = 0; i < offsets.length; i++) sum += offsets[i];
  const mean = sum / offsets.length;
  let sq = 0;
  for (let i = 0; i < offsets.length; i++) {
    const d = offsets[i] - mean;
    sq += d * d;
  }
  return { mean, stdDev: Math.sqrt(sq / offsets.length) };
}

function snapshotHandBreakdown(
  acc: MutableHandAccumulator,
  totalEvents: number,
): HandStatsBreakdown {
  const judgedEvents = acc.perfect + acc.great + acc.good + acc.miss;
  const accuracy = judgedEvents === 0 ? 100 : (acc.weightedSum / judgedEvents) * 100;
  const { mean, stdDev } = computeOffsetStats(acc.offsetsMs);
  return {
    totalEvents,
    judgedEvents,
    perfect: acc.perfect,
    great: acc.great,
    good: acc.good,
    miss: acc.miss,
    accuracy,
    combo: acc.combo,
    maxCombo: acc.maxCombo,
    earlyCount: acc.earlyCount,
    lateCount: acc.lateCount,
    meanOffsetMs: mean,
    stdDevMs: stdDev,
  };
}

/**
 * Pure rhythm judgment engine with separate Left/Right event queues,
 * independent per-hand accuracy/combo telemetry, per-note offset study logging,
 * sub-millisecond timing offsets, anti-mash early-bad window, auto-miss sweep,
 * and 1,000,000-point standardized concert scoring.
 */
export class JudgeEngine {
  private readonly chart: CompiledChart;
  private readonly windows: JudgmentWindows;

  private leftCursor = 0;
  private rightCursor = 0;
  private readonly judgmentsByEventId = new Map<string, HitJudgmentRecord>();

  private perfect = 0;
  private great = 0;
  private good = 0;
  private miss = 0;
  private combo = 0;
  private maxCombo = 0;
  private earlyCount = 0;
  private lateCount = 0;
  private weightedSum = 0;
  private readonly allOffsetsMs: number[] = [];
  private readonly recentOffsetsMs: number[] = [];
  private readonly leftAcc = createHandAcc();
  private readonly rightAcc = createHandAcc();
  private readonly studyLogs: NoteStudyLogEntry[] = [];

  constructor(chart: CompiledChart, windows: JudgmentWindows = DEFAULT_JUDGMENT_WINDOWS) {
    this.chart = chart;
    this.windows = windows;
  }

  public reset(): void {
    this.leftCursor = 0;
    this.rightCursor = 0;
    this.judgmentsByEventId.clear();
    this.perfect = 0;
    this.great = 0;
    this.good = 0;
    this.miss = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.earlyCount = 0;
    this.lateCount = 0;
    this.weightedSum = 0;
    this.allOffsetsMs.length = 0;
    this.recentOffsetsMs.length = 0;
    resetHandAcc(this.leftAcc);
    resetHandAcc(this.rightAcc);
    this.studyLogs.length = 0;
  }

  /**
   * Advances cursors to match a seek position (used when scrubbing / practice seeking).
   */
  public seekTo(songTimeMs: number): void {
    this.reset();
    while (
      this.leftCursor < this.chart.leftHitEvents.length &&
      this.chart.leftHitEvents[this.leftCursor].timeMs < songTimeMs - 20
    ) {
      this.leftCursor++;
    }
    while (
      this.rightCursor < this.chart.rightHitEvents.length &&
      this.chart.rightHitEvents[this.rightCursor].timeMs < songTimeMs - 20
    ) {
      this.rightCursor++;
    }
  }

  public getEventJudgment(eventId: string): HitJudgmentRecord | undefined {
    return this.judgmentsByEventId.get(eventId);
  }

  public getAllJudgments(): Map<string, HitJudgmentRecord> {
    return this.judgmentsByEventId;
  }

  public getStudyLogs(): NoteStudyLogEntry[] {
    return [...this.studyLogs];
  }

  /**
   * Processes a left-half or right-half keystroke at exact songTimeMs.
   * Timing windows are evaluated in real elapsed milliseconds (divided by playbackRate if needed).
   */
  public handleHandInput(
    hand: Hand,
    songTimeMs: number,
    playbackRate = 1.0,
  ): InputResolution {
    const events = hand === 'left' ? this.chart.leftHitEvents : this.chart.rightHitEvents;
    let cursor = hand === 'left' ? this.leftCursor : this.rightCursor;

    while (cursor < events.length && this.judgmentsByEventId.has(events[cursor].id)) {
      cursor++;
    }

    if (cursor >= events.length) {
      return { type: 'empty', hand };
    }

    let bestIdx = -1;
    let bestAbsRealDelta = Infinity;
    let bestRealDelta = 0;

    for (let i = cursor; i < Math.min(events.length, cursor + 3); i++) {
      const ev = events[i];
      if (this.judgmentsByEventId.has(ev.id)) continue;
      const realDeltaMs = (songTimeMs - ev.timeMs) / Math.max(0.25, playbackRate);
      if (realDeltaMs < -this.windows.earlyBadMs) {
        break;
      }
      if (realDeltaMs > this.windows.goodMs) {
        continue;
      }
      const absDelta = Math.abs(realDeltaMs);
      if (absDelta < bestAbsRealDelta) {
        bestAbsRealDelta = absDelta;
        bestRealDelta = realDeltaMs;
        bestIdx = i;
      }
    }

    if (bestIdx === -1) {
      return { type: 'empty', hand };
    }

    const targetEvent = events[bestIdx];
    let judgment: Judgment;
    if (bestAbsRealDelta <= this.windows.perfectMs) {
      judgment = 'perfect';
    } else if (bestAbsRealDelta <= this.windows.greatMs) {
      judgment = 'great';
    } else if (bestAbsRealDelta <= this.windows.goodMs) {
      judgment = 'good';
    } else {
      judgment = 'miss';
    }

    const record = this.recordJudgment(targetEvent, judgment, bestRealDelta, songTimeMs, false);

    while (cursor < events.length && this.judgmentsByEventId.has(events[cursor].id)) {
      cursor++;
    }
    if (hand === 'left') this.leftCursor = cursor;
    else this.rightCursor = cursor;

    return { type: 'judged', hand, record };
  }

  /**
   * Sweeps events that have passed the late-miss deadline without being struck.
   */
  public sweepMisses(songTimeMs: number, playbackRate = 1.0): HitJudgmentRecord[] {
    const missed: HitJudgmentRecord[] = [];
    const lateThresholdSongMs = this.windows.goodMs * Math.max(0.25, playbackRate);

    const sweepHand = (events: PlayableHitEvent[], isLeft: boolean) => {
      let cursor = isLeft ? this.leftCursor : this.rightCursor;
      while (cursor < events.length) {
        const ev = events[cursor];
        if (this.judgmentsByEventId.has(ev.id)) {
          cursor++;
          continue;
        }
        if (songTimeMs - ev.timeMs > lateThresholdSongMs) {
          missed.push(this.recordJudgment(ev, 'miss', null, songTimeMs, false));
          cursor++;
        } else {
          break;
        }
      }
      if (isLeft) this.leftCursor = cursor;
      else this.rightCursor = cursor;
    };

    sweepHand(this.chart.leftHitEvents, true);
    sweepHand(this.chart.rightHitEvents, false);
    return missed;
  }

  /**
   * Triggers all events due up to songTimeMs in Auto-Play (Demo) mode.
   */
  public stepAutoPlay(songTimeMs: number): HitJudgmentRecord[] {
    const triggered: HitJudgmentRecord[] = [];

    const stepHand = (events: PlayableHitEvent[], isLeft: boolean) => {
      let cursor = isLeft ? this.leftCursor : this.rightCursor;
      while (cursor < events.length) {
        const ev = events[cursor];
        if (this.judgmentsByEventId.has(ev.id)) {
          cursor++;
          continue;
        }
        if (ev.timeMs <= songTimeMs) {
          triggered.push(this.recordJudgment(ev, 'perfect', 0, songTimeMs, true));
          cursor++;
        } else {
          break;
        }
      }
      if (isLeft) this.leftCursor = cursor;
      else this.rightCursor = cursor;
    };

    stepHand(this.chart.leftHitEvents, true);
    stepHand(this.chart.rightHitEvents, false);
    return triggered;
  }

  private recordJudgment(
    event: PlayableHitEvent,
    judgment: Judgment,
    deltaMs: number | null,
    songTimeMs: number,
    isAutoPlay: boolean,
  ): HitJudgmentRecord {
    const record: HitJudgmentRecord = {
      eventId: event.id,
      hand: event.hand,
      judgment,
      deltaMs,
      judgedAtSongMs: songTimeMs,
      event,
      isAutoPlay,
    };

    this.judgmentsByEventId.set(event.id, record);
    const weight = JUDGMENT_WEIGHTS[judgment];
    this.weightedSum += weight;

    const handAcc = event.hand === 'left' ? this.leftAcc : this.rightAcc;
    handAcc.weightedSum += weight;

    if (judgment === 'perfect') {
      this.perfect++;
      this.combo++;
      handAcc.perfect++;
      handAcc.combo++;
    } else if (judgment === 'great') {
      this.great++;
      this.combo++;
      handAcc.great++;
      handAcc.combo++;
    } else if (judgment === 'good') {
      this.good++;
      this.combo++;
      handAcc.good++;
      handAcc.combo++;
    } else {
      this.miss++;
      this.combo = 0;
      handAcc.miss++;
      handAcc.combo = 0;
    }

    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    if (handAcc.combo > handAcc.maxCombo) handAcc.maxCombo = handAcc.combo;

    if (deltaMs !== null && judgment !== 'miss') {
      this.allOffsetsMs.push(deltaMs);
      handAcc.offsetsMs.push(deltaMs);
      this.recentOffsetsMs.push(deltaMs);
      if (this.recentOffsetsMs.length > 18) this.recentOffsetsMs.shift();
      if (deltaMs < -12) {
        this.earlyCount++;
        handAcc.earlyCount++;
      } else if (deltaMs > 12) {
        this.lateCount++;
        handAcc.lateCount++;
      }
    }

    const avgVel =
      event.notes.length > 0
        ? event.notes.reduce((sum, n) => sum + n.note.velocity, 0) / event.notes.length
        : 0.7;

    this.studyLogs.push({
      index: this.studyLogs.length + 1,
      eventId: event.id,
      measureNumber: event.measureIndex + 1,
      hand: event.hand,
      expectedTimeMs: Number(event.timeMs.toFixed(2)),
      actualTimeMs: deltaMs !== null ? Number(songTimeMs.toFixed(2)) : null,
      deltaMs: deltaMs !== null ? Number(deltaMs.toFixed(2)) : null,
      judgment,
      midis: [...event.midis],
      velocity: Number(avgVel.toFixed(3)),
      isAutoPlay,
    });

    return record;
  }

  public getStats(): LiveGameStats {
    const totalEvents = this.chart.hitEvents.length;
    const judgedEvents = this.perfect + this.great + this.good + this.miss;
    const accuracy =
      judgedEvents === 0 ? 100 : (this.weightedSum / judgedEvents) * 100;

    // 1,000,000 max score: 900,000 from hit accuracy + 100,000 from max combo
    const accScore = totalEvents > 0 ? (this.weightedSum / totalEvents) * 900_000 : 0;
    const comboScore = totalEvents > 0 ? (this.maxCombo / totalEvents) * 100_000 : 0;
    const score = Math.round(accScore + comboScore);

    const { mean: meanOffsetMs, stdDev: stdDevMs } = computeOffsetStats(this.allOffsetsMs);

    const isAllPerfect = judgedEvents > 0 && this.perfect === judgedEvents && this.miss === 0;
    const isFullCombo = judgedEvents > 0 && this.miss === 0;

    let grade: LiveGameStats['grade'] = 'D';
    if (accuracy >= 98.5 && this.miss === 0) grade = 'S+';
    else if (accuracy >= 95) grade = 'S';
    else if (accuracy >= 88) grade = 'A';
    else if (accuracy >= 78) grade = 'B';
    else if (accuracy >= 65) grade = 'C';

    return {
      score,
      maxScore: 1_000_000,
      accuracy,
      combo: this.combo,
      maxCombo: this.maxCombo,
      perfect: this.perfect,
      great: this.great,
      good: this.good,
      miss: this.miss,
      totalEvents,
      judgedEvents,
      earlyCount: this.earlyCount,
      lateCount: this.lateCount,
      meanOffsetMs,
      stdDevMs,
      recentOffsetsMs: [...this.recentOffsetsMs],
      allOffsetsMs: [...this.allOffsetsMs],
      leftOffsetsMs: [...this.leftAcc.offsetsMs],
      rightOffsetsMs: [...this.rightAcc.offsetsMs],
      leftHand: snapshotHandBreakdown(this.leftAcc, this.chart.leftHitEvents.length),
      rightHand: snapshotHandBreakdown(this.rightAcc, this.chart.rightHitEvents.length),
      grade,
      isFullCombo,
      isAllPerfect,
    };
  }
}
