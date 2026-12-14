import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Hand, TyPianistChart } from '../../core/chart/types';
import {
  type ControllerHudSnapshot,
  type HandPulseEvent,
  TyPianistController,
} from '../../core/game/gameController';
import { formatKeyCodeLabel, resolveHandForKeyCode } from '../../core/game/keyZones';
import type {
  FreePlayStats,
  GameSettings,
  HandStatsBreakdown,
  LiveGameStats,
  PlayMode,
} from '../../core/game/types';
import {
  type BestScoreRecord,
  loadBestScores,
  loadSettings,
  loadUgcCharts,
  saveBestScore,
  saveSettings,
  saveUgcCharts,
} from '../../core/storage/libraryStore';
import type { UserStudySessionRecord } from '../../core/study/studyExporter';
import { BUILTIN_CHARTS, getDefaultChart } from '../../library';
import type { PianoKeyboardRenderer } from '../../notation/pianoKeyboardRenderer';
import type { StageViewportRenderer } from '../../notation/stageRenderer';

export interface FinishedRunInfo {
  playMode: PlayMode;
  stats: LiveGameStats;
  freeStats: FreePlayStats;
  isAutoPlayRun: boolean;
  chart: TyPianistChart;
  studyRecord: UserStudySessionRecord;
}

const EMPTY_HAND_BREAKDOWN: HandStatsBreakdown = {
  totalEvents: 0,
  judgedEvents: 0,
  perfect: 0,
  great: 0,
  good: 0,
  miss: 0,
  accuracy: 100,
  combo: 0,
  maxCombo: 0,
  earlyCount: 0,
  lateCount: 0,
  meanOffsetMs: 0,
  stdDevMs: 0,
};

