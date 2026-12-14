import { useState } from 'react';
import { BarChart3, Compass, RotateCcw, SlidersHorizontal, Volume2, X } from 'lucide-react';
import type { ControllerHudSnapshot } from '../../core/game/gameController';
import {
  DEFAULT_GAME_SETTINGS,
  type GameSettings,
  type ReverbPreset,
} from '../../core/game/types';
import type { UserStudySessionRecord } from '../../core/study/studyExporter';
import { DiagnosticsPanel } from './DiagnosticsPanel';

interface SettingsDrawerProps {
  open: boolean;
  settings: GameSettings;
  hud: ControllerHudSnapshot;
  getStudyRecord: () => UserStudySessionRecord;
  onUpdate: (patch: Partial<GameSettings>) => void;
  onTestChord: () => void;
  onReplayOnboarding: () => void;
  onClose: () => void;
}

const REVERB_OPTIONS: Array<{ value: ReverbPreset; label: string; desc: string }> = [
  { value: 'hall', label: '音乐厅 Hall', desc: '宽阔立体声大厅残响' },
  { value: 'salon', label: '沙龙 Salon', desc: '温润木质独奏厅' },
  { value: 'studio', label: '录音室 Studio', desc: '近场通透清晰' },
  { value: 'dry', label: '纯净 Dry', desc: '零混响直出' },
];

const SPEED_PRESETS = [0.5, 0.75, 0.9, 1.0, 1.15, 1.25];

function ToggleRow({
  title,
  desc,
  value,
  onChange,
}: {
  title: string;
  desc: string;
  value: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="setting-row">
      <div className="setting-label">
        <strong>{title}</strong>
        <span>{desc}</span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={value}
        className={`toggle-switch ${value ? 'on' : ''}`}
        onClick={() => onChange(!value)}
      >
        <span className="toggle-thumb" />
      </button>
    </div>
  );
}

