import { AcousticMetronome } from '../../audio/metronome';
import { ConcertPianoEngine } from '../../audio/pianoEngine';
import { PianoKeyboardRenderer } from '../../notation/pianoKeyboardRenderer';
import { StageViewportRenderer } from '../../notation/stageRenderer';
import { compileChart } from '../chart/compiler';
import type { CompiledChart, Hand, PlayableHitEvent, TyPianistChart } from '../chart/types';
import {
  buildUserStudySessionRecord,
  type UserStudySessionRecord,
} from '../study/studyExporter';
import { FreePlayEngine } from './freePlayEngine';
import { JudgeEngine } from './judgeEngine';
import {
  DEFAULT_GAME_SETTINGS,
  type FreePlayStats,
  type GamePhase,
  type GameSettings,
  type HitJudgmentRecord,
  type LiveGameStats,
  type PlayMode,
} from './types';

export interface HandPulseEvent {
  hand: Hand;
  keyLabel: string;
  judgment: HitJudgmentRecord['judgment'] | 'empty' | 'free';
  deltaMs: number | null;
  timestamp: number;
}

export interface ControllerHudSnapshot {
  playMode: PlayMode;
  phase: GamePhase;
  stats: LiveGameStats;
  freeStats: FreePlayStats;
  currentMeasure: number;
  totalMeasures: number;
  progress: number; // 0..1
  currentTimeMs: number;
  totalDurationMs: number;
  currentBpm: number;
  countdownBeat: number;
}

export interface ControllerCallbacks {
  onHudUpdate: (snapshot: ControllerHudSnapshot) => void;
  onHandPulse: (pulse: HandPulseEvent) => void;
  onFinished: (
    finalStats: LiveGameStats,
    isAutoPlayRun: boolean,
    playMode: PlayMode,
    freeStats: FreePlayStats,
    studyRecord: UserStudySessionRecord,
  ) => void;
}

const JUDGMENT_KEY_FLARE: Record<HitJudgmentRecord['judgment'], string> = {
  perfect: '#FCD34D',
  great: '#34D399',
  good: '#F59E0B',
  miss: '#EF4444',
};

/**
 * Coordinates the audio-anchored game clock (Standard Mode), independent dual-hand
 * rubato pointers (Free Mode), instant keyboard triggers, Web Audio piano playback,
 * and 60/120fps Canvas renderers without React frame overhead.
 */
export class TyPianistController {
  public readonly piano = new ConcertPianoEngine();
  private readonly metronome = new AcousticMetronome();

  private scoreRenderer: StageViewportRenderer | null = null;
  private keyboardRenderer: PianoKeyboardRenderer | null = null;

  private compiled: CompiledChart;
  private judge: JudgeEngine;
  private freeEngine: FreePlayEngine;
  private settings: GameSettings;
  private callbacks: ControllerCallbacks;

  private phase: GamePhase = 'ready';
  private songTimeMs = 0;
  private anchorClockSec = 0;
  private anchorSongMs = 0;
  private rafId: number | null = null;
  private lastFramePerfMs = 0;
  private lastHudPushMs = 0;
  private lastMetronomeBeatIndex = -999;
  private autoPlayUsedInRun = false;
  private freeFinishTimer: number | null = null;

  constructor(
    initialChart: TyPianistChart,
    initialSettings: GameSettings,
    callbacks: ControllerCallbacks,
  ) {
    this.compiled = compileChart(initialChart);
    this.judge = new JudgeEngine(this.compiled);
    this.freeEngine = new FreePlayEngine(this.compiled);
    this.settings = { ...DEFAULT_GAME_SETTINGS, ...initialSettings };
    this.callbacks = callbacks;

    this.piano.setVolume(this.settings.masterVolume);
    this.piano.applyReverbPreset(this.settings.reverbPreset, this.settings.reverbWet);
  }

  public getCompiledChart(): CompiledChart {
    return this.compiled;
  }

  public getPhase(): GamePhase {
    return this.phase;
  }

  public getSettings(): GameSettings {
    return this.settings;
  }