export function useTyPianist(modalOpen: boolean) {
  const [ugcCharts, setUgcCharts] = useState<TyPianistChart[]>(() => loadUgcCharts());
  const [activeChartId, setActiveChartId] = useState<string>(() => getDefaultChart().id);
  const [settings, setSettingsState] = useState<GameSettings>(() => loadSettings());
  const [bestScores, setBestScores] = useState<Record<string, BestScoreRecord>>(() =>
    loadBestScores(),
  );
  const [finishedRun, setFinishedRun] = useState<FinishedRunInfo | null>(null);

  const [hud, setHud] = useState<ControllerHudSnapshot>(() => ({
    playMode: settings.playMode,
    phase: 'ready',
    stats: {
      score: 0,
      maxScore: 1_000_000,
      accuracy: 100,
      combo: 0,
      maxCombo: 0,
      perfect: 0,
      great: 0,
      good: 0,
      miss: 0,
      totalEvents: 0,
      judgedEvents: 0,
      earlyCount: 0,
      lateCount: 0,
      meanOffsetMs: 0,
      stdDevMs: 0,
      recentOffsetsMs: [],
      allOffsetsMs: [],
      leftOffsetsMs: [],
      rightOffsetsMs: [],
      leftHand: { ...EMPTY_HAND_BREAKDOWN },
      rightHand: { ...EMPTY_HAND_BREAKDOWN },
      grade: 'S+',
      isFullCombo: false,
      isAllPerfect: false,
    },
    freeStats: {
      leftCursor: 0,
      rightCursor: 0,
      leftTotal: 0,
      rightTotal: 0,
      leftMeasure: 1,
      rightMeasure: 1,
      totalHitsPlayed: 0,
      totalNotesSounded: 0,
      simultaneousHits: 0,
      liveBpm: 102,
      avgBpm: 102,
      elapsedMs: 0,
      syncGuidance: 'together',
      handLeadBeats: 0,
      isFinished: false,
    },
    currentMeasure: 1,
    totalMeasures: 1,
    progress: 0,
    currentTimeMs: 0,
    totalDurationMs: 1,
    currentBpm: 102,
    countdownBeat: 0,
  }));

  const [leftPulse, setLeftPulse] = useState<HandPulseEvent | null>(null);
  const [rightPulse, setRightPulse] = useState<HandPulseEvent | null>(null);

  const allCharts = useMemo(() => [...BUILTIN_CHARTS, ...ugcCharts], [ugcCharts]);

  const activeChart = useMemo(
    () => allCharts.find((c) => c.id === activeChartId) ?? getDefaultChart(),
    [allCharts, activeChartId],
  );

  const activeChartRef = useRef(activeChart);
  activeChartRef.current = activeChart;

  const controllerRef = useRef<TyPianistController | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = new TyPianistController(activeChart, settings, {
      onHudUpdate: (snap) => setHud(snap),
      onHandPulse: (pulse) => {
        if (pulse.hand === 'left') setLeftPulse(pulse);
        else setRightPulse(pulse);
      },
      onFinished: (finalStats, isAutoPlayRun, playMode, freeStats, studyRecord) => {
        const current = activeChartRef.current;
        setFinishedRun({
          playMode,
          stats: finalStats,
          freeStats,
          isAutoPlayRun,
          chart: current,
          studyRecord,
        });
        if (playMode === 'standard' && !isAutoPlayRun) {
          const updated = saveBestScore(current.id, {
            score: finalStats.score,
            accuracy: finalStats.accuracy,
            grade: finalStats.grade,
            maxCombo: finalStats.maxCombo,
            isFullCombo: finalStats.isFullCombo,
            isAllPerfect: finalStats.isAllPerfect,
            achievedAt: new Date().toISOString(),
          });
          setBestScores(updated);
        }
      },
    });
  }

  const attachRenderers = useCallback(
    (score: StageViewportRenderer | null, keyboard: PianoKeyboardRenderer | null) => {
      controllerRef.current?.attachRenderers(score, keyboard);
    },
    [],
  );

  useEffect(() => {
    return () => {
      controllerRef.current?.detach();
    };
  }, []);

  const updateSettings = useCallback((patch: Partial<GameSettings>) => {
    setSettingsState((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      if (patch.playMode && patch.playMode !== prev.playMode) {
        setFinishedRun(null);
      }
      controllerRef.current?.updateSettings(next);
      return next;
    });
  }, []);

  const selectChart = useCallback((chart: TyPianistChart) => {
    setFinishedRun(null);
    setActiveChartId(chart.id);
    controllerRef.current?.loadChart(chart);
  }, []);

  const addUgcChart = useCallback((chart: TyPianistChart, autoSelect = true) => {
    setUgcCharts((prev) => {
      const filtered = prev.filter((c) => c.id !== chart.id);
      const next = [chart, ...filtered];
      saveUgcCharts(next);
      return next;
    });
    if (autoSelect) {
      setFinishedRun(null);
      setActiveChartId(chart.id);
      controllerRef.current?.loadChart(chart);
    }
  }, []);

  const deleteUgcChart = useCallback(
    (chartId: string) => {
      setUgcCharts((prev) => {
        const next = prev.filter((c) => c.id !== chartId);
        saveUgcCharts(next);
        return next;
      });
      if (activeChartId === chartId) {
        const fallback = getDefaultChart();
        setActiveChartId(fallback.id);
        controllerRef.current?.loadChart(fallback);
      }
    },
    [activeChartId],
  );

  const start = useCallback(() => {
    setFinishedRun(null);
    void controllerRef.current?.start(true);
  }, []);

  const togglePlayPause = useCallback(() => {
    setFinishedRun(null);
    void controllerRef.current?.togglePlayPause();
  }, []);

  const restart = useCallback(() => {
    setFinishedRun(null);
    void controllerRef.current?.restart();
  }, []);

  const stopToReady = useCallback(() => {
    setFinishedRun(null);
    controllerRef.current?.stopToReady();
  }, []);

  const syncFreeHands = useCallback(() => {
    controllerRef.current?.syncFreeHands();
  }, []);

  const seekToFraction = useCallback((frac: number) => {
    setFinishedRun(null);
    controllerRef.current?.seekToFraction(frac);
  }, []);

  const triggerHandPad = useCallback((hand: Hand, label = hand === 'left' ? 'LH' : 'RH') => {
    controllerRef.current?.triggerHand(hand, label);
  }, []);

  const auditionKey = useCallback((midi: number) => {
    controllerRef.current?.auditionKey(midi);
  }, []);

  const auditionChord = useCallback((midis: number[], rollStepSec?: number) => {
    controllerRef.current?.auditionChord(midis, rollStepSec);
  }, []);

  const getStudySessionRecord = useCallback((): UserStudySessionRecord => {
    return controllerRef.current!.getStudySessionRecord();
  }, []);

  // Global ultra-low-latency keyboard listener (layout-independent KeyboardEvent.code)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        modalOpen ||
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const ctrl = controllerRef.current;
      if (!ctrl) return;
      const phase = ctrl.getPhase();

      if (e.code === 'Escape') {
        if (phase === 'playing' || phase === 'countdown' || phase === 'paused') {
          e.preventDefault();
          void ctrl.togglePlayPause();
        }
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        if (e.repeat) return;
        if (phase === 'ready' || phase === 'paused' || phase === 'finished') {
          setFinishedRun(null);
          void ctrl.togglePlayPause();
        }
        return;
      }

      if (phase === 'playing' || phase === 'countdown') {
        const hand = resolveHandForKeyCode(e.code);
        if (hand) {
          e.preventDefault();
          if (e.repeat) return;
          ctrl.triggerHand(hand, formatKeyCodeLabel(e.code));
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, { passive: false });
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

  const compiledChart = controllerRef.current.getCompiledChart();

  return {
    allCharts,
    activeChart,
    compiledChart,
    settings,
    bestScores,
    hud,
    leftPulse,
    rightPulse,
    finishedRun,
    dismissFinished: () => setFinishedRun(null),
    attachRenderers,
    updateSettings,
    selectChart,
    addUgcChart,
    deleteUgcChart,
    start,
    togglePlayPause,
    restart,
    stopToReady,
    syncFreeHands,
    seekToFraction,
    triggerHandPad,
    auditionKey,
    auditionChord,
    getStudySessionRecord,
  };
}
