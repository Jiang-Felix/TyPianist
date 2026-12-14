import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Music, Play, Sparkles, X } from 'lucide-react';
import {
  formatKeyCodeLabel,
  KEYBOARD_VISUAL_ROWS,
  resolveHandForKeyCode,
} from '../../core/game/keyZones';

interface OnboardingOverlayProps {
  open: boolean;
  onAuditionChord: (midis: number[], rollStepSec?: number) => void;
  onComplete: () => void;
}

export function OnboardingOverlay({
  open,
  onAuditionChord,
  onComplete,
}: OnboardingOverlayProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [pressedLabel, setPressedLabel] = useState<string | null>(null);
  const [advancing, setAdvancing] = useState(false);

  useEffect(() => {
    if (open) {
      setStep(1);
      setPressedLabel(null);
      setAdvancing(false);
    }
  }, [open]);

  const handleLeftTrigger = useCallback(
    (label: string) => {
      if (step !== 1 || advancing) return;
      setPressedLabel(label);
      setAdvancing(true);
      // Warm concert bass Cmaj9 chord resonating on the real 88-key grand piano
      onAuditionChord([36, 43, 48, 52, 55], 0.032);
      window.setTimeout(() => {
        setStep(2);
        setPressedLabel(null);
        setAdvancing(false);
      }, 520);
    },
    [step, advancing, onAuditionChord],
  );

  const handleRightTrigger = useCallback(
    (label: string) => {
      if (step !== 2 || advancing) return;
      setPressedLabel(label);
      setAdvancing(true);
      // Sparkling treble melody arpeggio on the real 88-key grand piano
      onAuditionChord([64, 67, 72, 76, 79], 0.048);
      window.setTimeout(() => {
        setStep(3);
        setPressedLabel(null);
        setAdvancing(false);
      }, 560);
    },
    [step, advancing, onAuditionChord],
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'Escape') {
        e.preventDefault();
        onComplete();
        return;
      }
      if (e.repeat) return;

      if (step === 3 && (e.code === 'Space' || e.code === 'Enter')) {
        e.preventDefault();
        onComplete();
        return;
      }

      const hand = resolveHandForKeyCode(e.code);
      if (step === 1 && hand === 'left') {
        e.preventDefault();
        handleLeftTrigger(formatKeyCodeLabel(e.code));
      } else if (step === 2 && hand === 'right') {
        e.preventDefault();
        handleRightTrigger(formatKeyCodeLabel(e.code));
      }
    };

    window.addEventListener('keydown', onKeyDown, { passive: false });
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, step, handleLeftTrigger, handleRightTrigger, onComplete]);

  if (!open) return null;

  return (
    <div className="modal-backdrop onboarding-backdrop" role="dialog" aria-modal="true" aria-label="15 秒快速上手引导">
      <div className="onboarding-card">
        {/* Header & Step Progress */}
        <div className="onboarding-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="onboarding-badge">15 秒快速上手</span>
            <div className="onboarding-dots" aria-label={`第 ${step} 步，共 3 步`}>
              {[1, 2, 3].map((idx) => (
                <span
                  key={idx}
                  className={`onboarding-dot ${step === idx ? 'active' : step > idx ? 'done' : ''}`}
                />
              ))}
            </div>
          </div>
          <button
            type="button"
            className="onboarding-skip-btn"
            onClick={onComplete}
            title="跳过新手引导 (Esc)"
          >
            <span>跳过引导</span>
            <X size={14} strokeWidth={1.8} />
          </button>
        </div>

        {/* Step 1: Left Hand Bass Chord */}
        {step === 1 ? (
          <div className="onboarding-body">
            <div className="onboarding-step-tag left">第 1 步 / 3 · 体验左手低音区</div>
            <h2 className="onboarding-title">按下键盘「左半区」任意键</h2>
            <p className="onboarding-desc">
              无需寻找特定音高——轻敲 <strong>Q–T / A–G / Z–B</strong> 中任意一格，立即奏响饱满的左手大调低音和弦。
            </p>

            <div className="split-diagram onboarding-keyboard">
              <button
                type="button"
                className={`split-side left onboarding-zone active ${advancing ? 'confirmed' : ''}`}
                onClick={() => handleLeftTrigger('左区')}
              >
                <div className="split-side-title">
                  <span>{advancing ? `✓ 已触发 [${pressedLabel}]` : '请按此处任意键（也可点击体验）'}</span>
                  <span>左手 · BASS</span>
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
              </button>
              <div className="split-side right onboarding-zone dimmed">
                <div className="split-side-title">
                  <span>下一步体验</span>
                  <span>右手 · TREBLE</span>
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
          </div>
        ) : null}

        {/* Step 2: Right Hand Treble Melody */}
        {step === 2 ? (
          <div className="onboarding-body">
            <div className="onboarding-step-tag right">第 2 步 / 3 · 体验右手高音区</div>
            <h2 className="onboarding-title">再按下键盘「右半区」任意键</h2>
            <p className="onboarding-desc">
              轻敲 <strong>Y–P / H–; / N–/</strong> 中任意一格，奏响清亮的高音琶音旋律，感受底部 88 键同步联动。
            </p>

            <div className="split-diagram onboarding-keyboard">
              <div className="split-side left onboarding-zone completed">
                <div className="split-side-title">
                  <span>✓ 左手低音已完成</span>
                  <span>左手 · BASS</span>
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
              <button
                type="button"
                className={`split-side right onboarding-zone active ${advancing ? 'confirmed' : ''}`}
                onClick={() => handleRightTrigger('右区')}
              >
                <div className="split-side-title">
                  <span>{advancing ? `✓ 已触发 [${pressedLabel}]` : '请按此处任意键（也可点击体验）'}</span>
                  <span>右手 · TREBLE</span>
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
              </button>
            </div>
          </div>
        ) : null}

        {/* Step 3: Core Mental Model */}
        {step === 3 ? (
          <div className="onboarding-body">
            <div className="onboarding-step-tag done">
              <CheckCircle2 size={13} strokeWidth={2.2} />
              <span>第 3 步 / 3 · 准备就绪</span>
            </div>
            <h2 className="onboarding-title">只需掌握节奏，无需背键位</h2>
            <p className="onboarding-desc">
              原曲的<strong>音高、强弱力度、装饰音与延音踏板</strong>均已写定在谱面中。你只需专注于双手的律动与呼吸：
            </p>

            <div className="onboarding-pillars">
              <div className="onboarding-pillar">
                <Music size={16} strokeWidth={1.8} style={{ color: 'var(--gold-accent)', flexShrink: 0 }} />
                <div>
                  <strong>五线谱 &amp; 瀑布流随时切换</strong>
                  <span>顶部导航栏可一键切换「五线谱」与「88 键同步瀑布流」，演奏途中亦可无缝切换。</span>
                </div>
              </div>
              <div className="onboarding-pillar">
                <Sparkles size={16} strokeWidth={1.8} style={{ color: 'var(--sapphire-accent)', flexShrink: 0 }} />
                <div>
                  <strong>标准演奏 &amp; 自由演奏双模式</strong>
                  <span>标准模式提供亚毫秒节奏判定；自由模式取消时间轴限制，由你完全掌控 Rubato 呼吸。</span>
                </div>
              </div>
            </div>

            <div className="onboarding-footer">
              <button type="button" className="primary-btn" onClick={onComplete}>
                <Play size={15} strokeWidth={2.2} fill="currentColor" />
                <span>开始演奏 (Space)</span>
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
