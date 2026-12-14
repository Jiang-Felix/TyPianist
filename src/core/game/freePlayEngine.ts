import type { CompiledChart, Hand, PlayableHitEvent } from '../chart/types';
import type { FreePlayLogEntry, FreePlayStats, FreeSyncGuidance } from './types';

export interface FreeTriggerResult {
  triggered: boolean;
  hand: Hand;
  event: PlayableHitEvent | null;
  wasSimultaneous: boolean;
  justCompletedAll: boolean;
}

interface TapSample {
  perfMs: number;
  tick: number;
}

/**
 * Pure Free-Play (Rubato) Engine:
 * - Zero fixed timeline, zero miss sweeps.
 * - Left and Right hands maintain fully independent event pointers.
 * - Pressing any left/right zone key immediately advances & performs that hand's next chord/note.
 * - Computes live rubato BPM, chronological hand sync guidance, and full recital stats.
 */
export class FreePlayEngine {
  private readonly chart: CompiledChart;

  private leftCursor = 0;
  private rightCursor = 0;
  private readonly playedEventIds = new Set<string>();

  private totalHitsPlayed = 0;
  private totalNotesSounded = 0;
  private simultaneousHits = 0;
  private firstTapPerfMs: number | null = null;
  private lastTapPerfMs: number | null = null;
  private lastLeftTapPerfMs = -Infinity;
  private lastRightTapPerfMs = -Infinity;
  private lastLeftTick = -1;
  private lastRightTick = -1;

  private readonly recentTaps: TapSample[] = [];
  private readonly studyLogs: FreePlayLogEntry[] = [];
  private liveBpm = 0;

  constructor(chart: CompiledChart) {
    this.chart = chart;
  }

  public reset(): void {
    this.leftCursor = 0;
    this.rightCursor = 0;
    this.playedEventIds.clear();
    this.totalHitsPlayed = 0;
    this.totalNotesSounded = 0;
    this.simultaneousHits = 0;
    this.firstTapPerfMs = null;
    this.lastTapPerfMs = null;
    this.lastLeftTapPerfMs = -Infinity;
    this.lastRightTapPerfMs = -Infinity;
    this.lastLeftTick = -1;
    this.lastRightTick = -1;
    this.recentTaps.length = 0;
    this.studyLogs.length = 0;
    this.liveBpm = 0;
  }

  public getStudyLogs(): FreePlayLogEntry[] {
    return [...this.studyLogs];
  }

  public getNextEvent(hand: Hand): PlayableHitEvent | null {
    const list = hand === 'left' ? this.chart.leftHitEvents : this.chart.rightHitEvents;
    const idx = hand === 'left' ? this.leftCursor : this.rightCursor;
    return idx < list.length ? list[idx] : null;
  }

  public getPlayedEventIds(): Set<string> {
    return this.playedEventIds;
  }

  public isFinished(): boolean {
    return (
      this.leftCursor >= this.chart.leftHitEvents.length &&
      this.rightCursor >= this.chart.rightHitEvents.length
    );
  }

