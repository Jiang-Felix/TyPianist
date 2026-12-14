import { useEffect, useRef } from 'react';
import {
  Feather,
  Link2,
  Music,
  Play,
  RotateCcw,
  Sparkles,
  SplitSquareVertical,
  Timer,
} from 'lucide-react';
import { getKeySignatureName } from '../../core/chart/pitch';
import type { CompiledChart } from '../../core/chart/types';
import type { ControllerHudSnapshot } from '../../core/game/gameController';
import { KEYBOARD_VISUAL_ROWS } from '../../core/game/keyZones';
import type { GameSettings } from '../../core/game/types';
import { StageViewportRenderer } from '../../notation/stageRenderer';

interface ScoreStageProps {
  compiled: CompiledChart;
  hud: ControllerHudSnapshot;
  settings: GameSettings;
  onRendererReady: (renderer: StageViewportRenderer | null) => void;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onStart: () => void;
  onTogglePlayPause: () => void;
  onRestart: () => void;
  onStartAutoPlay: () => void;
  onStopToReady: () => void;
}

const WATERFALL_SPEED_PRESETS = [0.7, 1.0, 1.3, 1.6, 2.0];

function WaterfallMiniIcon({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="3" height="8" rx="1.2" fill="currentColor" opacity="0.72" />
      <rect x="6.5" y="5" width="3" height="9" rx="1.2" fill="currentColor" />
      <rect x="11" y="1.5" width="3" height="6.5" rx="1.2" fill="currentColor" opacity="0.85" />
    </svg>
  );
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function ScoreStage({
  compiled,
  hud,
  settings,
  onRendererReady,
  onUpdateSettings,
  onStart,
  onTogglePlayPause,
  onRestart,
  onStartAutoPlay,
  onStopToReady,
}: ScoreStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<StageViewportRenderer | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const renderer = new StageViewportRenderer(canvas);
    rendererRef.current = renderer;

    const handleResize = () => {
      const rect = container.getBoundingClientRect();
      renderer.resize(rect.width, rect.height);
    };
    handleResize();
    onRendererReady(renderer);

    const observer = new ResizeObserver(handleResize);
    observer.observe(container);

    return () => {
      observer.disconnect();
      rendererRef.current = null;
      onRendererReady(null);
    };
  }, [onRendererReady]);

  const { chart } = compiled;
  const keySig = chart.timing.keySignatures[0] ?? { fifths: 0, mode: 'major' as const };
  const timeSig = chart.timing.timeSignatures[0] ?? { numerator: 4, denominator: 4 };

  const isFree = settings.playMode === 'free';
  const isWaterfall = settings.notationMode === 'waterfall';

  return (
    <section
      className="score-stage"
      ref={containerRef}
      aria-label={isWaterfall ? '88 键同步瀑布流演奏区' : '标准大谱表演奏区'}
    >
      {/* 100% Unobstructed Music Canvas (all transport & view controls live cleanly in TopBar) */}
      <canvas ref={canvasRef} className="score-canvas" />

      {/* Ready Screen Overlay */}
      {hud.phase === 'ready' ? (
        <div className="stage-overlay">
          <div className="stage-card">
            <div className="stage-card-header">
              <div>
                <h1 className="stage-card-title">{chart.metadata.title}</h1>
                <p className="stage-card-sub">
                  {chart.metadata.subtitle
                    ? `${chart.metadata.subtitle} · ${chart.metadata.composer}`
                    : chart.metadata.composer}
                </p>
              </div>
              <span
                className="meta-chip"
                style={{
                  borderColor: 'var(--gold-border)',
                  color: 'var(--gold-strong)',
                  background: 'var(--gold-soft)',
                }}
              >
                {'★'.repeat(chart.metadata.difficulty)}
                {'☆'.repeat(5 - chart.metadata.difficulty)}
              </span>
            </div>

            <div className="stage-meta-chips tabular">
              <span className="meta-chip">
                {getKeySignatureName(keySig.fifths, keySig.mode)}
              </span>
              <span className="meta-chip">
                {timeSig.numerator}/{timeSig.denominator} 拍
              </span>
              <span className="meta-chip">♩ = {Math.round(compiled.initialBpm)}</span>
              <span className="meta-chip">{compiled.measures.length} 小节</span>
              <span className="meta-chip">{compiled.hitEvents.length} 节奏点</span>
              <span className="meta-chip">{formatDuration(compiled.totalDurationMs)}</span>
            </div>

            {/* Dual Play Mode Interactive Cards */}
            <div className="mode-card-grid">
              <button
                type="button"
                className={`mode-card ${!isFree ? 'selected' : ''}`}
                onClick={() => onUpdateSettings({ playMode: 'standard' })}
              >
                <div className="mode-card-head">
                  <Timer size={15} strokeWidth={1.85} />
                  <strong>标准演奏</strong>
                </div>
                <span>固定时间轴扫谱 · 亚毫秒精准节奏判定与评级</span>
              </button>

              <button
                type="button"
                className={`mode-card ${isFree ? 'selected free' : ''}`}
                onClick={() => onUpdateSettings({ playMode: 'free' })}
              >
                <div className="mode-card-head">
                  <Feather size={15} strokeWidth={1.85} />
                  <strong>自由演奏</strong>
                </div>
                <span>无时间轴无漏音 · 左右手独立推进，自由呼吸 Rubato</span>
              </button>
            </div>

            {/* Peer Notation Mode Banner: 五线谱 vs 瀑布流 (+ Note Speed presets when Waterfall) */}
            <div className="notation-banner">
              <div className="notation-banner-row">
                <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>看谱视觉模式：</span>
                <div className="segmented" style={{ padding: 2 }}>
                  <button
                    type="button"
                    className={`segmented-btn ${!isWaterfall ? 'active' : ''}`}
                    style={{ height: 26, fontSize: 11.5 }}
                    onClick={() => onUpdateSettings({ notationMode: 'staff' })}
                  >
                    <Music size={12.5} strokeWidth={1.8} />
                    <span>五线谱大谱表</span>
                  </button>
                  <button
                    type="button"
                    className={`segmented-btn ${isWaterfall ? 'active waterfall-active' : ''}`}
                    style={{ height: 26, fontSize: 11.5 }}
                    onClick={() => onUpdateSettings({ notationMode: 'waterfall' })}
                  >
                    <WaterfallMiniIcon size={12.5} />
                    <span>瀑布流（88 键对齐）</span>
                  </button>
                </div>
              </div>

              {isWaterfall ? (
                <div className="notation-banner-row" style={{ marginTop: 6 }}>
                  <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    瀑布流流速（可随时调）：
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    {WATERFALL_SPEED_PRESETS.map((spd) => {
                      const active = Math.abs(settings.waterfallSpeed - spd) < 0.05;
                      return (
                        <button
                          key={spd}
                          type="button"
                          className={`speed-preset-chip tabular ${active ? 'active' : ''}`}
                          onClick={() => onUpdateSettings({ waterfallSpeed: spd })}
                        >
                          {spd.toFixed(1)}×
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>

            {isFree ? (
              <div className="free-scroll-banner">
                <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  {isWaterfall ? '自由模式瀑布流推进：' : '自由演奏滚谱方式：'}
                </span>
                <div className="segmented" style={{ padding: 2 }}>
                  <button
                    type="button"
                    className={`segmented-btn ${settings.freeScrollMode === 'independent' ? 'active' : ''}`}
                    style={{ height: 26, fontSize: 11.5 }}
                    onClick={() => onUpdateSettings({ freeScrollMode: 'independent' })}
                  >
                    <SplitSquareVertical size={12.5} strokeWidth={1.75} />
                    <span>{isWaterfall ? '左右手独立推进' : '高低音独立滚动'}</span>
                  </button>
                  <button
                    type="button"
                    className={`segmented-btn ${settings.freeScrollMode === 'synced' ? 'active' : ''}`}
                    style={{ height: 26, fontSize: 11.5 }}
                    onClick={() => onUpdateSettings({ freeScrollMode: 'synced' })}
                  >
                    <Link2 size={12.5} strokeWidth={1.75} />
                    <span>{isWaterfall ? '双手同步推进' : '大谱表同步滚动'}</span>
                  </button>
                </div>
              </div>
            ) : null}

            {settings.showKeyboardHints ? (
              <div className="split-diagram">
                <div className="split-side left">
                  <div className="split-side-title">
                    <span>左手低音声部 · 任意左半区键</span>
                    <span className="tabular" style={{ opacity: 0.8 }}>
                      {compiled.leftHitEvents.length} 击
                    </span>
                  </div>
                  <div className="keycap-grid">
                    {KEYBOARD_VISUAL_ROWS.map((row, rIdx) => (
                      <div key={rIdx} className="keycap-row">
                        {row.left.map((k) => (
                          <span key={k.code} className="keycap">
                            {k.label}
                          </span>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
                <div className="split-side right">
                  <div className="split-side-title">
                    <span>右手高音声部 · 任意右半区键</span>
                    <span className="tabular" style={{ opacity: 0.8 }}>
                      {compiled.rightHitEvents.length} 击
                    </span>
                  </div>
                  <div className="keycap-grid">
                    {KEYBOARD_VISUAL_ROWS.map((row, rIdx) => (
                      <div key={rIdx} className="keycap-row">
                        {row.right.map((k) => (
                          <span key={k.code} className="keycap">
                            {k.label}
                          </span>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}

            <div className="stage-actions">
              <button type="button" className="secondary-btn" onClick={onStartAutoPlay}>
                <Sparkles size={15} strokeWidth={1.75} style={{ color: 'var(--gold-accent)' }} />
                <span>自动演奏欣赏</span>
              </button>
              <button type="button" className="primary-btn" onClick={onStart}>
                <Play size={16} strokeWidth={2.2} fill="currentColor" style={{ marginLeft: 1 }} />
                <span>{isFree ? '开始自由演奏 (Space)' : '开始标准演奏 (Space)'}</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Paused Overlay */}
      {hud.phase === 'paused' ? (
        <div className="stage-overlay">
          <div className="stage-card" style={{ maxWidth: 420, textAlign: 'center', gap: 14 }}>
            <div>
              <h2 className="stage-card-title" style={{ fontSize: 24 }}>
                {isFree ? '自由演奏已暂停' : '标准演奏已暂停'}
              </h2>
              <p className="stage-card-sub tabular" style={{ marginTop: 6 }}>
                {isFree
                  ? `左手 ${hud.freeStats.leftCursor}/${hud.freeStats.leftTotal} · 右手 ${hud.freeStats.rightCursor}/${hud.freeStats.rightTotal}`
                  : `第 ${hud.currentMeasure} / ${hud.totalMeasures} 小节 · 准确率 ${hud.stats.accuracy.toFixed(1)}%`}
              </p>
            </div>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginTop: 4 }}>
              <button type="button" className="secondary-btn" onClick={onStopToReady}>
                返回封面
              </button>
              <button type="button" className="secondary-btn" onClick={onRestart}>
                <RotateCcw size={14} strokeWidth={1.75} />
                <span>重新开始</span>
              </button>
              <button type="button" className="primary-btn" onClick={onTogglePlayPause}>
                <Play size={15} strokeWidth={2.2} fill="currentColor" />
                <span>继续演奏</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
