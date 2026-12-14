import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Download,
  FileAudio2,
  FileJson,
  Music2,
  Play,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { compileChart } from '../../core/chart/compiler';
import { getKeySignatureName, midiToNoteName } from '../../core/chart/pitch';
import type { TyPianistChart } from '../../core/chart/types';
import { serializeChartJson, validateChartJson } from '../../core/chart/validator';
import {
  convertMidiToChart,
  suggestMidiTrackAssignments,
  type TrackHandAssignment,
} from '../../core/midi/converter';
import { exportChartToMidi } from '../../core/midi/exporter';
import { parseMidiFile, type ParsedMidiFile } from '../../core/midi/parser';
import type { BestScoreRecord } from '../../core/storage/libraryStore';

interface LibraryUgcModalProps {
  open: boolean;
  charts: TyPianistChart[];
  activeChart: TyPianistChart;
  bestScores: Record<string, BestScoreRecord>;
  onSelectChart: (chart: TyPianistChart) => void;
  onAddUgcChart: (chart: TyPianistChart, autoSelect?: boolean) => void;
  onDeleteUgcChart: (chartId: string) => void;
  onClose: () => void;
}

type StudioTab = 'library' | 'midi' | 'json';

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeFileName(title: string): string {
  return title.replace(/[\\/:*?"<>|]/g, '_').trim() || 'typianist-chart';
}

export function LibraryUgcModal({
  open,
  charts,
  activeChart,
  bestScores,
  onSelectChart,
  onAddUgcChart,
  onDeleteUgcChart,
  onClose,
}: LibraryUgcModalProps) {
  const [tab, setTab] = useState<StudioTab>('library');
  const libraryListRef = useRef<HTMLDivElement | null>(null);
  const [hasMoreBelow, setHasMoreBelow] = useState(false);

  const checkLibraryScroll = useCallback(() => {
    const el = libraryListRef.current;
    if (!el) return;
    setHasMoreBelow(el.scrollHeight - el.scrollTop - el.clientHeight > 14);
  }, []);

  useEffect(() => {
    if (!open || tab !== 'library') return;
    const raf = requestAnimationFrame(checkLibraryScroll);
    return () => cancelAnimationFrame(raf);
  }, [open, tab, charts.length, checkLibraryScroll]);

  // MIDI Importer state
  const midiInputRef = useRef<HTMLInputElement | null>(null);
  const [midiDragging, setMidiDragging] = useState(false);
  const [parsedMidi, setParsedMidi] = useState<ParsedMidiFile | null>(null);
  const [midiFileName, setMidiFileName] = useState('');
  const [midiTitle, setMidiTitle] = useState('');
  const [midiComposer, setMidiComposer] = useState('');
  const [midiSplitMidi, setMidiSplitMidi] = useState(60);
  const [midiQuantize, setMidiQuantize] = useState<0 | 4 | 8 | 12>(4);
  const [midiImportPedals, setMidiImportPedals] = useState(true);
  const [trackAssignments, setTrackAssignments] = useState<Record<number, TrackHandAssignment>>({});
  const [midiError, setMidiError] = useState<string | null>(null);

  // JSON UGC Studio state
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const [jsonText, setJsonText] = useState('');
  const [jsonStatus, setJsonStatus] = useState<{
    type: 'error' | 'success';
    messages: string[];
  } | null>(null);

  const midiSuggestions = useMemo(
    () => (parsedMidi ? suggestMidiTrackAssignments(parsedMidi) : []),
    [parsedMidi],
  );

  const midiPreviewSummary = useMemo(() => {
    if (!parsedMidi) return null;
    try {
      const previewChart = convertMidiToChart(parsedMidi, {
        title: midiTitle || 'MIDI Preview',
        composer: midiComposer || 'MIDI Import',
        trackAssignments,
        splitMidi: midiSplitMidi,
        quantizeSubdivision: midiQuantize,
        importPedals: midiImportPedals,
      });
      const compiled = compileChart(previewChart);
      return {
        chart: previewChart,
        measures: compiled.measures.length,
        leftHits: compiled.leftHitEvents.length,
        rightHits: compiled.rightHitEvents.length,
        totalNotes: compiled.allNotes.length,
        bpm: Math.round(compiled.initialBpm),
        durationSec: Math.round(compiled.totalDurationMs / 1000),
      };
    } catch {
      return null;
    }
  }, [parsedMidi, midiTitle, midiComposer, trackAssignments, midiSplitMidi, midiQuantize, midiImportPedals]);

  if (!open) return null;

  const handleExportJson = (chart: TyPianistChart) => {
    const str = serializeChartJson(chart);
    downloadBlob(
      new Blob([str], { type: 'application/json;charset=utf-8' }),
      `${safeFileName(chart.metadata.title)}.typianist.json`,
    );
  };

  const handleExportMidi = (chart: TyPianistChart) => {
    const bytes = exportChartToMidi(chart);
    const arrayBuf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    downloadBlob(
      new Blob([arrayBuf], { type: 'audio/midi' }),
      `${safeFileName(chart.metadata.title)}.mid`,
    );
  };

  const loadMidiFile = async (file: File) => {
    setMidiError(null);
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseMidiFile(buf);
      const totalNotes = parsed.tracks.reduce((acc, t) => acc + t.notes.length, 0);
      if (totalNotes === 0) {
        setMidiError('未在该 MIDI 文件中检测到钢琴音符事件（已自动忽略打击乐通道 10）。');
        setParsedMidi(null);
        return;
      }
      const suggestions = suggestMidiTrackAssignments(parsed);
      const initialMap: Record<number, TrackHandAssignment> = {};
      for (const s of suggestions) initialMap[s.trackIndex] = s.suggestedAssignment;

      const baseTitle = file.name.replace(/\.(mid|midi)$/i, '');
      setParsedMidi(parsed);
      setMidiFileName(file.name);
      setMidiTitle(baseTitle);
      setMidiComposer('MIDI Import');
      setTrackAssignments(initialMap);
    } catch (err) {
      setMidiError(err instanceof Error ? err.message : 'MIDI 文件解析失败。');
      setParsedMidi(null);
    }
  };

  const handleConfirmMidiImport = () => {
    if (!midiPreviewSummary) return;
    if (midiPreviewSummary.totalNotes === 0) {
      setMidiError('当前音轨分配下音符数为 0，请至少为一个音轨指定左手、右手或自动分区。');
      return;
    }
    onAddUgcChart(midiPreviewSummary.chart, true);
    setParsedMidi(null);
    setMidiFileName('');
    onClose();
  };

  const handleJsonFileUpload = async (file: File) => {
    try {
      const text = await file.text();
      setJsonText(text);
      setJsonStatus(null);
    } catch {
      setJsonStatus({ type: 'error', messages: ['读取 JSON 文件失败。'] });
    }
  };

  const handleValidateAndImportJson = () => {
    if (!jsonText.trim()) {
      setJsonStatus({ type: 'error', messages: ['请先粘贴或导入 .typianist.json 谱面内容。'] });
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonText);
    } catch (err) {
      setJsonStatus({
        type: 'error',
        messages: [`JSON 语法解析失败：${err instanceof Error ? err.message : String(err)}`],
      });
      return;
    }

    const res = validateChartJson(parsed);
    if (!res.valid || !res.chart) {
      setJsonStatus({ type: 'error', messages: res.errors });
      return;
    }

    // Ensure UGC copy gets distinct id if colliding with built-in chart
    const imported: TyPianistChart = {
      ...res.chart,
      id:
        res.chart.metadata.source === 'builtin'
          ? `ugc-fork-${Date.now().toString(36)}`
          : res.chart.id,
      metadata: {
        ...res.chart.metadata,
        source: 'ugc',
      },
    };

    onAddUgcChart(imported, true);
    setJsonStatus({
      type: 'success',
      messages: [
        `已成功导入《${imported.metadata.title}》（共 ${imported.notes.length} 个音符）！`,
        ...res.warnings,
      ],
    });
    window.setTimeout(onClose, 380);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="曲库与 UGC 谱面工坊"
      >
        <div className="modal-header">
          <div>
            <h2 className="modal-title">曲库与 UGC / MIDI 谱面工坊</h2>
            <p className="modal-subtitle">
              标准化 TyPianistChart v1.0 格式 · 支持标准 MIDI 双向转换与自定义双手谱面导入导出
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭窗口">
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>

        <div className="modal-body">
          {/* Studio Navigation Tabs */}
          <div className="tab-bar" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'library'}
              className={`tab-btn ${tab === 'library' ? 'active' : ''}`}
              onClick={() => setTab('library')}
            >
              <Music2 size={15} strokeWidth={1.75} />
              <span>曲库列表 ({charts.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'midi'}
              className={`tab-btn ${tab === 'midi' ? 'active' : ''}`}
              onClick={() => setTab('midi')}
            >
              <FileAudio2 size={15} strokeWidth={1.75} />
              <span>MIDI 导入转换</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'json'}
              className={`tab-btn ${tab === 'json' ? 'active' : ''}`}
              onClick={() => setTab('json')}
            >
              <FileJson size={15} strokeWidth={1.75} />
              <span>JSON 谱面导入 / 规范</span>
            </button>
          </div>

          {/* =============================================================== */}
          {/* TAB 1: SONG LIBRARY (With dedicated slim scrollbar & bottom fade cue) */}
          {/* =============================================================== */}
          {tab === 'library' ? (
            <div className="library-scroll-shell">
              <div
                ref={libraryListRef}
                className="library-list-scroll"
                onScroll={checkLibraryScroll}
              >
                {charts.map((chart) => {
                const isSelected = chart.id === activeChart.id;
                const best = bestScores[chart.id];
                const isBuiltin = chart.metadata.source === 'builtin';
                const ks = chart.timing.keySignatures[0] ?? { fifths: 0, mode: 'major' as const };
                const ts = chart.timing.timeSignatures[0] ?? { numerator: 4, denominator: 4 };
                const bpm = Math.round(chart.timing.tempoMap[0]?.bpm ?? 100);

                return (
                  <div
                    key={chart.id}
                    className={`song-card ${isSelected ? 'selected' : ''}`}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 15, color: 'var(--text-primary)' }}>
                          {chart.metadata.title}
                        </strong>
                        <span
                          className="meta-chip"
                          style={{
                            padding: '2px 8px',
                            fontSize: 10.5,
                            color: isBuiltin ? 'var(--gold-strong)' : 'var(--sapphire-strong)',
                            borderColor: isBuiltin ? 'var(--gold-border)' : 'var(--sapphire-border)',
                          }}
                        >
                          {isBuiltin
                            ? '内置精编'
                            : chart.metadata.source === 'midi-import'
                              ? 'MIDI 导入'
                              : 'UGC 谱面'}
                        </span>
                        <span style={{ fontSize: 11, color: 'var(--gold-accent)' }}>
                          {'★'.repeat(chart.metadata.difficulty)}
                          {'☆'.repeat(5 - chart.metadata.difficulty)}
                        </span>
                      </div>

                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        {chart.metadata.composer}
                        {chart.metadata.arranger ? ` · 编配: ${chart.metadata.arranger}` : ''}
                      </div>

                      {chart.metadata.description ? (
                        <div
                          style={{
                            fontSize: 11.5,
                            color: 'var(--text-muted)',
                            lineHeight: 1.45,
                            maxWidth: 460,
                          }}
                        >
                          {chart.metadata.description}
                        </div>
                      ) : null}

                      <div className="tabular" style={{ display: 'flex', gap: 12, fontSize: 11.5, color: 'var(--text-muted)', flexWrap: 'wrap' }}>
                        <span>{getKeySignatureName(ks.fifths, ks.mode)}</span>
                        <span>
                          {ts.numerator}/{ts.denominator}
                        </span>
                        <span>♩={bpm}</span>
                        <span>{chart.notes.length} 音符</span>
                        {best ? (
                          <span style={{ color: 'var(--gold-strong)', fontWeight: 600 }}>
                            最佳 {best.grade} · {best.score.toLocaleString()} ({best.accuracy.toFixed(1)}%)
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => handleExportJson(chart)}
                        title="导出标准化 .typianist.json 谱面"
                      >
                        <Download size={14} strokeWidth={1.75} />
                        <span>JSON</span>
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => handleExportMidi(chart)}
                        title="导出标准双轨钢琴 .mid 文件"
                      >
                        <Download size={14} strokeWidth={1.75} />
                        <span>MIDI</span>
                      </button>
                      {!isBuiltin ? (
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => onDeleteUgcChart(chart.id)}
                          title="从本地曲库移除"
                          style={{ color: '#FCA5A5' }}
                        >
                          <Trash2 size={14} strokeWidth={1.75} />
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className={isSelected ? 'secondary-btn' : 'primary-btn'}
                        style={{ height: 36, padding: '0 14px' }}
                        onClick={() => {
                          onSelectChart(chart);
                          onClose();
                        }}
                      >
                        <Play size={13} strokeWidth={2.2} fill="currentColor" />
                        <span>{isSelected ? '当前曲目' : '演奏'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
              </div>
              {hasMoreBelow ? (
                <div className="library-scroll-fade" aria-hidden="true">
                  <span>向下滚动查看更多曲目</span>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* =============================================================== */}
          {/* TAB 2: INTERACTIVE MIDI IMPORTER                                */}
          {/* =============================================================== */}
          {tab === 'midi' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <input
                ref={midiInputRef}
                type="file"
                accept=".mid,.midi,audio/midi"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void loadMidiFile(file);
                  e.target.value = '';
                }}
              />

              <div
                className={`dropzone ${midiDragging ? 'dragging' : ''}`}
                onClick={() => midiInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setMidiDragging(true);
                }}
                onDragLeave={() => setMidiDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setMidiDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) void loadMidiFile(file);
                }}
              >
                <Upload size={22} strokeWidth={1.75} style={{ color: 'var(--gold-accent)' }} />
                <strong style={{ fontSize: 14 }}>
                  {midiFileName ? `已加载：${midiFileName}（点击替换）` : '拖入或点击选择标准 MIDI 文件 (.mid / .midi)'}
                </strong>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  自动解析 SMF 0/1 多音轨、速度变化、拍号调号、力度与 CC64 延音踏板
                </span>
              </div>

              {midiError ? <div className="alert-box error">{midiError}</div> : null}

              {parsedMidi ? (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div>
                      <label style={{ fontSize: 11.5, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
                        曲目标题
                      </label>
                      <input
                        className="field-input"
                        value={midiTitle}
                        onChange={(e) => setMidiTitle(e.target.value)}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 11.5, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
                        作曲 / 来源
                      </label>
                      <input
                        className="field-input"
                        value={midiComposer}
                        onChange={(e) => setMidiComposer(e.target.value)}
                      />
                    </div>
                  </div>

                  {/* Track Assignment Table */}
                  <div className="setting-section">
                    <div className="setting-section-title">音轨左右手映射</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {midiSuggestions
                        .filter((s) => s.noteCount > 0)
                        .map((s) => (
                          <div
                            key={s.trackIndex}
                            className="setting-row"
                            style={{
                              padding: '8px 10px',
                              borderRadius: 8,
                              background: 'rgba(0,0,0,0.22)',
                              border: '1px solid var(--border-subtle)',
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: 13, fontWeight: 600 }}>{s.name}</div>
                              <div className="tabular" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                                {s.noteCount} 音符 · 音域 {midiToNoteName(s.minMidi)}–{midiToNoteName(s.maxMidi)}
                              </div>
                            </div>
                            <select
                              className="field-select"
                              style={{ width: 170 }}
                              value={trackAssignments[s.trackIndex] ?? s.suggestedAssignment}
                              onChange={(e) =>
                                setTrackAssignments((prev) => ({
                                  ...prev,
                                  [s.trackIndex]: e.target.value as TrackHandAssignment,
                                }))
                              }
                            >
                              <option value="right">右手 (高音谱表)</option>
                              <option value="left">左手 (低音谱表)</option>
                              <option value="split">按分割音高自动分左右手</option>
                              <option value="ignore">忽略此音轨</option>
                            </select>
                          </div>
                        ))}
                    </div>
                  </div>

                  {/* Conversion Options */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                    <div>
                      <label style={{ fontSize: 11.5, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
                        自动分区分割点 ({midiToNoteName(midiSplitMidi)})
                      </label>
                      <input
                        type="range"
                        className="range-slider"
                        min={48}
                        max={72}
                        value={midiSplitMidi}
                        onChange={(e) => setMidiSplitMidi(Number(e.target.value))}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 11.5, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
                        节奏排版量化
                      </label>
                      <select
                        className="field-select"
                        value={midiQuantize}
                        onChange={(e) => setMidiQuantize(Number(e.target.value) as 0 | 4 | 8 | 12)}
                      >
                        <option value={4}>1/16 音符（推荐）</option>
                        <option value={12}>1/16 + 三连音智能</option>
                        <option value={8}>1/32 精细</option>
                        <option value={0}>关闭（保留原时值）</option>
                      </select>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 18 }}>
                      <input
                        id="import-pedals-chk"
                        type="checkbox"
                        checked={midiImportPedals}
                        onChange={(e) => setMidiImportPedals(e.target.checked)}
                      />
                      <label htmlFor="import-pedals-chk" style={{ fontSize: 12.5, cursor: 'pointer' }}>
                        导入 CC64 延音踏板
                      </label>
                    </div>
                  </div>

                  {midiPreviewSummary ? (
                    <div className="alert-box success tabular" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                      <span>
                        转换预览：{midiPreviewSummary.measures} 小节 · 左手 {midiPreviewSummary.leftHits} 击 · 右手{' '}
                        {midiPreviewSummary.rightHits} 击 · ♩={midiPreviewSummary.bpm} · 约{' '}
                        {midiPreviewSummary.durationSec}s
                      </span>
                      <button
                        type="button"
                        className="primary-btn"
                        style={{ height: 34, padding: '0 14px' }}
                        onClick={handleConfirmMidiImport}
                      >
                        <CheckCircle2 size={15} strokeWidth={2} />
                        <span>导入并立即演奏</span>
                      </button>
                    </div>
                  ) : null}
                </>
              ) : null}
            </div>
          ) : null}

          {/* =============================================================== */}
          {/* TAB 3: STANDARDIZED JSON UGC EDITOR / IMPORTER                  */}
          {/* =============================================================== */}
          {tab === 'json' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <input
                ref={jsonInputRef}
                type="file"
                accept=".json,.typianist.json,application/json"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleJsonFileUpload(file);
                  e.target.value = '';
                }}
              />

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => jsonInputRef.current?.click()}
                >
                  <Upload size={14} strokeWidth={1.75} />
                  <span>打开 .typianist.json 文件</span>
                </button>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => {
                    setJsonText(serializeChartJson(activeChart));
                    setJsonStatus(null);
                  }}
                >
                  <Code2 size={14} strokeWidth={1.75} />
                  <span>载入当前曲目作为模板</span>
                </button>
                <button
                  type="button"
                  className="primary-btn"
                  style={{ marginLeft: 'auto', height: 38 }}
                  onClick={handleValidateAndImportJson}
                >
                  <CheckCircle2 size={15} strokeWidth={2} />
                  <span>校验并导入曲库</span>
                </button>
              </div>

              <textarea
                className="field-textarea"
                placeholder='在此粘贴标准 TyPianistChart v1.0 JSON 数据，或点击上方“载入当前曲目作为模板”查看完整结构...'
                value={jsonText}
                onChange={(e) => setJsonText(e.target.value)}
                spellCheck={false}
              />

              {jsonStatus ? (
                <div className={`alert-box ${jsonStatus.type}`}>
                  {jsonStatus.messages.map((msg, i) => (
                    <div key={i}>{msg}</div>
                  ))}
                </div>
              ) : null}

              <div className="setting-section" style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                <div className="setting-section-title">TyPianistChart v1.0 谱面规范摘要</div>
                <div>
                  • <code>timing</code>：定义 <code>ppq</code>（标准 480）、<code>tempoMap</code>（支持渐慢 <code>curve: "linear"</code>）、<code>timeSignatures</code> 与 <code>keySignatures</code>。<br />
                  • <code>notes[]</code>：每个音符包含 <code>hand</code>（<code>"left" | "right"</code>）、<code>midi</code>（21–108）、<code>tick</code>、<code>durationTicks</code>、预设力度 <code>velocity</code>（0.05–1.0）、演奏法 <code>articulation</code>（<code>staccato | legato | accent | tenuto | arpeggio</code>）与琶音微延迟 <code>rollOffsetMs</code>。<br />
                  • <code>pedals[]</code>：预写延音踏板区间 <code>{`{ tickStart, tickEnd }`}</code>，演奏时自动融合延音并渲染五线谱踏板标记。同手同拍多音符会自动合并为单次和弦击打点。
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