  /**
   * Immediately triggers the next event for the requested hand.
   */
  public handleHandInput(hand: Hand, nowPerfMs: number): FreeTriggerResult {
    const list = hand === 'left' ? this.chart.leftHitEvents : this.chart.rightHitEvents;
    const cursor = hand === 'left' ? this.leftCursor : this.rightCursor;

    if (cursor >= list.length) {
      return {
        triggered: false,
        hand,
        event: null,
        wasSimultaneous: false,
        justCompletedAll: false,
      };
    }

    const event = list[cursor];
    if (hand === 'left') this.leftCursor++;
    else this.rightCursor++;

    this.playedEventIds.add(event.id);
    this.totalHitsPlayed++;
    this.totalNotesSounded += event.notes.length;

    if (this.firstTapPerfMs === null) {
      this.firstTapPerfMs = nowPerfMs;
    }
    const prevTapPerfMs = this.lastTapPerfMs;
    this.lastTapPerfMs = nowPerfMs;

    // Detect clean two-hand simultaneous strike (within 75ms real time on matching tick)
    let wasSimultaneous = false;
    if (hand === 'left') {
      if (
        Math.abs(nowPerfMs - this.lastRightTapPerfMs) <= 75 &&
        Math.abs(event.tick - this.lastRightTick) <= 16
      ) {
        wasSimultaneous = true;
        this.simultaneousHits++;
      }
      this.lastLeftTapPerfMs = nowPerfMs;
      this.lastLeftTick = event.tick;
    } else {
      if (
        Math.abs(nowPerfMs - this.lastLeftTapPerfMs) <= 75 &&
        Math.abs(event.tick - this.lastLeftTick) <= 16
      ) {
        wasSimultaneous = true;
        this.simultaneousHits++;
      }
      this.lastRightTapPerfMs = nowPerfMs;
      this.lastRightTick = event.tick;
    }

    this.studyLogs.push({
      index: this.studyLogs.length + 1,
      eventId: event.id,
      measureNumber: event.measureIndex + 1,
      hand,
      tick: event.tick,
      elapsedMs: Number(Math.max(0, nowPerfMs - this.firstTapPerfMs).toFixed(2)),
      interTapMs:
        prevTapPerfMs !== null ? Number(Math.max(0, nowPerfMs - prevTapPerfMs).toFixed(2)) : null,
      midis: [...event.midis],
      wasSimultaneous,
    });

    // Track rolling rubato BPM from forward-moving musical tick intervals
    const prev = this.recentTaps[this.recentTaps.length - 1];
    if (!prev || event.tick > prev.tick) {
      this.recentTaps.push({ perfMs: nowPerfMs, tick: event.tick });
      if (this.recentTaps.length > 10) this.recentTaps.shift();
      this.recomputeLiveBpm();
    }

    return {
      triggered: true,
      hand,
      event,
      wasSimultaneous,
      justCompletedAll: this.isFinished(),
    };
  }

  /**
   * Seeks both hand cursors cleanly to the first event at or after `targetTick`.
   */
  public seekToTick(targetTick: number): void {
    this.playedEventIds.clear();

    let l = 0;
    while (l < this.chart.leftHitEvents.length && this.chart.leftHitEvents[l].tick < targetTick - 8) {
      this.playedEventIds.add(this.chart.leftHitEvents[l].id);
      l++;
    }
    let r = 0;
    while (r < this.chart.rightHitEvents.length && this.chart.rightHitEvents[r].tick < targetTick - 8) {
      this.playedEventIds.add(this.chart.rightHitEvents[r].id);
      r++;
    }

    this.leftCursor = l;
    this.rightCursor = r;
    this.recentTaps.length = 0;
    this.liveBpm = 0;
  }

  /**
   * Aligns the lagging hand cursor up to the leading hand's current musical tick,
   * making it effortless to resync if one hand wandered ahead in independent scroll mode.
   */
  public syncLaggingHand(): void {
    const nextL = this.getNextEvent('left');
    const nextR = this.getNextEvent('right');
    if (!nextL && !nextR) return;

    const targetTick = Math.max(nextL?.tick ?? 0, nextR?.tick ?? 0);
    while (
      this.leftCursor < this.chart.leftHitEvents.length &&
      this.chart.leftHitEvents[this.leftCursor].tick < targetTick - 8
    ) {
      this.playedEventIds.add(this.chart.leftHitEvents[this.leftCursor].id);
      this.leftCursor++;
    }
    while (
      this.rightCursor < this.chart.rightHitEvents.length &&
      this.chart.rightHitEvents[this.rightCursor].tick < targetTick - 8
    ) {
      this.playedEventIds.add(this.chart.rightHitEvents[this.rightCursor].id);
      this.rightCursor++;
    }
    this.recentTaps.length = 0;
  }

  /**
   * Steps auto-play gracefully through both independent pointers along the chart timeline.
   */
  public stepAutoPlay(songTimeMs: number, nowPerfMs: number): PlayableHitEvent[] {
    const fired: PlayableHitEvent[] = [];
    while (
      this.leftCursor < this.chart.leftHitEvents.length &&
      this.chart.leftHitEvents[this.leftCursor].timeMs <= songTimeMs
    ) {
      const res = this.handleHandInput('left', nowPerfMs);
      if (res.event) fired.push(res.event);
    }
    while (
      this.rightCursor < this.chart.rightHitEvents.length &&
      this.chart.rightHitEvents[this.rightCursor].timeMs <= songTimeMs
    ) {
      const res = this.handleHandInput('right', nowPerfMs);
      if (res.event) fired.push(res.event);
    }
    return fired;
  }