  public getStudySessionRecord(): UserStudySessionRecord {
    return buildUserStudySessionRecord({
      chart: this.compiled.chart,
      settings: this.settings,
      playMode: this.settings.playMode,
      isAutoPlayRun: this.autoPlayUsedInRun,
      stats: this.judge.getStats(),
      freeStats: this.freeEngine.getStats(),
      noteLogs: this.judge.getStudyLogs(),
      freeLogs: this.freeEngine.getStudyLogs(),
    });
  }

  public attachRenderers(
    scoreRenderer: StageViewportRenderer | null,
    keyboardRenderer: PianoKeyboardRenderer | null,
  ): void {
    this.scoreRenderer = scoreRenderer;
    this.keyboardRenderer = keyboardRenderer;

    if (this.scoreRenderer) {
      this.scoreRenderer.setChart(this.compiled);
    }
    if (this.keyboardRenderer) {
      this.keyboardRenderer.setActiveRange(this.compiled.minMidi, this.compiled.maxMidi);
    }
    this.startRenderLoop();
    this.pushHudSnapshot(true);
  }

  public detach(): void {
    this.clearFreeFinishTimer();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.piano.releaseAll(0.05);
    this.scoreRenderer = null;
    this.keyboardRenderer = null;
  }

  private clearFreeFinishTimer(): void {
    if (this.freeFinishTimer !== null) {
      window.clearTimeout(this.freeFinishTimer);
      this.freeFinishTimer = null;
    }
  }

  public loadChart(chart: TyPianistChart): void {
    this.clearFreeFinishTimer();
    this.piano.releaseAll(0.06);
    this.compiled = compileChart(chart);
    this.judge = new JudgeEngine(this.compiled);
    this.freeEngine = new FreePlayEngine(this.compiled);
    this.phase = 'ready';
    this.songTimeMs = 0;
    this.autoPlayUsedInRun = false;
    this.lastMetronomeBeatIndex = -999;

    this.scoreRenderer?.setChart(this.compiled);
    this.keyboardRenderer?.setActiveRange(this.compiled.minMidi, this.compiled.maxMidi);
    this.keyboardRenderer?.releaseAll();
    this.pushHudSnapshot(true);
  }

  public updateSettings(next: GameSettings): void {
    const prevRate = this.settings.playbackRate;
    const prevMode = this.settings.playMode;
    this.settings = { ...next };

    this.piano.setVolume(next.masterVolume);
    this.piano.applyReverbPreset(next.reverbPreset, next.reverbWet);

    if (prevMode !== next.playMode) {
      this.stopToReady();
      return;
    }

    if (next.autoPlay && (this.phase === 'playing' || this.phase === 'countdown')) {
      this.autoPlayUsedInRun = true;
      if (this.settings.playMode === 'free') {
        const frontierMs = this.compiled.tickToMs(this.freeEngine.getFrontierTick());
        this.songTimeMs = Math.max(0, frontierMs - 10);
        this.anchorSongMs = this.songTimeMs;
        this.anchorClockSec = this.getHighResClockSec();
      }
    }

    if (
      Math.abs(prevRate - next.playbackRate) > 0.001 &&
      (this.phase === 'playing' || this.phase === 'countdown')
    ) {
      const nowSong = this.computeCurrentSongMs(prevRate);
      this.songTimeMs = nowSong;
      this.anchorSongMs = nowSong;
      this.anchorClockSec = this.getHighResClockSec();
    }

    this.pushHudSnapshot(true);
  }

  private getHighResClockSec(): number {
    return this.piano.audioContext
      ? this.piano.audioContext.currentTime
      : performance.now() / 1000;
  }

  private computeCurrentSongMs(rate = this.settings.playbackRate): number {
    if (this.phase !== 'playing' && this.phase !== 'countdown') {
      return this.songTimeMs;
    }
    const elapsedSec = Math.max(0, this.getHighResClockSec() - this.anchorClockSec);
    return this.anchorSongMs + elapsedSec * 1000 * rate;
  }

