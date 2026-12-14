import { isBlackKey, MAX_PIANO_MIDI, MIN_PIANO_MIDI } from '../core/chart/pitch';
import type { Hand } from '../core/chart/types';
import { computePianoGeometry } from './pianoGeometry';

export interface KeyVisualState {
  midi: number;
  isBlack: boolean;
  /** Normalized x/w computed during resize */
  x: number;
  w: number;
  h: number;
  /** Dynamic physical depression 0..1 */
  depression: number;
  depVelocity: number;
  targetDepression: number;
  /** Active glow 0..1 */
  glow: number;
  /** Velvety lingering key resonance afterglow 0..1 */
  afterglow: number;
  /** Upcoming lookahead preview glow 0..1 */
  previewGlow: number;
  previewHand: Hand | null;
  /** Judgment flare impulse 0..1 */
  flare: number;
  flareColor: string;
  /** Active hand & velocity */
  hand: Hand | null;
  velocity: number;
  /** Timestamp (performance.now) until key should remain held */
  holdUntilPerfMs: number;
}

/**
 * High-DPI 88-Key Concert Grand Piano Renderer (A0 .. C8).
 * Features Steinway crimson felt rail, sculpted ivory/ebony key physics,
 * velocity-responsive upward luminescence, upcoming pre-glow cues, and interactive clicking/glissando.
 */
