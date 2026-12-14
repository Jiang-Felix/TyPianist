import { useState } from 'react';
import { BarChart3, Check, FileJson, FileSpreadsheet } from 'lucide-react';
import type { FreePlayStats, LiveGameStats, PlayMode } from '../../core/game/types';
import {
  serializeStudyCsv,
  serializeStudyJson,
  type UserStudySessionRecord,
} from '../../core/study/studyExporter';

interface DiagnosticsPanelProps {
  playMode: PlayMode;
  stats: LiveGameStats;
  freeStats: FreePlayStats;
  studyRecord: UserStudySessionRecord;
  compact?: boolean;
}

interface HistogramBin {
  leftCount: number;
  rightCount: number;
  total: number;
  centerMs: number;
}

function buildSplitHistogram(leftOffsets: readonly number[], rightOffsets: readonly number[]): HistogramBin[] {
  const bins: HistogramBin[] = Array.from({ length: 19 }, (_, idx) => ({
    leftCount: 0,
    rightCount: 0,
    total: 0,
    centerMs: (idx - 9) * 15,
  }));

  const pushToBin = (offsets: readonly number[], isLeft: boolean) => {
    for (const ms of offsets) {
      const idx = Math.max(0, Math.min(18, Math.floor((ms + 142.5) / 15)));
      if (isLeft) bins[idx].leftCount++;
      else bins[idx].rightCount++;
      bins[idx].total++;
    }
  };

  pushToBin(leftOffsets, true);
  pushToBin(rightOffsets, false);
  return bins;
}

function triggerFileDownload(content: string, mimeType: string, filename: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeStudySlug(title: string): string {
  return title.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40) || 'session';
}

