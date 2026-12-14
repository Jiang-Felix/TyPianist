import { Download, Feather, Library, RotateCcw, Sparkles, Timer, X } from 'lucide-react';
import { exportChartToMidi } from '../../core/midi/exporter';
import type { FinishedRunInfo } from '../hooks/useTyPianist';
import { DiagnosticsPanel } from './DiagnosticsPanel';

interface ResultsModalProps {
  run: FinishedRunInfo | null;
  onReplay: () => void;
  onSwitchToStandard: () => void;
  onOpenLibrary: () => void;
  onClose: () => void;
}

function formatRecitalTime(ms: number): string {
  const sec = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function ResultsModal({
  run,
  onReplay,
  onSwitchToStandard,
  onOpenLibrary,
  onClose,
}: ResultsModalProps) {
  if (!run) return null;

  const { playMode, stats, freeStats, isAutoPlayRun, chart, studyRecord } = run;
  const isFree = playMode === 'free';

  const handleDownloadMidi = () => {
    const bytes = exportChartToMidi(chart);
    const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const url = URL.createObjectURL(new Blob([buf], { type: 'audio/midi' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${chart.metadata.title}.mid`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel results-panel"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="演奏结算与数据诊断报告"
      >
        <div className="modal-header">
          <div>
            <h2 className="modal-title">{chart.metadata.title}</h2>
            <p className="modal-subtitle">
              {isFree
                ? isAutoPlayRun
                  ? '自由演奏 · 自动演示完成'
                  : '自由演奏 · 独奏音乐会完成'
                : isAutoPlayRun
                  ? '标准演奏 · 自动演示完成（不计入个人最高分）'
                  : '标准演奏 · 音乐会结算与演奏诊断报告'}
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭报告">
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>

        <div className="modal-body">
          {isFree ? (
            <>
              <div className="grade-banner">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span
                      className="meta-chip"
                      style={{
                        color: 'var(--sapphire-strong)',
                        borderColor: 'var(--sapphire-border)',
                        background: 'var(--sapphire-soft)',
                      }}
                    >
                      <Feather size={12} /> 自由演奏 · RUBATO
                    </span>
                  </div>
                  <div className="tabular" style={{ fontSize: 28, fontWeight: 800 }}>
                    {freeStats.totalNotesSounded} 音符共鸣完成
                  </div>
                  <div className="tabular" style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                    演奏时长 <strong style={{ color: 'var(--text-primary)' }}>{formatRecitalTime(freeStats.elapsedMs)}</strong> ·
                    平均自由速度 <strong style={{ color: 'var(--gold-strong)' }}>♩ = {freeStats.avgBpm}</strong>
                  </div>
                </div>
                <div className="grade-letter" style={{ fontSize: 44 }}>
                  FIN
                </div>
              </div>

              <div className="stats-grid tabular">
                <div className="stat-tile">
                  <span className="stat-tile-label" style={{ color: 'var(--sapphire-strong)' }}>
                    左手击键
                  </span>
                  <span className="stat-tile-val">{freeStats.leftCursor}</span>
                </div>
                <div className="stat-tile">
                  <span className="stat-tile-label" style={{ color: 'var(--gold-strong)' }}>
                    右手击键
                  </span>
                  <span className="stat-tile-val">{freeStats.rightCursor}</span>
                </div>
                <div className="stat-tile">
                  <span className="stat-tile-label" style={{ color: 'var(--judge-great)' }}>
                    双手齐奏
                  </span>
                  <span className="stat-tile-val">{freeStats.simultaneousHits}</span>
                </div>
                <div className="stat-tile">
                  <span className="stat-tile-label">平均速度</span>
                  <span className="stat-tile-val">{freeStats.avgBpm}</span>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="grade-banner">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {isAutoPlayRun ? (
                      <span
                        className="meta-chip"
                        style={{ color: 'var(--gold-strong)', borderColor: 'var(--gold-border)' }}
                      >
                        <Sparkles size={12} /> AUTO DEMO
                      </span>
                    ) : stats.isAllPerfect ? (
                      <span
                        className="meta-chip"
                        style={{
                          color: 'var(--gold-strong)',
                          borderColor: 'var(--gold-border)',
                          background: 'var(--gold-soft)',
                        }}
                      >
                        ALL PERFECT
                      </span>
                    ) : stats.isFullCombo ? (
                      <span
                        className="meta-chip"
                        style={{ color: 'var(--judge-great)', borderColor: 'rgba(52,211,153,0.4)' }}
                      >
                        FULL COMBO
                      </span>
                    ) : null}
                  </div>
                  <div
                    className="tabular"
                    style={{ fontSize: 32, fontWeight: 800, letterSpacing: '0.03em' }}
                  >
                    {stats.score.toLocaleString()}
                  </div>
                  <div className="tabular" style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                    准确率{' '}
                    <strong style={{ color: 'var(--text-primary)' }}>
                      {stats.accuracy.toFixed(2)}%
                    </strong>{' '}
                    · 最大连击{' '}
                    <strong style={{ color: 'var(--sapphire-strong)' }}>{stats.maxCombo}</strong> /{' '}
                    {stats.totalEvents}
                  </div>
                </div>
                <div className="grade-letter">{stats.grade}</div>
              </div>

              <div className="stats-grid tabular">
                <div className="stat-tile">
                  <span className="stat-tile-label" style={{ color: 'var(--judge-perfect)' }}>
                    PERFECT
                  </span>
                  <span className="stat-tile-val">{stats.perfect}</span>
                </div>
                <div className="stat-tile">
                  <span className="stat-tile-label" style={{ color: 'var(--judge-great)' }}>
                    GREAT
                  </span>
                  <span className="stat-tile-val">{stats.great}</span>
                </div>
                <div className="stat-tile">
                  <span className="stat-tile-label" style={{ color: 'var(--judge-good)' }}>
                    GOOD
                  </span>
                  <span className="stat-tile-val">{stats.good}</span>
                </div>
                <div className="stat-tile">
                  <span className="stat-tile-label" style={{ color: 'var(--judge-miss)' }}>
                    MISS
                  </span>
                  <span className="stat-tile-val">{stats.miss}</span>
                </div>
              </div>
            </>
          )}

          {/* HCI Performance Diagnostics & User Study Export */}
          <DiagnosticsPanel
            playMode={playMode}
            stats={stats}
            freeStats={freeStats}
            studyRecord={studyRecord}
          />
        </div>

        <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="secondary-btn" onClick={handleDownloadMidi}>
              <Download size={14} strokeWidth={1.75} />
              <span>导出 MIDI</span>
            </button>
            <button
              type="button"
              className="secondary-btn"
              onClick={() => {
                onClose();
                onOpenLibrary();
              }}
            >
              <Library size={14} strokeWidth={1.75} />
              <span>切换曲目</span>
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {isFree ? (
              <button type="button" className="secondary-btn" onClick={onSwitchToStandard}>
                <Timer size={14} strokeWidth={1.75} />
                <span>挑战标准演奏</span>
              </button>
            ) : null}
            <button type="button" className="primary-btn" onClick={onReplay}>
              <RotateCcw size={15} strokeWidth={2} />
              <span>再来一遍</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
