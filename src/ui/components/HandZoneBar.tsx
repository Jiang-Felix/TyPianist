import { useEffect, useState } from 'react';
import type { Hand } from '../../core/chart/types';
import type { ControllerHudSnapshot, HandPulseEvent } from '../../core/game/gameController';

interface HandZoneBarProps {
  hud: ControllerHudSnapshot;
  leftPulse: HandPulseEvent | null;
  rightPulse: HandPulseEvent | null;
  onTriggerHand: (hand: Hand, label: string) => void;
  onSeek: (fraction: number) => void;
}

function formatTime(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function offsetColor(deltaMs: number): string {
  const abs = Math.abs(deltaMs);
  if (abs <= 48) return '#F5C260';
  if (abs <= 90) return '#34D399';
  return '#F59E0B';
}

export function HandZoneBar({
  hud,
  leftPulse,
  rightPulse,
  onTriggerHand,
  onSeek,
}: HandZoneBarProps) {
  const [leftLit, setLeftLit] = useState(false);
  const [rightLit, setRightLit] = useState(false);
  const isFree = hud.playMode === 'free';

  useEffect(() => {
    if (!leftPulse) return;
    setLeftLit(true);
    const t = window.setTimeout(() => setLeftLit(false), 125);
    return () => window.clearTimeout(t);
  }, [leftPulse]);

  useEffect(() => {
    if (!rightPulse) return;
    setRightLit(true);
    const t = window.setTimeout(() => setRightLit(false), 125);
    return () => window.clearTimeout(t);
  }, [rightPulse]);

  const handleScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = (e.clientX - rect.left) / Math.max(1, rect.width);
    onSeek(frac);
  };

  const syncCueLabel =
    hud.freeStats.syncGuidance === 'together'
      ? '◆ 双手齐奏'
      : hud.freeStats.syncGuidance === 'left-first'
        ? '← 下一步：左手先行'
        : hud.freeStats.syncGuidance === 'right-first'
          ? '下一步：右手先行 →'
          : '✓ 全曲完成';

  const syncCueColor =
    hud.freeStats.syncGuidance === 'left-first'
      ? 'var(--sapphire-strong)'
      : hud.freeStats.syncGuidance === 'right-first'
        ? 'var(--gold-strong)'
        : hud.freeStats.syncGuidance === 'done'
          ? 'var(--judge-great)'
          : 'var(--text-primary)';

  return (
    <div className="hand-bridge">
      {/* Left Hand Zone Telemetry Pad */}
      <button
        type="button"
        className={`hand-pad left ${leftLit ? 'pulsing' : ''}`}
        onPointerDown={(e) => {
          e.preventDefault();
          onTriggerHand('left', 'PAD-L');
        }}
        title="左半区键盘触发左手低音（也可直接点击）"
      >
        <div className="hand-pad-label">
          <span className="hand-dot left" />
          <span style={{ color: 'var(--sapphire-strong)' }}>左手 · BASS</span>
          {isFree ? (
            <span className="hand-hint-keys tabular">
              Bar {hud.freeStats.leftMeasure} · {hud.freeStats.leftCursor}/{hud.freeStats.leftTotal}
            </span>
          ) : (
            <span className="hand-hint-keys">Q–T / A–G / Z–B</span>
          )}
        </div>
        <span className="live-key-badge tabular">
          {leftPulse ? leftPulse.keyLabel : 'LH'}
        </span>
      </button>

      {/* Center Live Timing Error Bar (Standard) OR Rubato Sync Cue (Free) + Scrubber */}
      <div className="bridge-center">
        {!isFree ? (
          <div className="timing-meter" title="实时节奏偏差刻度（左早 Early · 中准 Perfect · 右晚 Late）">
            <div className="timing-track">
              <div className="timing-zone-perfect" />
              <div className="timing-center-tick" />
              {hud.stats.recentOffsetsMs.map((delta, idx) => {
                const clamped = Math.max(-140, Math.min(140, delta));
                const pct = 50 + (clamped / 140) * 48;
                const ageOpacity = 0.25 + ((idx + 1) / hud.stats.recentOffsetsMs.length) * 0.75;
                return (
                  <span
                    key={idx}
                    className="timing-hit-pip"
                    style={{
                      left: `${pct}%`,
                      background: offsetColor(delta),
                      opacity: ageOpacity,
                    }}
                  />
                );
              })}
            </div>
          </div>
        ) : (
          <div
            className="tabular"
            style={{
              height: 15,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
              fontSize: 11,
              fontWeight: 600,
              color: syncCueColor,
            }}
          >
            <span>{syncCueLabel}</span>
            {Math.abs(hud.freeStats.handLeadBeats) >= 0.25 ? (
              <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                ({hud.freeStats.handLeadBeats > 0 ? '右手领先' : '左手领先'}{' '}
                {Math.abs(hud.freeStats.handLeadBeats).toFixed(1)} 拍)
              </span>
            ) : null}
          </div>
        )}

        <div className="progress-row tabular">
          <span className="progress-label">
            Bar {hud.currentMeasure}/{hud.totalMeasures}
          </span>
          <div
            className="progress-scrubber"
            onClick={handleScrub}
            role="slider"
            aria-label="曲目进度条（点击可跳转小节）"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(hud.progress * 100)}
            tabIndex={0}
          >
            <div
              className="progress-fill"
              style={{ width: `${Math.min(100, Math.max(0, hud.progress * 100))}%` }}
            />
          </div>
          <span className="progress-label">
            {isFree
              ? `${Math.round(hud.progress * 100)}%`
              : `${formatTime(hud.currentTimeMs)} / ${formatTime(hud.totalDurationMs)}`}
          </span>
        </div>
      </div>

      {/* Right Hand Zone Telemetry Pad */}
      <button
        type="button"
        className={`hand-pad right ${rightLit ? 'pulsing' : ''}`}
        onPointerDown={(e) => {
          e.preventDefault();
          onTriggerHand('right', 'PAD-R');
        }}
        title="右半区键盘触发右手高音（也可直接点击）"
      >
        <span className="live-key-badge tabular">
          {rightPulse ? rightPulse.keyLabel : 'RH'}
        </span>
        <div className="hand-pad-label">
          {isFree ? (
            <span className="hand-hint-keys tabular">
              Bar {hud.freeStats.rightMeasure} · {hud.freeStats.rightCursor}/{hud.freeStats.rightTotal}
            </span>
          ) : (
            <span className="hand-hint-keys">Y–P / H–; / N–/</span>
          )}
          <span style={{ color: 'var(--gold-strong)' }}>右手 · TREBLE</span>
          <span className="hand-dot right" />
        </div>
      </button>
    </div>
  );
}