  public async start(fromBeginning = true): Promise<void> {
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    this.clearFreeFinishTimer();
    await this.piano.ensureReady();

    if (fromBeginning || this.phase === 'ready' || this.phase === 'finished') {
      this.piano.releaseAll(0.05);
      this.judge.reset();
      this.freeEngine.reset();
      this.scoreRenderer?.resetCamera();
      this.keyboardRenderer?.releaseAll();
      this.autoPlayUsedInRun = this.settings.autoPlay;

      if (this.settings.playMode === 'free') {
        // Free Play enters active state immediately — no countdown lock blocking rubato start!
        this.songTimeMs = 0;
        this.phase = 'playing';
      } else if (this.settings.countInEnabled && this.compiled.countInDurationMs > 0) {
        this.songTimeMs = -this.compiled.countInDurationMs;
        this.phase = 'countdown';
      } else {
        this.songTimeMs = -180;
        this.phase = 'playing';
      }
      this.lastMetronomeBeatIndex = -999;
    } else if (this.phase === 'paused') {
      this.phase =
        this.settings.playMode === 'standard' && this.songTimeMs < 0 ? 'countdown' : 'playing';
    }

    this.anchorSongMs = this.songTimeMs;
    this.anchorClockSec = this.getHighResClockSec();
    this.pushHudSnapshot(true);
  }

  public pause(): void {
    if (this.phase !== 'playing' && this.phase !== 'countdown') return;
    this.clearFreeFinishTimer();
    this.songTimeMs = this.computeCurrentSongMs();
    this.phase = 'paused';
    this.piano.releaseAll(0.1);
    this.keyboardRenderer?.releaseAll();
    this.pushHudSnapshot(true);
  }

  public async togglePlayPause(): Promise<void> {
    if (this.phase === 'playing' || this.phase === 'countdown') {
      this.pause();
    } else if (this.phase === 'paused') {
      await this.start(false);
    } else {
      await this.start(true);
    }
  }

  public async restart(): Promise<void> {
    await this.start(true);
  }

  public stopToReady(): void {
    this.clearFreeFinishTimer();
    this.piano.releaseAll(0.08);
    this.judge.reset();
    this.freeEngine.reset();
    this.songTimeMs = 0;
    this.phase = 'ready';
    this.scoreRenderer?.resetCamera();
    this.keyboardRenderer?.releaseAll();
    this.pushHudSnapshot(true);
  }

  public syncFreeHands(): void {
    if (this.settings.playMode !== 'free') return;
    this.freeEngine.syncLaggingHand();
    this.pushHudSnapshot(true);
  }

  public seekToFraction(fraction: number): void {
    this.clearFreeFinishTimer();
    const clamped = Math.max(0, Math.min(0.995, fraction));
    const targetMs = clamped * this.compiled.totalDurationMs;
    const targetTick = this.compiled.msToTick(targetMs);

    this.piano.releaseAll(0.05);
    this.keyboardRenderer?.releaseAll();
    this.judge.seekTo(targetMs);
    this.freeEngine.seekToTick(targetTick);
    if (this.settings.playMode === 'free') {
      this.scoreRenderer?.resetCamera();
    }

    this.songTimeMs = targetMs;
    this.anchorSongMs = targetMs;
    this.anchorClockSec = this.getHighResClockSec();
    this.lastMetronomeBeatIndex = -999;
    if (this.phase === 'finished') {
      this.phase = this.settings.playMode === 'free' ? 'playing' : 'paused';
    }
    this.pushHudSnapshot(true);
  }

  public auditionChord(midis: number[], rollStepSec = 0.042): void {
    void this.piano.ensureReady().then(() => {
      midis.forEach((midi, idx) => {
        const hand: Hand = midi >= 60 ? 'right' : 'left';
        const delaySec = idx * rollStepSec;
        this.piano.playNote({
          midi,
          velocity: 0.68 + (idx === midis.length - 1 ? 0.1 : 0),
          durationSec: 2.2,
          delaySec,
          articulation: 'arpeggio',
        });
        window.setTimeout(() => {
          this.keyboardRenderer?.triggerKey(
            midi,
            hand,
            0.72,
            1500,
            hand === 'left' ? '#5EA2FF' : '#F4B858',
          );
        }, Math.round(delaySec * 1000));
      });
    });
  }

