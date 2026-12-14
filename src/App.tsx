import { useCallback, useRef, useState } from 'react';
import {
  loadOnboardingCompleted,
  saveOnboardingCompleted,
} from './core/storage/libraryStore';
import type { PianoKeyboardRenderer } from './notation/pianoKeyboardRenderer';
import type { StageViewportRenderer } from './notation/stageRenderer';
import { HandZoneBar } from './ui/components/HandZoneBar';
import { LibraryUgcModal } from './ui/components/LibraryUgcModal';
import { OnboardingOverlay } from './ui/components/OnboardingOverlay';
import { PianoDeck } from './ui/components/PianoDeck';
import { ResultsModal } from './ui/components/ResultsModal';
import { ScoreStage } from './ui/components/ScoreStage';
import { SettingsDrawer } from './ui/components/SettingsDrawer';
import { TopBar } from './ui/components/TopBar';
import { useTyPianist } from './ui/hooks/useTyPianist';

export function App() {
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(() => !loadOnboardingCompleted());

  const scoreRendererRef = useRef<StageViewportRenderer | null>(null);
  const keyboardRendererRef = useRef<PianoKeyboardRenderer | null>(null);

  const {
    allCharts,
    activeChart,
    compiledChart,
    settings,
    bestScores,
    hud,
    leftPulse,
    rightPulse,
    finishedRun,
    dismissFinished,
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
  } = useTyPianist(libraryOpen || settingsOpen || onboardingOpen);

  const syncRenderers = useCallback(() => {
    attachRenderers(scoreRendererRef.current, keyboardRendererRef.current);
  }, [attachRenderers]);

  const handleScoreRendererReady = useCallback(
    (renderer: StageViewportRenderer | null) => {
      scoreRendererRef.current = renderer;
      syncRenderers();
    },
    [syncRenderers],
  );

  const handleKeyboardRendererReady = useCallback(
    (renderer: PianoKeyboardRenderer | null) => {
      keyboardRendererRef.current = renderer;
      syncRenderers();
    },
    [syncRenderers],
  );

  const handleStartManual = useCallback(() => {
    if (settings.autoPlay) {
      updateSettings({ autoPlay: false });
    }
    start();
  }, [settings.autoPlay, updateSettings, start]);

  const handleStartAutoPlay = useCallback(() => {
    if (!settings.autoPlay) {
      updateSettings({ autoPlay: true });
    }
    start();
  }, [settings.autoPlay, updateSettings, start]);

  const handleTestChord = useCallback(() => {
    auditionChord([48, 55, 64, 67, 74, 79]);
  }, [auditionChord]);

  const handleSwitchToStandard = useCallback(() => {
    dismissFinished();
    updateSettings({ playMode: 'standard', autoPlay: false });
  }, [dismissFinished, updateSettings]);

  const handleCompleteOnboarding = useCallback(() => {
    saveOnboardingCompleted(true);
    setOnboardingOpen(false);
  }, []);

  const handleReplayOnboarding = useCallback(() => {
    setSettingsOpen(false);
    setOnboardingOpen(true);
  }, []);

  const isIvoryTheme = settings.scoreTheme === 'ivory';

  return (
    <div className={`app-shell ${isIvoryTheme ? 'theme-ivory' : ''}`}>
      <TopBar
        chart={activeChart}
        chartCount={allCharts.length}
        hud={hud}
        settings={settings}
        onUpdateSettings={updateSettings}
        onTogglePlayPause={togglePlayPause}
        onRestart={restart}
        onSyncFreeHands={syncFreeHands}
        onOpenLibrary={() => setLibraryOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {/* Unified Global Telemetry & Progress Sub-Bar (fixed position across BOTH Staff & Waterfall) */}
      <HandZoneBar
        hud={hud}
        leftPulse={leftPulse}
        rightPulse={rightPulse}
        onTriggerHand={triggerHandPad}
        onSeek={seekToFraction}
      />

      {/* 100% Unobstructed Stage Canvas sitting flush above the 88-key Concert Grand Piano */}
      <ScoreStage
        compiled={compiledChart}
        hud={hud}
        settings={settings}
        onRendererReady={handleScoreRendererReady}
        onUpdateSettings={updateSettings}
        onStart={handleStartManual}
        onTogglePlayPause={togglePlayPause}
        onRestart={restart}
        onStartAutoPlay={handleStartAutoPlay}
        onStopToReady={stopToReady}
      />

      <PianoDeck
        onRendererReady={handleKeyboardRendererReady}
        onAuditionKey={auditionKey}
      />

      <LibraryUgcModal
        open={libraryOpen}
        charts={allCharts}
        activeChart={activeChart}
        bestScores={bestScores}
        onSelectChart={selectChart}
        onAddUgcChart={addUgcChart}
        onDeleteUgcChart={deleteUgcChart}
        onClose={() => setLibraryOpen(false)}
      />

      <SettingsDrawer
        open={settingsOpen}
        settings={settings}
        hud={hud}
        getStudyRecord={getStudySessionRecord}
        onUpdate={updateSettings}
        onTestChord={handleTestChord}
        onReplayOnboarding={handleReplayOnboarding}
        onClose={() => setSettingsOpen(false)}
      />

      <ResultsModal
        run={finishedRun}
        onReplay={restart}
        onSwitchToStandard={handleSwitchToStandard}
        onOpenLibrary={() => setLibraryOpen(true)}
        onClose={dismissFinished}
      />

      <OnboardingOverlay
        open={onboardingOpen}
        onAuditionChord={auditionChord}
        onComplete={handleCompleteOnboarding}
      />
    </div>
  );
}

export default App;
