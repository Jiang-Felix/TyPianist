import {
  AlignCenterHorizontal,
  BookOpen,
  Feather,
  Library,
  Link2,
  Minus,
  Moon,
  Music,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ScrollText,
  SlidersHorizontal,
  Sparkles,
  SplitSquareVertical,
  Sun,
  Timer,
} from 'lucide-react';
import type { TyPianistChart } from '../../core/chart/types';
import type { ControllerHudSnapshot } from '../../core/game/gameController';
import type { GameSettings } from '../../core/game/types';

interface TopBarProps {
  chart: TyPianistChart;
  chartCount: number;
  hud: ControllerHudSnapshot;
  settings: GameSettings;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onTogglePlayPause: () => void;
  onRestart: () => void;
  onSyncFreeHands: () => void;
  onOpenLibrary: () => void;
  onOpenSettings: () => void;
}

function WaterfallBarsIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="3" height="8" rx="1.2" fill="currentColor" opacity="0.72" />
      <rect x="6.5" y="5" width="3" height="9" rx="1.2" fill="currentColor" />
      <rect x="11" y="1.5" width="3" height="6.5" rx="1.2" fill="currentColor" opacity="0.85" />
    </svg>
  );
}

export function TopBar({
  chart,
  chartCount,
  hud,
  settings,
  onUpdateSettings,
  onTogglePlayPause,
  onRestart,
  onSyncFreeHands,
  onOpenLibrary,
  onOpenSettings,
}: TopBarProps) {
  const isFree = settings.playMode === 'free';
  const isWaterfall = settings.notationMode === 'waterfall';
  const isPlaying = hud.phase === 'playing' || hud.phase === 'countdown';
  const canTransport = hud.phase !== 'ready';
  const handsOutOfSync = isFree && isPlaying && Math.abs(hud.freeStats.handLeadBeats) >= 0.5;
  const formattedScore = String(hud.stats.score).padStart(7, '0');
  const formattedAcc = hud.stats.accuracy.toFixed(2) + '%';

  const adjustWaterfallSpeed = (delta: number) => {
    const next = Math.max(0.5, Math.min(2.5, Math.round((settings.waterfallSpeed + delta) * 10) / 10));
    onUpdateSettings({ waterfallSpeed: next });
  };

  return (
    <header className="top-bar">
      {/* Brand + Piece Switcher + Play Mode Toggle */}
      <div className="top-bar-left">
        <div className="brand-mark" aria-label="TyPianist">
          <div className="brand-emblem">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="2" y="4" width="5.5" height="16" rx="1.2" fill="#F4F1EA" />
              <rect x="9.25" y="4" width="5.5" height="16" rx="1.2" fill="#F4F1EA" />
              <rect x="16.5" y="4" width="5.5" height="16" rx="1.2" fill="#F4F1EA" />
              <rect x="6" y="4" width="4" height="10" rx="1" fill="#5698FF" />
              <rect x="14" y="4" width="4" height="10" rx="1" fill="#E4B15E" />
            </svg>
          </div>
          <div className="brand-name">
            Ty<span>Pianist</span>
          </div>
        </div>

        <div className="top-divider" />

        <button
          type="button"
          className="piece-pill"
          onClick={onOpenLibrary}
          title="打开曲库与 UGC / MIDI 工作台"
        >
          <Library
            size={15}
            strokeWidth={1.75}
            style={{ color: 'var(--gold-accent)', flexShrink: 0 }}
          />
          <div className="piece-pill-meta">
            <span className="piece-pill-title">{chart.metadata.title}</span>
            <span className="piece-pill-sub tabular">
              {chart.metadata.composer} · ♩={hud.currentBpm}
            </span>
          </div>
        </button>

        {/* Dual Play Mode Switcher: 标准演奏 / 自由演奏 */}
        <div className="segmented mode-segmented" role="group" aria-label="演奏模式切换">
          <button
            type="button"
            className={`segmented-btn ${!isFree ? 'active' : ''}`}
            onClick={() => onUpdateSettings({ playMode: 'standard' })}
            title="标准演奏：固定时间轴扫谱与精准节奏判定"
          >
            <Timer size={13.5} strokeWidth={1.85} />
            <span>标准演奏</span>
          </button>
          <button
            type="button"
            className={`segmented-btn ${isFree ? 'active free-active' : ''}`}
            onClick={() => onUpdateSettings({ playMode: 'free' })}
            title="自由演奏：无时间轴与漏音，左右手独立按序推进，自由掌控呼吸与节奏"
          >
            <Feather size={13.5} strokeWidth={1.85} />
            <span>自由演奏</span>
          </button>
        </div>
      </div>

      {/* Center Transport Controls (Consolidated out of canvas!) + Concert Telemetry */}
      <div className="top-bar-center" aria-live="off">
        <div className="transport-cluster" role="group" aria-label="演奏播放控制">
          <button
            type="button"
            className={`icon-btn transport-btn ${isPlaying ? 'active' : ''}`}
            onClick={onTogglePlayPause}
            title={isPlaying ? '暂停演奏 (Esc)' : hud.phase === 'paused' ? '继续演奏 (Space)' : '开始演奏 (Space)'}
            aria-label={isPlaying ? '暂停' : '开始/继续'}
          >
            {isPlaying ? (
              <Pause size={14} strokeWidth={2} />
            ) : (
              <Play size={14} strokeWidth={2.2} fill="currentColor" style={{ marginLeft: 1 }} />
            )}
          </button>
          <button
            type="button"
            className="icon-btn transport-btn"
            onClick={onRestart}
            disabled={!canTransport}
            title="重新开始本曲"
            aria-label="重来"
          >
            <RotateCcw size={14} strokeWidth={1.85} />
          </button>
          {handsOutOfSync ? (
            <button
              type="button"
              className="icon-btn transport-sync-btn"
              onClick={onSyncFreeHands}
              title="将落后一手对齐至领先一手当前小节位置"
            >
              <AlignCenterHorizontal size={13.5} strokeWidth={1.9} />
              <span className="btn-label-compact">对齐</span>
            </button>
          ) : null}
        </div>

        <div className="top-divider" />

        {!isFree ? (
          <>
            <div className="hud-stat">
              <span className="hud-stat-label">SCORE</span>
              <span className="hud-stat-value score tabular">{formattedScore}</span>
            </div>
            <div className="hud-stat">
              <span className="hud-stat-label">
                ACCURACY
                {hud.stats.judgedEvents > 0 && hud.stats.isAllPerfect ? (
                  <span style={{ color: 'var(--judge-perfect)', marginLeft: 4 }}>· AP</span>
                ) : hud.stats.judgedEvents > 0 && hud.stats.isFullCombo ? (
                  <span style={{ color: 'var(--judge-great)', marginLeft: 4 }}>· FC</span>
                ) : null}
              </span>
              <span className="hud-stat-value tabular">{formattedAcc}</span>
            </div>
            <div className="hud-stat">
              <span className="hud-stat-label">COMBO</span>
              <span className="hud-stat-value combo tabular">
                {hud.stats.combo}
                {hud.stats.maxCombo > 0 && hud.stats.combo === 0 ? (
                  <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 4 }}>
                    /{hud.stats.maxCombo}
                  </span>
                ) : null}
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="hud-stat">
              <span className="hud-stat-label" style={{ color: 'var(--sapphire-strong)' }}>
                左手 BASS
              </span>
              <span className="hud-stat-value combo tabular">
                {hud.freeStats.leftCursor}
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  /{hud.freeStats.leftTotal}
                </span>
              </span>
            </div>
            <div className="hud-stat">
              <span className="hud-stat-label">RUBATO BPM</span>
              <span className="hud-stat-value score tabular">♩ {hud.freeStats.liveBpm}</span>
            </div>
            <div className="hud-stat">
              <span className="hud-stat-label" style={{ color: 'var(--gold-strong)' }}>
                右手 TREBLE
              </span>
              <span className="hud-stat-value score tabular">
                {hud.freeStats.rightCursor}
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  /{hud.freeStats.rightTotal}
                </span>
              </span>
            </div>
          </>
        )}
      </div>

      {/* Right Toolbar */}
      <div className="top-bar-right">
        {/* Peer Notation Mode Switcher: 五线谱 / 瀑布流 */}
        <div className="segmented notation-segmented" role="group" aria-label="看谱模式切换">
          <button
            type="button"
            className={`segmented-btn ${!isWaterfall ? 'active' : ''}`}
            onClick={() => onUpdateSettings({ notationMode: 'staff' })}
            title="五线谱模式：高精度标准大谱表矢量排版"
          >
            <Music size={13.5} strokeWidth={1.8} />
            <span>五线谱</span>
          </button>
          <button
            type="button"
            className={`segmented-btn ${isWaterfall ? 'active waterfall-active' : ''}`}
            onClick={() => onUpdateSettings({ notationMode: 'waterfall' })}
            title="瀑布流模式：88 键精准对齐发光音条下落（演奏中亦可随时切换）"
          >
            <WaterfallBarsIcon size={13.5} />
            <span>瀑布流</span>
          </button>
        </div>

        {/* Context-Aware View / Scroll / Speed Sub-Control */}
        {isFree ? (
          <div
            className="segmented sub-view-segmented"
            role="group"
            aria-label={isWaterfall ? '自由模式瀑布流推进方式' : '自由演奏滚谱方式'}
          >
            <button
              type="button"
              className={`segmented-btn ${settings.freeScrollMode === 'independent' ? 'active' : ''}`}
              onClick={() => onUpdateSettings({ freeScrollMode: 'independent' })}
              title={
                isWaterfall
                  ? '左右手瀑布流各自独立步进推进，各自待触音条悬停判定线'
                  : '高音谱表与低音谱表各自独立滚动，互不干扰'
              }
            >
              <SplitSquareVertical size={13.5} strokeWidth={1.75} />
              <span>{isWaterfall ? '独立推进' : '独立滚动'}</span>
            </button>
            <button
              type="button"
              className={`segmented-btn ${settings.freeScrollMode === 'synced' ? 'active' : ''}`}
              onClick={() => onUpdateSettings({ freeScrollMode: 'synced' })}
              title={
                isWaterfall
                  ? '双手瀑布流按统一乐句时间同步推进'
                  : '大谱表同步滚动，双色聚光高亮各自待触发音符'
              }
            >
              <Link2 size={13.5} strokeWidth={1.75} />
              <span>{isWaterfall ? '同步推进' : '同步滚动'}</span>
            </button>
          </div>
        ) : isWaterfall ? (
          <div
            className="speed-stepper sub-view-segmented"
            role="group"
            aria-label="瀑布流下落流速调节"
            title="调节瀑布流下落流速 (0.5x – 2.5x)"
          >
            <button
              type="button"
              className="speed-step-btn"
              onClick={() => adjustWaterfallSpeed(-0.1)}
              disabled={settings.waterfallSpeed <= 0.5}
              aria-label="减慢瀑布流流速"
            >
              <Minus size={12} strokeWidth={2.2} />
            </button>
            <span className="speed-value tabular">
              {settings.waterfallSpeed.toFixed(1)}×
            </span>
            <button
              type="button"
              className="speed-step-btn"
              onClick={() => adjustWaterfallSpeed(0.1)}
              disabled={settings.waterfallSpeed >= 2.5}
              aria-label="加快瀑布流流速"
            >
              <Plus size={12} strokeWidth={2.2} />
            </button>
          </div>
        ) : (
          <div className="segmented sub-view-segmented" role="group" aria-label="乐谱视图模式">
            <button
              type="button"
              className={`segmented-btn ${settings.scoreViewMode === 'flow' ? 'active' : ''}`}
              onClick={() => onUpdateSettings({ scoreViewMode: 'flow' })}
              title="连续卷轴大谱表（恒定视角、零视线跳跃）"
            >
              <ScrollText size={13.5} strokeWidth={1.75} />
              <span>卷轴</span>
            </button>
            <button
              type="button"
              className={`segmented-btn ${settings.scoreViewMode === 'sheet' ? 'active' : ''}`}
              onClick={() => onUpdateSettings({ scoreViewMode: 'sheet' })}
              title="经典双行乐谱扫谱（整行对齐与羽化翻页）"
            >
              <BookOpen size={13.5} strokeWidth={1.75} />
              <span>纸谱</span>
            </button>
          </div>
        )}

        {/* Theme Toggle */}
        <button
          type="button"
          className="icon-btn"
          onClick={() =>
            onUpdateSettings({
              scoreTheme: settings.scoreTheme === 'ivory' ? 'midnight' : 'ivory',
            })
          }
          title={
            settings.scoreTheme === 'ivory'
              ? '切换深邃午夜音乐厅主题'
              : '切换暖调象牙白纸张主题'
          }
          aria-label="切换全局主题"
        >
          {settings.scoreTheme === 'ivory' ? (
            <Moon size={15} strokeWidth={1.75} />
          ) : (
            <Sun size={15} strokeWidth={1.75} />
          )}
        </button>

        {/* Auto-Play Toggle */}
        <button
          type="button"
          className={`icon-btn ${settings.autoPlay ? 'active' : ''}`}
          onClick={() => onUpdateSettings({ autoPlay: !settings.autoPlay })}
          title={settings.autoPlay ? '正在自动演奏欣赏（点击关闭）' : '开启自动演奏欣赏模式'}
        >
          <Sparkles size={15} strokeWidth={1.75} />
          <span className="btn-label-compact">自动</span>
        </button>

        {/* Library & UGC Studio */}
        <button
          type="button"
          className="icon-btn"
          onClick={onOpenLibrary}
          title="曲库管理、谱面导入导出与 MIDI 转换"
        >
          <Library size={15} strokeWidth={1.75} />
          <span className="tabular btn-label-compact">曲库 ({chartCount})</span>
        </button>

        {/* Settings & Diagnostics Drawer */}
        <button
          type="button"
          className="icon-btn"
          onClick={onOpenSettings}
          title="音频混响、流速设置、演奏诊断与实验数据导出"
          aria-label="设置与诊断"
        >
          <SlidersHorizontal size={15} strokeWidth={1.75} />
        </button>
      </div>
    </header>
  );
}