export class PianoKeyboardRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private width = 960;
  private height = 160;
  private dpr = 1;
  private feltHeight = 10;

  private readonly keys: KeyVisualState[] = [];
  private readonly keyByMidi = new Map<number, KeyVisualState>();
  private hoveredMidi: number | null = null;
  private activeRange: { min: number; max: number } = { min: 36, max: 84 };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Unable to initialize 88-key canvas context');
    this.ctx = ctx;

    for (let midi = MIN_PIANO_MIDI; midi <= MAX_PIANO_MIDI; midi++) {
      const k: KeyVisualState = {
        midi,
        isBlack: isBlackKey(midi),
        x: 0,
        w: 0,
        h: 0,
        depression: 0,
        depVelocity: 0,
        targetDepression: 0,
        glow: 0,
        afterglow: 0,
        previewGlow: 0,
        previewHand: null,
        flare: 0,
        flareColor: '#F4B858',
        hand: null,
        velocity: 0.7,
        holdUntilPerfMs: 0,
      };
      this.keys.push(k);
      this.keyByMidi.set(midi, k);
    }
  }

  public setActiveRange(minMidi: number, maxMidi: number): void {
    this.activeRange = { min: minMidi, max: maxMidi };
  }

  public resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.width = width;
    this.height = height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);

    this.feltHeight = Math.max(8, Math.min(13, Math.round(height * 0.068)));
    const keyAreaH = height - this.feltHeight - 4;
    const blackH = keyAreaH * 0.625;
    const layout = computePianoGeometry(width);

    for (const k of this.keys) {
      const g = layout.byMidi.get(k.midi);
      if (!g) continue;
      k.x = g.x;
      k.w = g.w;
      k.h = k.isBlack ? blackH : keyAreaH;
    }
  }

  public triggerKey(
    midi: number,
    hand: Hand,
    velocity: number,
    holdDurationMs: number,
    flareColor?: string,
  ): void {
    const k = this.keyByMidi.get(midi);
    if (!k) return;
    const now = performance.now();
    k.hand = hand;
    k.velocity = Math.max(0.15, Math.min(1, velocity));
    const impactDepth = 0.72 + k.velocity * 0.28;
    k.targetDepression = impactDepth;
    k.depression = Math.max(k.depression, 0.36 + k.velocity * 0.24);
    k.depVelocity = 11 + k.velocity * 10; // crisp tactile hammer impulse
    k.glow = Math.max(k.glow, 0.68 + k.velocity * 0.32);
    k.afterglow = Math.max(k.afterglow, 0.45 + k.velocity * 0.55);
    k.flare = 0.75 + k.velocity * 0.25;
    k.flareColor = flareColor ?? (hand === 'left' ? '#5EA2FF' : '#F4B858');
    k.holdUntilPerfMs = Math.max(k.holdUntilPerfMs, now + Math.max(95, holdDurationMs));
  }

  public flashMissedKey(midi: number): void {
    const k = this.keyByMidi.get(midi);
    if (!k) return;
    k.flare = 0.85;
    k.flareColor = '#EF4444';
  }

  public setPreviewGlows(previews: Map<number, { intensity: number; hand: Hand }>): void {
    for (const k of this.keys) {
      const p = previews.get(k.midi);
      if (p) {
        k.previewGlow = p.intensity;
        k.previewHand = p.hand;
      } else {
        k.previewGlow *= 0.8;
        if (k.previewGlow < 0.02) {
          k.previewGlow = 0;
          k.previewHand = null;
        }
      }
    }
  }

  public releaseAll(): void {
    const now = performance.now();
    for (const k of this.keys) {
      k.holdUntilPerfMs = Math.min(k.holdUntilPerfMs, now);
      k.targetDepression = 0;
      k.previewGlow = 0;
    }
  }

  public setHoveredMidi(midi: number | null): void {
    this.hoveredMidi = midi;
  }

  /**
   * Hit-tests pointer coordinates against black keys first, then white keys.
   */
  public hitTest(localX: number, localY: number): number | null {
    const topY = this.feltHeight;
    if (localY < topY) return null;

    // Check black keys first (they sit physically above white keys)
    for (const k of this.keys) {
      if (!k.isBlack) continue;
      if (localX >= k.x && localX <= k.x + k.w && localY >= topY && localY <= topY + k.h) {
        return k.midi;
      }
    }
    for (const k of this.keys) {
      if (k.isBlack) continue;
      if (localX >= k.x && localX <= k.x + k.w && localY >= topY && localY <= topY + k.h) {
        return k.midi;
      }
    }
    return null;
  }

  public render(dtSec: number): void {
    const ctx = this.ctx;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.004, dtSec));

    // Update critically-damped physical spring & luminescence physics
    for (const k of this.keys) {
      const isHeld = now < k.holdUntilPerfMs;
      k.targetDepression = isHeld ? 0.72 + k.velocity * 0.28 : 0;

      // Analytical damped key-action spring (fast strike downstroke, plush damped release)
      const omega = isHeld ? 44 : 21;
      const x = k.depression - k.targetDepression;
      const exp = Math.exp(-omega * dt);
      const c2 = k.depVelocity + omega * x;
      k.depression = Math.max(0, Math.min(1.06, k.targetDepression + (x + c2 * dt) * exp));
      k.depVelocity = (k.depVelocity - c2 * omega * dt) * exp;
      if (!isHeld && k.depression < 0.004 && Math.abs(k.depVelocity) < 0.05) {
        k.depression = 0;
        k.depVelocity = 0;
      }

      if (isHeld) {
        k.glow = Math.max(k.glow, 0.52 + k.velocity * 0.48);
        k.afterglow = Math.max(k.afterglow, 0.48 + k.velocity * 0.52);
      } else {
        k.glow *= Math.exp(-dt * 8.2);
        k.afterglow *= Math.exp(-dt * 3.1);
        if (k.glow < 0.01) k.glow = 0;
        if (k.afterglow < 0.01) {
          k.afterglow = 0;
          if (k.depression < 0.01 && k.glow < 0.01) k.hand = null;
        }
      }

      if (k.flare > 0) {
        k.flare = Math.max(0, k.flare - dt * 3.4);
      }
    }

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 1. Ebony piano cabinet recess backdrop
    ctx.fillStyle = '#0D0F14';
    ctx.fillRect(0, 0, this.width, this.height);

    // 2. Crimson Steinway Felt Rail along the top lip
    const feltGrad = ctx.createLinearGradient(0, 0, 0, this.feltHeight);
    feltGrad.addColorStop(0, '#3C0D14');
    feltGrad.addColorStop(0.45, '#781C28');
    feltGrad.addColorStop(0.85, '#54121B');
    feltGrad.addColorStop(1, '#26080C');
    ctx.fillStyle = feltGrad;
    ctx.fillRect(0, 0, this.width, this.feltHeight);

    // Subtle song active-compass bracket line above felt rail
    const minKey = this.keyByMidi.get(this.activeRange.min);
    const maxKey = this.keyByMidi.get(this.activeRange.max);
    if (minKey && maxKey) {
      ctx.fillStyle = 'rgba(232, 188, 108, 0.36)';
      ctx.fillRect(minKey.x, 0, maxKey.x + maxKey.w - minKey.x, 2);
    }

    const keyTopY = this.feltHeight;

    // 3. Draw 52 Ivory White Keys
    for (const k of this.keys) {
      if (k.isBlack) continue;
      this.drawWhiteKey(ctx, k, keyTopY);
    }

    // Top keybed shadow cast by fallboard onto white keys
    const fallShadow = ctx.createLinearGradient(0, keyTopY, 0, keyTopY + 12);
    fallShadow.addColorStop(0, 'rgba(0, 0, 0, 0.42)');
    fallShadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = fallShadow;
    ctx.fillRect(0, keyTopY, this.width, 12);

    // 4. Draw 36 Ebony Black Keys
    for (const k of this.keys) {
      if (!k.isBlack) continue;
      this.drawBlackKey(ctx, k, keyTopY);
    }

    // 5. Felt-rail upward glow beads & hit flares (drawn on top so luminescence floats like concert light!)
    for (const k of this.keys) {
      const centerX = k.x + k.w * 0.5;
      if (k.previewGlow > 0.04 && k.previewHand) {
        const pColor =
          k.previewHand === 'left'
            ? `rgba(94, 162, 255, ${k.previewGlow * 0.72})`
            : `rgba(244, 184, 88, ${k.previewGlow * 0.72})`;
        const g = ctx.createRadialGradient(centerX, keyTopY, 1, centerX, keyTopY, Math.max(10, k.w * 1.1));
        g.addColorStop(0, pColor);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(centerX - k.w * 1.2, 0, k.w * 2.4, this.feltHeight + 14);
      }

      if (k.flare > 0.02 || k.glow > 0.15) {
        const intensity = Math.min(1, k.flare * 0.9 + k.glow * 0.45);
        const radius = Math.max(12, k.w * (1.2 + k.velocity * 0.7));
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = intensity * 0.85;
        const flareGrad = ctx.createRadialGradient(centerX, keyTopY + 2, 1, centerX, keyTopY + 2, radius);
        flareGrad.addColorStop(0, '#FFFFFF');
        flareGrad.addColorStop(0.28, k.flareColor);
        flareGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = flareGrad;
        ctx.fillRect(centerX - radius, 0, radius * 2, this.feltHeight + radius);
        ctx.restore();
      }
    }

    ctx.restore();
  }

  private drawWhiteKey(ctx: CanvasRenderingContext2D, k: KeyVisualState, topY: number): void {
    const gap = Math.max(0.8, Math.min(1.4, k.w * 0.06));
    const x = k.x + gap * 0.5;
    const w = k.w - gap;
    const depOffset = k.depression * 3.2;
    const h = k.h - 2 + depOffset * 0.35;
    const isHovered = this.hoveredMidi === k.midi;

    // Ivory body gradient
    const grad = ctx.createLinearGradient(0, topY, 0, topY + h);
    if (k.glow > 0.03 && k.hand) {
      const isLeft = k.hand === 'left';
      const tintTop = isLeft
        ? `rgba(78, 148, 255, ${0.32 + k.glow * 0.45})`
        : `rgba(244, 178, 72, ${0.32 + k.glow * 0.48})`;
      const tintBot = isLeft
        ? `rgba(42, 108, 240, ${0.22 + k.glow * 0.55})`
        : `rgba(222, 134, 24, ${0.22 + k.glow * 0.58})`;
      grad.addColorStop(0, '#EFECE4');
      grad.addColorStop(0.32, tintTop);
      grad.addColorStop(1, tintBot);
    } else if (isHovered) {
      grad.addColorStop(0, '#FFFFFF');
      grad.addColorStop(1, '#F2EDE2');
    } else {
      grad.addColorStop(0, '#FAF8F3');
      grad.addColorStop(0.84, '#F1ECE1');
      grad.addColorStop(0.95, '#E3DDD0');
      grad.addColorStop(1, '#CFC7B8');
    }

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, topY, w, h, [0, 0, 3.2, 3.2]);
    ctx.fillStyle = grad;
    ctx.fill();

    // Subtle depressed key shadow & luminous edge rim highlight + velvety afterglow
    if (k.depression > 0.04) {
      ctx.fillStyle = `rgba(12, 14, 20, ${k.depression * 0.14})`;
      ctx.fillRect(x, topY, w, h);
    }

    if ((k.glow > 0.05 || k.afterglow > 0.05) && k.hand) {
      const rimAlpha = Math.min(0.85, k.glow * 0.72 + k.afterglow * 0.34);
      const isLeft = k.hand === 'left';
      ctx.strokeStyle = isLeft
        ? `rgba(147, 197, 253, ${rimAlpha})`
        : `rgba(253, 230, 138, ${rimAlpha})`;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.roundRect(x + 0.6, topY + 0.6, Math.max(1, w - 1.2), Math.max(1, h - 1.2), [0, 0, 3, 3]);
      ctx.stroke();

      // Soft warm/cool residual resonance wash near top keybed
      if (k.afterglow > 0.05) {
        const resGrad = ctx.createLinearGradient(0, topY, 0, topY + h * 0.48);
        resGrad.addColorStop(
          0,
          isLeft
            ? `rgba(94, 162, 255, ${k.afterglow * 0.32})`
            : `rgba(244, 184, 88, ${k.afterglow * 0.32})`,
        );
        resGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = resGrad;
        ctx.fillRect(x, topY, w, h * 0.48);
      }
    }

    // Bottom ivory front-lip bevel (shrinks subtly when pressed!)
    const lipH = Math.max(1.5, 4.5 - k.depression * 2.6);
    ctx.fillStyle = k.glow > 0.15 && k.hand
      ? k.hand === 'left'
        ? '#3B82F6'
        : '#E09A2E'
      : 'rgba(130, 120, 105, 0.28)';
    ctx.fillRect(x + 0.5, topY + h - lipH, w - 1, lipH);

    // Subtle C-octave labels (C1..C8, highlighting Middle C4)
    if (k.midi % 12 === 0) {
      const oct = Math.floor(k.midi / 12) - 1;
      const isMiddleC = k.midi === 60;
      ctx.font = `${isMiddleC ? '700' : '500'} ${Math.max(8, Math.min(10, Math.floor(w * 0.58)))}px "Inter", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle =
        k.glow > 0.2
          ? '#FFFFFF'
          : isMiddleC
            ? '#B87618'
            : 'rgba(42, 39, 34, 0.42)';
      ctx.fillText(`C${oct}`, x + w * 0.5, topY + h - lipH - 3);
    }

    ctx.restore();
  }

  private drawBlackKey(ctx: CanvasRenderingContext2D, k: KeyVisualState, topY: number): void {
    const dep = k.depression;
    const h = k.h + dep * 1.8;
    const isHovered = this.hoveredMidi === k.midi;

    ctx.save();

    // Cast shadow onto adjacent white keys
    ctx.fillStyle = `rgba(0, 0, 0, ${0.34 - dep * 0.14})`;
    ctx.beginPath();
    ctx.roundRect(k.x + 1.5, topY + 2, k.w + 1.2, h + 3 - dep * 1.5, [0, 0, 3, 3]);
    ctx.fill();

    // Outer sculpted ebony silhouette
    const bodyGrad = ctx.createLinearGradient(0, topY, 0, topY + h);
    if (k.glow > 0.04 && k.hand) {
      const isLeft = k.hand === 'left';
      bodyGrad.addColorStop(0, isLeft ? '#244A94' : '#7D4E12');
      bodyGrad.addColorStop(0.55, isLeft ? '#3B82F6' : '#E59D2E');
      bodyGrad.addColorStop(1, isLeft ? '#60A5FA' : '#FCD34D');
    } else if (isHovered) {
      bodyGrad.addColorStop(0, '#323642');
      bodyGrad.addColorStop(1, '#1B1E26');
    } else {
      bodyGrad.addColorStop(0, '#272A32');
      bodyGrad.addColorStop(0.76, '#14161B');
      bodyGrad.addColorStop(1, '#090A0D');
    }

    ctx.beginPath();
    ctx.roundRect(k.x, topY, k.w, h, [0, 0, 2.8, 2.8]);
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    // Sculpted chamfered top face highlight
    const inset = Math.max(1.2, k.w * 0.14);
    const faceGrad = ctx.createLinearGradient(0, topY, 0, topY + h - 8);
    if (k.glow > 0.05) {
      faceGrad.addColorStop(0, 'rgba(255, 255, 255, 0.25)');
      faceGrad.addColorStop(1, 'rgba(255, 255, 255, 0.06)');
    } else {
      faceGrad.addColorStop(0, 'rgba(255, 255, 255, 0.12)');
      faceGrad.addColorStop(0.85, 'rgba(255, 255, 255, 0.02)');
      faceGrad.addColorStop(1, 'rgba(255, 255, 255, 0.16)');
    }
    ctx.fillStyle = faceGrad;
    ctx.beginPath();
    ctx.roundRect(k.x + inset, topY + 1, k.w - inset * 2, Math.max(6, h - 7 + dep * 2.5), [0, 0, 1.8, 1.8]);
    ctx.fill();

    // Specular luminous edge rim on triggered ebony key
    if ((k.glow > 0.06 || k.afterglow > 0.08) && k.hand) {
      const rimAlpha = Math.min(0.9, k.glow * 0.78 + k.afterglow * 0.36);
      ctx.strokeStyle =
        k.hand === 'left'
          ? `rgba(186, 230, 253, ${rimAlpha})`
          : `rgba(254, 240, 138, ${rimAlpha})`;
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.roundRect(k.x + 0.6, topY + 0.6, Math.max(1, k.w - 1.2), Math.max(1, h - 1.2), [0, 0, 2.6, 2.6]);
      ctx.stroke();
    }

    ctx.restore();
  }
}