  public auditionKey(midi: number): void {
    void this.piano.ensureReady().then(() => {
      const hand: Hand = midi >= 60 ? 'right' : 'left';
      this.piano.playNote({
        midi,
        velocity: 0.72,
        durationSec: 1.15,
        articulation: 'normal',
      });
      this.keyboardRenderer?.triggerKey(
        midi,
        hand,
        0.72,
        420,
        hand === 'left' ? '#5EA2FF' : '#F4B858',
      );
    });
  }

  /**
   * Instant keyboard/pad input handler (called synchronously on keydown for sub-ms response!).
   */
  public triggerHand(hand: Hand, keyLabel: string): void {
    if (this.phase !== 'playing' && this.phase !== 'countdown') return;
    if (this.settings.autoPlay) return;

    // FREE PLAY MODE: immediately advance and perform this hand's next note/chord!
    if (this.settings.playMode === 'free') {
      const res = this.freeEngine.handleHandInput(hand, performance.now());
      if (res.triggered && res.event) {
        this.scoreRenderer?.triggerFreeHitEffect(res.event);
        this.performEventAudioAndKeys(res.event, 'perfect', true);

        this.callbacks.onHandPulse({
          hand,
          keyLabel,
          judgment: 'free',
          deltaMs: null,
          timestamp: performance.now(),
        });

        if (res.justCompletedAll) {
          this.scheduleFreeCompletion();
        }
        this.pushHudSnapshot(true);
      } else {
        // This hand already finished its part
        this.callbacks.onHandPulse({
          hand,
          keyLabel,
          judgment: 'empty',
          deltaMs: null,
          timestamp: performance.now(),
        });
      }
      return;
    }

    // STANDARD MODE: precision rhythm timing judgment
    const exactSongMs = this.computeCurrentSongMs() + this.settings.audioOffsetMs;

    if (this.phase === 'countdown' && exactSongMs < -220) {
      this.callbacks.onHandPulse({
        hand,
        keyLabel,
        judgment: 'empty',
        deltaMs: null,
        timestamp: performance.now(),
      });
      return;
    }

    const res = this.judge.handleHandInput(hand, exactSongMs, this.settings.playbackRate);
    if (res.type === 'judged' && res.record) {
      const rec = res.record;
      this.scoreRenderer?.triggerHitEffect(rec);

      if (rec.judgment !== 'miss') {
        this.performEventAudioAndKeys(rec.event, rec.judgment, false);
      } else {
        for (const cn of rec.event.notes) {
          this.keyboardRenderer?.flashMissedKey(cn.note.midi);
        }
      }

      this.callbacks.onHandPulse({
        hand,
        keyLabel,
        judgment: rec.judgment,
        deltaMs: rec.deltaMs,
        timestamp: performance.now(),
      });
      this.pushHudSnapshot(true);
    } else {
      this.piano.playSoftKeyTap();
      this.callbacks.onHandPulse({
        hand,
        keyLabel,
        judgment: 'empty',
        deltaMs: null,
        timestamp: performance.now(),
      });
    }
  }

  private scheduleFreeCompletion(): void {
    this.clearFreeFinishTimer();
    this.freeFinishTimer = window.setTimeout(() => {
      this.freeFinishTimer = null;
      if (this.phase === 'playing' && this.settings.playMode === 'free' && this.freeEngine.isFinished()) {
        this.phase = 'finished';
        this.pushHudSnapshot(true);
        this.callbacks.onFinished(
          this.judge.getStats(),
          this.autoPlayUsedInRun,
          'free',
          this.freeEngine.getStats(),
          this.getStudySessionRecord(),
        );
      }
    }, 1350);
  }