export function DiagnosticsPanel({
  playMode,
  stats,
  freeStats,
  studyRecord,
  compact = false,
}: DiagnosticsPanelProps) {
  const [exportedKind, setExportedKind] = useState<'json' | 'csv' | null>(null);

  const isFree = playMode === 'free';
  const bins = buildSplitHistogram(stats.leftOffsetsMs, stats.rightOffsetsMs);
  const maxBin = Math.max(1, ...bins.map((b) => b.total));
  const totalSampled = stats.allOffsetsMs.length;
  const onTimeCount = Math.max(0, totalSampled - stats.earlyCount - stats.lateCount);
  const earlyPct = totalSampled > 0 ? Math.round((stats.earlyCount / totalSampled) * 100) : 0;
  const latePct = totalSampled > 0 ? Math.round((stats.lateCount / totalSampled) * 100) : 0;
  const onTimePct = totalSampled > 0 ? Math.max(0, 100 - earlyPct - latePct) : 100;

  const handAsymmetry = Math.abs(stats.leftHand.accuracy - stats.rightHand.accuracy);
  const logCount = isFree ? studyRecord.freePlayEvents.length : studyRecord.events.length;

  const handleExport = (kind: 'json' | 'csv') => {
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const base = `TyPianist_Study_${safeStudySlug(studyRecord.piece.title)}_${stamp}`;
    if (kind === 'json') {
      triggerFileDownload(
        serializeStudyJson(studyRecord),
        'application/json;charset=utf-8',
        `${base}.json`,
      );
    } else {
      triggerFileDownload(
        serializeStudyCsv(studyRecord),
        'text/csv;charset=utf-8',
        `${base}.csv`,
      );
    }
    setExportedKind(kind);
    window.setTimeout(() => setExportedKind(null), 1800);
  };

  return (
    <div className={`diagnostics-panel ${compact ? 'compact' : ''}`}>
      {/* 1. Timing Offset Distribution Histogram (Standard Mode) OR Free Mode Bimanual Telemetry */}
      {!isFree ? (
        <>
          <div className="histogram-box tabular">
            <div className="diag-section-head">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <BarChart3 size={13.5} strokeWidth={1.85} style={{ color: 'var(--gold-accent)' }} />
                <span>时间偏移分布直方图（Early / Late）</span>
              </span>
              <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                均值 {stats.meanOffsetMs >= 0 ? '+' : ''}
                {stats.meanOffsetMs.toFixed(1)}ms · SD ±{stats.stdDevMs.toFixed(1)}ms
              </span>
            </div>

            {stats.judgedEvents === 0 ? (
              <div className="diag-empty">
                开始演奏后将实时记录每个音符的毫秒级敲击偏移，支持导出逐音符研究数据。
              </div>
            ) : (
              <>
                <div className="histogram-bars diag-histogram-bars">
                  <div className="histogram-zero-line" aria-hidden="true" />
                  {bins.map((bin, idx) => {
                    const totalPct = bin.total === 0 ? 4 : Math.max(12, (bin.total / maxBin) * 100);
                    const leftRatio = bin.total > 0 ? (bin.leftCount / bin.total) * 100 : 0;
                    const rightRatio = bin.total > 0 ? (bin.rightCount / bin.total) * 100 : 0;
                    return (
                      <div
                        key={idx}
                        className="histogram-bar-stack"
                        style={{ height: `${totalPct}%` }}
                        title={`${bin.centerMs >= 0 ? '+' : ''}${bin.centerMs}ms · 共 ${bin.total} 次（左手 ${bin.leftCount} / 右手 ${bin.rightCount}）`}
                      >
                        {bin.total === 0 ? (
                          <div className="histogram-bar-empty" />
                        ) : (
                          <>
                            {bin.rightCount > 0 ? (
                              <div
                                className="histogram-bar-seg right"
                                style={{ height: `${rightRatio}%` }}
                              />
                            ) : null}
                            {bin.leftCount > 0 ? (
                              <div
                                className="histogram-bar-seg left"
                                style={{ height: `${leftRatio}%` }}
                              />
                            ) : null}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="diag-axis-row">
                  <span>-135ms（偏早 {stats.earlyCount} · {earlyPct}%）</span>
                  <span>0ms（精准 {onTimeCount} · {onTimePct}%）</span>
                  <span>（偏晚 {stats.lateCount} · {latePct}%）+135ms</span>
                </div>
              </>
            )}
          </div>

          {/* 2. Left vs Right Hand Independent Accuracy & Combo Comparison */}
          <div className="hand-compare-box tabular">
            <div className="diag-section-head">
              <span>左右手独立协调诊断</span>
              <span className="diag-asymmetry-chip">
                协调差值 {handAsymmetry.toFixed(1)}%
              </span>
            </div>

            <div className="hand-compare-grid">
              {/* Left Hand Column */}
              <div className="hand-compare-card left">
                <div className="hand-compare-top">
                  <span style={{ color: 'var(--sapphire-strong)', fontWeight: 700 }}>
                    左手 · BASS
                  </span>
                  <strong className="hand-compare-acc">
                    {stats.leftHand.accuracy.toFixed(1)}%
                  </strong>
                </div>
                <div className="hand-bar-track">
                  <div
                    className="hand-bar-fill left"
                    style={{ width: `${Math.min(100, Math.max(0, stats.leftHand.accuracy))}%` }}
                  />
                </div>
                <div className="hand-compare-meta">
                  <span>最大连击 {stats.leftHand.maxCombo}/{stats.leftHand.totalEvents}</span>
                  <span>
                    均值 {stats.leftHand.meanOffsetMs >= 0 ? '+' : ''}
                    {stats.leftHand.meanOffsetMs.toFixed(1)}ms
                  </span>
                </div>
                <div className="hand-compare-counts">
                  <span>P {stats.leftHand.perfect}</span>
                  <span>Gr {stats.leftHand.great}</span>
                  <span>Go {stats.leftHand.good}</span>
                  <span>M {stats.leftHand.miss}</span>
                </div>
              </div>

              {/* Right Hand Column */}
              <div className="hand-compare-card right">
                <div className="hand-compare-top">
                  <span style={{ color: 'var(--gold-strong)', fontWeight: 700 }}>
                    右手 · TREBLE
                  </span>
                  <strong className="hand-compare-acc">
                    {stats.rightHand.accuracy.toFixed(1)}%
                  </strong>
                </div>
                <div className="hand-bar-track">
                  <div
                    className="hand-bar-fill right"
                    style={{ width: `${Math.min(100, Math.max(0, stats.rightHand.accuracy))}%` }}
                  />
                </div>
                <div className="hand-compare-meta">
                  <span>最大连击 {stats.rightHand.maxCombo}/{stats.rightHand.totalEvents}</span>
                  <span>
                    均值 {stats.rightHand.meanOffsetMs >= 0 ? '+' : ''}
                    {stats.rightHand.meanOffsetMs.toFixed(1)}ms
                  </span>
                </div>
                <div className="hand-compare-counts">
                  <span>P {stats.rightHand.perfect}</span>
                  <span>Gr {stats.rightHand.great}</span>
                  <span>Go {stats.rightHand.good}</span>
                  <span>M {stats.rightHand.miss}</span>
                </div>
              </div>
            </div>
          </div>
        </>
      ) : (
        <div className="hand-compare-box tabular">
          <div className="diag-section-head">
            <span>自由演奏双手节奏诊断</span>
            <span className="diag-asymmetry-chip">平均 ♩={freeStats.avgBpm}</span>
          </div>
          <div className="hand-compare-grid">
            <div className="hand-compare-card left">
              <div className="hand-compare-top">
                <span style={{ color: 'var(--sapphire-strong)', fontWeight: 700 }}>左手进度</span>
                <strong className="hand-compare-acc">
                  {freeStats.leftCursor}/{freeStats.leftTotal}
                </strong>
              </div>
              <div className="hand-bar-track">
                <div
                  className="hand-bar-fill left"
                  style={{
                    width: `${freeStats.leftTotal > 0 ? (freeStats.leftCursor / freeStats.leftTotal) * 100 : 0}%`,
                  }}
                />
              </div>
            </div>
            <div className="hand-compare-card right">
              <div className="hand-compare-top">
                <span style={{ color: 'var(--gold-strong)', fontWeight: 700 }}>右手进度</span>
                <strong className="hand-compare-acc">
                  {freeStats.rightCursor}/{freeStats.rightTotal}
                </strong>
              </div>
              <div className="hand-bar-track">
                <div
                  className="hand-bar-fill right"
                  style={{
                    width: `${freeStats.rightTotal > 0 ? (freeStats.rightCursor / freeStats.rightTotal) * 100 : 0}%`,
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. User Study Experiment Export Toolbar */}
      <div className="study-export-box">
        <div className="study-export-meta">
          <strong>User Study 实验数据导出</strong>
          <span className="tabular">
            含曲目/模式/左右手分项准确率与 {logCount} 条逐音符偏移记录
          </span>
        </div>
        <div className="study-export-actions">
          <button
            type="button"
            className="secondary-btn study-export-btn"
            onClick={() => handleExport('json')}
          >
            {exportedKind === 'json' ? (
              <>
                <Check size={13.5} strokeWidth={2.2} style={{ color: 'var(--judge-great)' }} />
                <span>已导出 JSON</span>
              </>
            ) : (
              <>
                <FileJson size={13.5} strokeWidth={1.75} />
                <span>导出 JSON</span>
              </>
            )}
          </button>
          <button
            type="button"
            className="secondary-btn study-export-btn"
            onClick={() => handleExport('csv')}
          >
            {exportedKind === 'csv' ? (
              <>
                <Check size={13.5} strokeWidth={2.2} style={{ color: 'var(--judge-great)' }} />
                <span>已导出 CSV</span>
              </>
            ) : (
              <>
                <FileSpreadsheet size={13.5} strokeWidth={1.75} />
                <span>导出 CSV</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