export function SettingsDrawer({
  open,
  settings,
  hud,
  getStudyRecord,
  onUpdate,
  onTestChord,
  onReplayOnboarding,
  onClose,
}: SettingsDrawerProps) {
  const [drawerTab, setDrawerTab] = useState<'settings' | 'diagnostics'>('settings');

  if (!open) return null;

  const studyRecord = drawerTab === 'diagnostics' ? getStudyRecord() : null;

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside
        className="drawer-panel"
        onClick={(e) => e.stopPropagation()}
        aria-label="音频、手感设置与演奏数据诊断"
      >
        <div className="modal-header">
          <div>
            <h2 className="modal-title">音乐厅设置与演奏诊断</h2>
            <p className="modal-subtitle">空间声学、手感校准与 HCI 实验数据诊断面板</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭设置">
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>

        <div style={{ padding: '12px 22px 0' }}>
          <div className="tab-bar" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={drawerTab === 'settings'}
              className={`tab-btn ${drawerTab === 'settings' ? 'active' : ''}`}
              onClick={() => setDrawerTab('settings')}
            >
              <SlidersHorizontal size={14} strokeWidth={1.8} />
              <span>声学与手感设置</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={drawerTab === 'diagnostics'}
              className={`tab-btn ${drawerTab === 'diagnostics' ? 'active' : ''}`}
              onClick={() => setDrawerTab('diagnostics')}
            >
              <BarChart3 size={14} strokeWidth={1.8} />
              <span>演奏数据诊断</span>
            </button>
          </div>
        </div>

        <div className="modal-body" style={{ flex: 1 }}>
          {drawerTab === 'diagnostics' && studyRecord ? (
            <DiagnosticsPanel
              playMode={hud.playMode}
              stats={hud.stats}
              freeStats={hud.freeStats}
              studyRecord={studyRecord}
              compact
            />
          ) : (
            <>
              {/* Play Mode & Reading View (Stacked layout prevents any segmented label wrapping!) */}
              <div className="setting-section">
                <div className="setting-section-title">演奏模式与看谱视图</div>

                <div className="setting-row-stack">
                  <div className="setting-label">
                    <strong>看谱模式</strong>
                    <span>五线谱与 88 键同步瀑布流随时无缝切换</span>
                  </div>
                  <div className="segmented segmented-full" style={{ padding: 2 }}>
                    <button
                      type="button"
                      className={`segmented-btn ${settings.notationMode === 'staff' ? 'active' : ''}`}
                      onClick={() => onUpdate({ notationMode: 'staff' })}
                    >
                      五线谱大谱表
                    </button>
                    <button
                      type="button"
                      className={`segmented-btn ${settings.notationMode === 'waterfall' ? 'active waterfall-active' : ''}`}
                      onClick={() => onUpdate({ notationMode: 'waterfall' })}
                    >
                      88 键瀑布流
                    </button>
                  </div>
                </div>

                <div className="setting-row-stack">
                  <div className="setting-label">
                    <strong>演奏模式</strong>
                    <span>标准时间轴判定或自由呼吸推进</span>
                  </div>
                  <div className="segmented segmented-full" style={{ padding: 2 }}>
                    <button
                      type="button"
                      className={`segmented-btn ${settings.playMode === 'standard' ? 'active' : ''}`}
                      onClick={() => onUpdate({ playMode: 'standard' })}
                    >
                      标准演奏
                    </button>
                    <button
                      type="button"
                      className={`segmented-btn ${settings.playMode === 'free' ? 'active free-active' : ''}`}
                      onClick={() => onUpdate({ playMode: 'free' })}
                    >
                      自由演奏
                    </button>
                  </div>
                </div>

                {settings.playMode === 'free' ? (
                  <div className="setting-row-stack">
                    <div className="setting-label">
                      <strong>
                        {settings.notationMode === 'waterfall' ? '自由模式瀑布流推进' : '自由模式滚谱方式'}
                      </strong>
                      <span>
                        {settings.notationMode === 'waterfall'
                          ? '左右手独立步进或按乐句同步下落'
                          : '高低音各自独立或大谱表同步'}
                      </span>
                    </div>
                    <div className="segmented segmented-full" style={{ padding: 2 }}>
                      <button
                        type="button"
                        className={`segmented-btn ${settings.freeScrollMode === 'independent' ? 'active' : ''}`}
                        onClick={() => onUpdate({ freeScrollMode: 'independent' })}
                      >
                        {settings.notationMode === 'waterfall' ? '左右手独立推进' : '高低音独立滚动'}
                      </button>
                      <button
                        type="button"
                        className={`segmented-btn ${settings.freeScrollMode === 'synced' ? 'active' : ''}`}
                        onClick={() => onUpdate({ freeScrollMode: 'synced' })}
                      >
                        {settings.notationMode === 'waterfall' ? '双手同步推进' : '大谱表同步滚动'}
                      </button>
                    </div>
                  </div>
                ) : null}

                {settings.notationMode === 'waterfall' ? (
                  <>
                    <div>
                      <div className="setting-row" style={{ marginBottom: 6 }}>
                        <div className="setting-label">
                          <strong>瀑布流流速 (Note Speed)</strong>
                          <span>越高音条间距越宽，复杂快板段落更易读</span>
                        </div>
                        <span className="tabular" style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--gold-strong)' }}>
                          {settings.waterfallSpeed.toFixed(1)}×
                        </span>
                      </div>
                      <input
                        type="range"
                        className="range-slider"
                        min={0.5}
                        max={2.5}
                        step={0.1}
                        value={settings.waterfallSpeed}
                        onChange={(e) => onUpdate({ waterfallSpeed: Number(e.target.value) })}
                      />
                    </div>

                    <ToggleRow
                      title="瀑布流小节线与拍线参考"
                      desc="在瀑布流背景中绘制小节横线、节拍细线与段落表情标签"
                      value={settings.waterfallShowGrid}
                      onChange={(v) => onUpdate({ waterfallShowGrid: v })}
                    />
                  </>
                ) : settings.playMode === 'standard' || settings.freeScrollMode === 'synced' ? (
                  <div className="setting-row-stack">
                    <div className="setting-label">
                      <strong>大谱表排版视图</strong>
                      <span>连续横向卷轴或整行对齐双行纸谱</span>
                    </div>
                    <div className="segmented segmented-full" style={{ padding: 2 }}>
                      <button
                        type="button"
                        className={`segmented-btn ${settings.scoreViewMode === 'flow' ? 'active' : ''}`}
                        onClick={() => onUpdate({ scoreViewMode: 'flow' })}
                      >
                        卷轴 Flow
                      </button>
                      <button
                        type="button"
                        className={`segmented-btn ${settings.scoreViewMode === 'sheet' ? 'active' : ''}`}
                        onClick={() => onUpdate({ scoreViewMode: 'sheet' })}
                      >
                        纸谱 Sheet
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Acoustic Space & Tone */}
              <div className="setting-section">
                <div className="setting-section-title">钢琴音色与空间声学</div>

                <div>
                  <div className="setting-row" style={{ marginBottom: 6 }}>
                    <span style={{ fontSize: 13, fontWeight: 500 }}>主音量</span>
                    <span className="tabular" style={{ fontSize: 12, color: 'var(--gold-strong)' }}>
                      {Math.round(settings.masterVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    className="range-slider"
                    min={0}
                    max={1}
                    step={0.01}
                    value={settings.masterVolume}
                    onChange={(e) => onUpdate({ masterVolume: Number(e.target.value) })}
                  />
                </div>

                <div>
                  <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 8 }}>空间混响预设</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    {REVERB_OPTIONS.map((opt) => {
                      const active = settings.reverbPreset === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => onUpdate({ reverbPreset: opt.value })}
                          className={`reverb-option-btn ${active ? 'active' : ''}`}
                        >
                          <div className="reverb-option-title">{opt.label}</div>
                          <div className="reverb-option-desc">{opt.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {settings.reverbPreset !== 'dry' ? (
                  <div>
                    <div className="setting-row" style={{ marginBottom: 6 }}>
                      <span style={{ fontSize: 13, fontWeight: 500 }}>混响空间感 (Wet)</span>
                      <span className="tabular" style={{ fontSize: 12, color: 'var(--gold-strong)' }}>
                        {Math.round(settings.reverbWet * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      className="range-slider"
                      min={0}
                      max={0.75}
                      step={0.01}
                      value={settings.reverbWet}
                      onChange={(e) => onUpdate({ reverbWet: Number(e.target.value) })}
                    />
                  </div>
                ) : null}

                <button
                  type="button"
                  className="secondary-btn"
                  onClick={onTestChord}
                  style={{ width: '100%' }}
                >
                  <Volume2 size={15} strokeWidth={1.75} style={{ color: 'var(--gold-accent)' }} />
                  <span>试听三角钢琴琶音和弦</span>
                </button>
              </div>

              {/* Timing & Practice */}
              <div className="setting-section">
                <div className="setting-section-title">节奏校准与练习</div>

                <div>
                  <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 8 }}>演奏速度倍率</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 4 }}>
                    {SPEED_PRESETS.map((rate) => {
                      const active = Math.abs(settings.playbackRate - rate) < 0.01;
                      return (
                        <button
                          key={rate}
                          type="button"
                          onClick={() => onUpdate({ playbackRate: rate })}
                          className={`rate-preset-btn tabular ${active ? 'active' : ''}`}
                        >
                          {rate}x
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="setting-row" style={{ marginBottom: 6 }}>
                    <div className="setting-label">
                      <strong>判定偏移校准</strong>
                      <span>偏早调正 (+ms)，偏晚调负 (-ms)</span>
                    </div>
                    <span className="tabular" style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--gold-strong)' }}>
                      {settings.audioOffsetMs > 0 ? `+${settings.audioOffsetMs}` : settings.audioOffsetMs} ms
                    </span>
                  </div>
                  <input
                    type="range"
                    className="range-slider"
                    min={-150}
                    max={150}
                    step={2}
                    value={settings.audioOffsetMs}
                    onChange={(e) => onUpdate({ audioOffsetMs: Number(e.target.value) })}
                  />
                </div>

                <ToggleRow
                  title="开场预备拍 (Count-In)"
                  desc="开始前敲响 1 小节木鱼节拍提示"
                  value={settings.countInEnabled}
                  onChange={(v) => onUpdate({ countInEnabled: v })}
                />
                <ToggleRow
                  title="演奏节拍器"
                  desc="演奏过程中持续伴随柔和木鱼拍点"
                  value={settings.metronomeEnabled}
                  onChange={(v) => onUpdate({ metronomeEnabled: v })}
                />
              </div>

              {/* Visual Aids & Onboarding Replay */}
              <div className="setting-section">
                <div className="setting-section-title">视觉辅助与交互引导</div>

                <ToggleRow
                  title="左右手音符色相提示"
                  desc="即将到来的高/低音音符呈现金/蓝微光辅助读谱"
                  value={settings.showHandColorsOnNotes}
                  onChange={(v) => onUpdate({ showHandColorsOnNotes: v })}
                />
                <ToggleRow
                  title="底部 88 键预亮导引"
                  desc="音符到达前 260ms 在红毡条处提前柔光预亮"
                  value={settings.showKeyPreview}
                  onChange={(v) => onUpdate({ showKeyPreview: v })}
                />
                <ToggleRow
                  title="封面左右分区键位图示"
                  desc="在准备界面的曲目卡片上显示左右半区按键参考"
                  value={settings.showKeyboardHints}
                  onChange={(v) => onUpdate({ showKeyboardHints: v })}
                />

                <button
                  type="button"
                  className="secondary-btn"
                  onClick={onReplayOnboarding}
                  style={{ width: '100%' }}
                >
                  <Compass size={15} strokeWidth={1.75} style={{ color: 'var(--sapphire-accent)' }} />
                  <span>重新体验 15 秒交互式新手引导</span>
                </button>
              </div>
            </>
          )}
        </div>

        <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
          <button
            type="button"
            className="secondary-btn"
            onClick={() => onUpdate({ ...DEFAULT_GAME_SETTINGS })}
          >
            <RotateCcw size={14} strokeWidth={1.75} />
            <span>恢复默认</span>
          </button>
          <button type="button" className="primary-btn" onClick={onClose}>
            完成
          </button>
        </div>
      </aside>
    </div>
  );
}