  private performEventAudioAndKeys(
    event: PlayableHitEvent,
    judgment: HitJudgmentRecord['judgment'],
    isFreeMode: boolean,
  ): void {
    const rate = isFreeMode ? 1.0 : Math.max(0.25, this.settings.playbackRate);
    const flareColor = isFreeMode
      ? event.hand === 'left'
        ? '#5EA2FF'
        : '#F4B858'
      : JUDGMENT_KEY_FLARE[judgment];

    // 1. Automatically cascade any grace notes (acciaccatura / turns) leading smoothly into the main chord!
    const graceStepMs = event.graceNotes.length > 2 ? 32 : 38;
    const mainDelayFromGraceMs = event.graceNotes.length * graceStepMs;

    event.graceNotes.forEach((gn, gIdx) => {
      const gDelayMs = gIdx * graceStepMs;
      const gVel = Math.max(0.18, gn.note.velocity * 0.84);
      const gDurMs = Math.max(115, Math.min(260, (gn.soundEndMs - gn.startMs) / rate));

      this.piano.playNote({
        midi: gn.note.midi,
        velocity: gVel,
        durationSec: gDurMs / 1000,
        delaySec: gDelayMs / 1000,
        articulation: 'legato',
        pedaled: gn.isPedaled,
      });

      const triggerGraceKey = () => {
        this.keyboardRenderer?.triggerKey(
          gn.note.midi,
          event.hand,
          gVel,
          Math.min(340, gDurMs),
          flareColor,
        );
      };
      if (gDelayMs > 4) window.setTimeout(triggerGraceKey, gDelayMs);
      else triggerGraceKey();
    });

    // 2. Perform all main notes in the chord with authored velocity, articulation, roll & pedal resonance
    for (const cn of event.notes) {
      const rollMs = mainDelayFromGraceMs + (cn.note.rollOffsetMs ?? 0) / rate;
      const baseDurMs = (cn.soundEndMs - cn.startMs) / rate;
      // In Free Mode, give non-staccato notes slightly fuller lyrical breathing tail so rubato pauses sing!
      const freeSustainBoost =
        isFreeMode && cn.note.articulation !== 'staccato' ? 1.22 : 1.0;
      const acousticDurMs = Math.max(135, baseDurMs * freeSustainBoost);

      this.piano.playNote({
        midi: cn.note.midi,
        velocity: cn.note.velocity,
        durationSec: acousticDurMs / 1000,
        delaySec: rollMs / 1000,
        articulation: cn.note.articulation,
        pedaled: cn.isPedaled,
      });

      const triggerVisual = () => {
        this.keyboardRenderer?.triggerKey(
          cn.note.midi,
          event.hand,
          cn.note.velocity,
          Math.min(2800, acousticDurMs),
          flareColor,
        );
      };

      if (rollMs > 4) {
        window.setTimeout(triggerVisual, rollMs);
      } else {
        triggerVisual();
      }
    }
  }