  private recomputeLiveBpm(): void {
    if (this.recentTaps.length < 2) return;
    const first = this.recentTaps[0];
    const last = this.recentTaps[this.recentTaps.length - 1];
    const dtMs = last.perfMs - first.perfMs;
    const dTicks = last.tick - first.tick;
    if (dtMs > 80 && dTicks > 0) {
      const beats = dTicks / this.chart.ppq;
      const bpm = (beats * 60_000) / dtMs;
      this.liveBpm = Math.max(24, Math.min(280, Math.round(bpm)));
    }
  }

  public getFrontierTick(): number {
    const nextL = this.getNextEvent('left');
    const nextR = this.getNextEvent('right');
    if (nextL && nextR) return Math.min(nextL.tick, nextR.tick);
    if (nextL) return nextL.tick;
    if (nextR) return nextR.tick;
    return this.chart.totalTicks;
  }

  public getStats(nowPerfMs = performance.now()): FreePlayStats {
    const nextL = this.getNextEvent('left');
    const nextR = this.getNextEvent('right');
    const leftTotal = this.chart.leftHitEvents.length;
    const rightTotal = this.chart.rightHitEvents.length;

    const lastL =
      this.leftCursor > 0 ? this.chart.leftHitEvents[this.leftCursor - 1] : null;
    const lastR =
      this.rightCursor > 0 ? this.chart.rightHitEvents[this.rightCursor - 1] : null;

    const leftMeasure = (nextL?.measureIndex ?? lastL?.measureIndex ?? 0) + 1;
    const rightMeasure = (nextR?.measureIndex ?? lastR?.measureIndex ?? 0) + 1;

    let syncGuidance: FreeSyncGuidance = 'done';
    let handLeadBeats = 0;

    if (nextL && nextR) {
      const diffTicks = nextR.tick - nextL.tick;
      handLeadBeats = Number((diffTicks / this.chart.ppq).toFixed(2));
      if (Math.abs(diffTicks) <= 16) {
        syncGuidance = 'together';
      } else if (nextL.tick < nextR.tick) {
        syncGuidance = 'left-first';
      } else {
        syncGuidance = 'right-first';
      }
    } else if (nextL) {
      syncGuidance = 'left-first';
      handLeadBeats = Number(((this.chart.totalTicks - nextL.tick) / this.chart.ppq).toFixed(2));
    } else if (nextR) {
      syncGuidance = 'right-first';
      handLeadBeats = -Number(((this.chart.totalTicks - nextR.tick) / this.chart.ppq).toFixed(2));
    }

    const elapsedMs =
      this.firstTapPerfMs !== null
        ? Math.max(0, (this.isFinished() && this.lastTapPerfMs ? this.lastTapPerfMs : nowPerfMs) - this.firstTapPerfMs)
        : 0;

    const frontierTick = this.getFrontierTick();
    const avgBpm =
      elapsedMs > 1200 && frontierTick > 0
        ? Math.max(24, Math.min(280, Math.round(((frontierTick / this.chart.ppq) * 60_000) / elapsedMs)))
        : Math.round(this.chart.initialBpm);

    return {
      leftCursor: this.leftCursor,
      rightCursor: this.rightCursor,
      leftTotal,
      rightTotal,
      leftMeasure,
      rightMeasure,
      totalHitsPlayed: this.totalHitsPlayed,
      totalNotesSounded: this.totalNotesSounded,
      simultaneousHits: this.simultaneousHits,
      liveBpm: this.liveBpm > 0 ? this.liveBpm : Math.round(this.chart.initialBpm),
      avgBpm,
      elapsedMs,
      syncGuidance,
      handLeadBeats,
      isFinished: this.isFinished(),
    };
  }
}