  private startRenderLoop(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.lastFramePerfMs = performance.now();

    const loop = (nowPerf: number) => {
      const dtSec = (nowPerf - this.lastFramePerfMs) / 1000;
      this.lastFramePerfMs = nowPerf;
      this.tickFrame(nowPerf, dtSec);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  private tickFrame(nowPerf: number, dtSec: number): void {
    let countdownBeat = 0;
    let countdownProgress = 0;
    const isFree = this.settings.playMode === 'free';

    if (this.phase === 'countdown' || this.phase === 'playing') {
      if (isFree) {
        // In Free Mode, advance automatically only if Auto-Play Demo is turned on!
        if (this.settings.autoPlay) {
          this.songTimeMs = this.computeCurrentSongMs();
          const fired = this.freeEngine.stepAutoPlay(this.songTimeMs, nowPerf);
          if (fired.length > 0) {
            for (const ev of fired) {
              this.scoreRenderer?.triggerFreeHitEffect(ev);
              this.performEventAudioAndKeys(ev, 'perfect', true);
              this.callbacks.onHandPulse({
                hand: ev.hand,
                keyLabel: ev.hand === 'left' ? 'LH' : 'RH',
                judgment: 'free',
                deltaMs: null,
                timestamp: nowPerf,
              });
            }
            if (this.freeEngine.isFinished()) {
              this.scheduleFreeCompletion();
            }
            this.pushHudSnapshot(true);
          }
        }
      } else {
        // STANDARD MODE timeline tick
        this.songTimeMs = this.computeCurrentSongMs();

        if (this.phase === 'countdown') {
          const beatMs = 60_000 / this.compiled.initialBpm;
          const remainingMs = Math.max(0, -this.songTimeMs);
          countdownBeat = Math.ceil(remainingMs / beatMs);
          countdownProgress = 1 - (remainingMs % beatMs) / beatMs;

          const countIndex = Math.floor(this.songTimeMs / beatMs);
          if (countIndex !== this.lastMetronomeBeatIndex && this.songTimeMs < -15) {
            this.lastMetronomeBeatIndex = countIndex;
            if (this.piano.audioContext) {
              const countTotal = Math.round(this.compiled.countInDurationMs / beatMs);
              const isDownbeat = countdownBeat === countTotal;
              this.metronome.playClick(
                this.piano.audioContext,
                isDownbeat,
                this.settings.masterVolume * 0.45,
              );
            }
          }

          if (this.songTimeMs >= 0) {
            this.phase = 'playing';
            this.lastMetronomeBeatIndex = -1;
            this.pushHudSnapshot(true);
          }
        }

        if (this.phase === 'playing') {
          if (this.settings.metronomeEnabled && this.piano.audioContext && this.songTimeMs >= 0) {
            const curTick = this.compiled.msToTick(this.songTimeMs);
            const beatIdx = Math.floor(curTick / this.compiled.ppq);
            if (beatIdx !== this.lastMetronomeBeatIndex && beatIdx >= 0) {
              this.lastMetronomeBeatIndex = beatIdx;
              const curMeasure =
                this.compiled.measures.find(
                  (m) => curTick >= m.startTick && curTick < m.endTick,
                ) ?? this.compiled.measures[0];
              const beatInBar = Math.floor((curTick - curMeasure.startTick) / this.compiled.ppq);
              this.metronome.playClick(
                this.piano.audioContext,
                beatInBar === 0,
                this.settings.masterVolume * 0.34,
              );
            }
          }

          if (this.settings.autoPlay) {
            const autoRecords = this.judge.stepAutoPlay(this.songTimeMs);
            if (autoRecords.length > 0) {
              for (const rec of autoRecords) {
                this.scoreRenderer?.triggerHitEffect(rec);
                this.performEventAudioAndKeys(rec.event, 'perfect', false);
                this.callbacks.onHandPulse({
                  hand: rec.hand,
                  keyLabel: rec.hand === 'left' ? 'LH' : 'RH',
                  judgment: 'perfect',
                  deltaMs: 0,
                  timestamp: nowPerf,
                });
              }
              this.pushHudSnapshot(true);
            }
          } else {
            const missed = this.judge.sweepMisses(
              this.songTimeMs + this.settings.audioOffsetMs,
              this.settings.playbackRate,
            );
            if (missed.length > 0) {
              for (const rec of missed) {
                this.scoreRenderer?.triggerHitEffect(rec);
                for (const cn of rec.event.notes) {
                  this.keyboardRenderer?.flashMissedKey(cn.note.midi);
                }
              }
              this.pushHudSnapshot(true);
            }
          }

          if (this.songTimeMs >= this.compiled.totalDurationMs + 350) {
            this.phase = 'finished';
            this.pushHudSnapshot(true);
            this.callbacks.onFinished(
              this.judge.getStats(),
              this.autoPlayUsedInRun,
              'standard',
              this.freeEngine.getStats(nowPerf),
              this.getStudySessionRecord(),
            );
          }
        }
      }
    }

    // Update 88-key keyboard preview glows
    if (this.keyboardRenderer) {
      const previews = new Map<number, { intensity: number; hand: Hand }>();

      if (isFree && (this.phase === 'playing' || this.phase === 'ready')) {
        // In Free Mode, continuously pulse the exact keys of the NEXT Left & Right chords!
        const breathe = 0.65 + 0.35 * Math.sin(nowPerf / 230);
        const nextL = this.freeEngine.getNextEvent('left');
        const nextR = this.freeEngine.getNextEvent('right');
        if (nextL) {
          for (const midi of nextL.midis) {
            previews.set(midi, { intensity: breathe, hand: 'left' });
          }
        }
        if (nextR) {
          for (const midi of nextR.midis) {
            previews.set(midi, { intensity: breathe, hand: 'right' });
          }
        }
      } else if (
        this.settings.showKeyPreview &&
        (this.phase === 'playing' || this.phase === 'countdown')
      ) {
        const lookaheadMs = 260 * this.settings.playbackRate;
        for (const ev of this.compiled.hitEvents) {
          const until = ev.timeMs - this.songTimeMs;
          if (until < -20) continue;
          if (until > lookaheadMs) break;
          if (this.judge.getEventJudgment(ev.id)) continue;
          const intensity = Math.max(0, 1 - until / lookaheadMs);
          for (const midi of ev.midis) {
            const existing = previews.get(midi);
            if (!existing || intensity > existing.intensity) {
              previews.set(midi, { intensity, hand: ev.hand });
            }
          }
        }
      }

      this.keyboardRenderer.setPreviewGlows(previews);
      this.keyboardRenderer.render(dtSec);
    }

    // Render Active Stage (Grand Staff or 88-Key Falling Notes Waterfall)
    if (this.scoreRenderer) {
      const freeStats = isFree ? this.freeEngine.getStats(nowPerf) : undefined;
      this.scoreRenderer.render({
        playMode: this.settings.playMode,
        notationMode: this.settings.notationMode,
        songTimeMs: this.songTimeMs,
        playbackRate: this.settings.playbackRate,
        waterfallSpeed: this.settings.waterfallSpeed,
        waterfallShowGrid: this.settings.waterfallShowGrid,
        combo: this.judge.getStats().combo,
        isCountdown: this.phase === 'countdown',
        countdownBeat,
        countdownProgress,
        viewMode: this.settings.scoreViewMode,
        theme: this.settings.scoreTheme,
        showHandColorsOnNotes: this.settings.showHandColorsOnNotes,
        judgments: this.judge.getAllJudgments(),
        freePlay:
          isFree && freeStats
            ? {
                scrollMode: this.settings.freeScrollMode,
                playedEventIds: this.freeEngine.getPlayedEventIds(),
                nextLeftEvent: this.freeEngine.getNextEvent('left'),
                nextRightEvent: this.freeEngine.getNextEvent('right'),
                syncGuidance: freeStats.syncGuidance,
                leftMeasure: freeStats.leftMeasure,
                rightMeasure: freeStats.rightMeasure,
                totalMeasures: this.compiled.measures.length,
                leftCursor: freeStats.leftCursor,
                leftTotal: freeStats.leftTotal,
                rightCursor: freeStats.rightCursor,
                rightTotal: freeStats.rightTotal,
              }
            : undefined,
      });
    }

    if (nowPerf - this.lastHudPushMs > 66) {
      this.pushHudSnapshot(false, countdownBeat);
      this.lastHudPushMs = nowPerf;
    }
  }

  private pushHudSnapshot(force: boolean, countdownBeat = 0): void {
    const isFree = this.settings.playMode === 'free';
    const freeStats = this.freeEngine.getStats();

    let currentMeasure = 1;
    let progress = 0;
    let currentTimeMs = Math.max(0, this.songTimeMs);
    const totalMs = Math.max(1, this.compiled.totalDurationMs);

    if (isFree) {
      const totalHits = Math.max(1, freeStats.leftTotal + freeStats.rightTotal);
      progress = Math.max(
        0,
        Math.min(1, (freeStats.leftCursor + freeStats.rightCursor) / totalHits),
      );
      currentMeasure = Math.min(freeStats.leftMeasure, freeStats.rightMeasure);
      currentTimeMs = freeStats.elapsedMs;
    } else {
      const curTick = this.compiled.msToTick(Math.max(0, this.songTimeMs));
      for (let i = 0; i < this.compiled.measures.length; i++) {
        const m = this.compiled.measures[i];
        if (curTick >= m.startTick && curTick < m.endTick) {
          currentMeasure = m.number;
          break;
        }
        if (i === this.compiled.measures.length - 1 && curTick >= m.startTick) {
          currentMeasure = m.number;
        }
      }
      progress = Math.max(0, Math.min(1, this.songTimeMs / totalMs));
    }

    if (force || this.phase === 'playing' || this.phase === 'countdown') {
      this.callbacks.onHudUpdate({
        playMode: this.settings.playMode,
        phase: this.phase,
        stats: this.judge.getStats(),
        freeStats,
        currentMeasure,
        totalMeasures: this.compiled.measures.length,
        progress,
        currentTimeMs,
        totalDurationMs: totalMs,
        currentBpm: isFree
          ? freeStats.liveBpm
          : Math.round(this.compiled.initialBpm * this.settings.playbackRate),
        countdownBeat,
      });
    }
  }
}
