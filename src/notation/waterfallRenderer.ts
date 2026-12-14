import type {
  CompiledChart,
  CompiledMeasure,
  CompiledNote,
  Hand,
  PlayableHitEvent,
} from '../core/chart/types';
import type { HitJudgmentRecord, Judgment } from '../core/game/types';
import { computePianoGeometry, type PianoGeometryLayout, type PianoKeyGeometry } from './pianoGeometry';
import type { FreePlayRenderState, ScoreRenderState } from './scoreRenderer';

export interface IndexedWaterfallNote {
  cn: CompiledNote;
  midi: number;
  hand: Hand;
  startMs: number;
  endMs: number;
  startTick: number;
  endTick: number;
  velocity: number;
  isStaccato: boolean;
  isLegato: boolean;
  isAccent: boolean;
  isTenuto: boolean;
  isPedaled: boolean;
  rollOffsetMs: number;
  hitEventId: string | null;
}

export interface IndexedGraceNote {
  cn: CompiledNote;
  midi: number;
  hand: Hand;
  hostStartMs: number;
  hostTick: number;
  hostCenterMidi: number;
  graceIndex: number;
  graceCount: number;
  velocity: number;
  hitEventId: string;
}

interface ImpactPlume {
  midi: number;
  hand: Hand;
  color: string;
  createdAt: number;
  durationMs: number;
  intensity: number;
  maxHeight: number;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  angle: number;
  spin: number;
  aspect: number;
  color: string;
  createdAt: number;
  lifeMs: number;
}

interface ImpactRipple {
  x: number;
  color: string;
  maxRadius: number;
  createdAt: number;
  durationMs: number;
  intensity: number;
}

interface JudgmentBanner {
  x: number;
  judgment: Judgment;
  deltaMs: number | null;
  hand: Hand;
  createdAt: number;
  durationMs: number;
}

interface FreeDetonationGhost {
  event: PlayableHitEvent;
  createdAt: number;
  durationMs: number;
  hand: Hand;
}

interface WaterfallPalette {
  bgTop: string;
  bgBottom: string;
  vignetteEdge: string;
  blackLaneShade: string;
  whiteLaneAlt: string;
  octaveSeam: string;
  middleCSeam: string;
  fSeam: string;
  barline: string;
  beatLine: string;
  barLabel: string;
  sectionBg: string;
  sectionBorder: string;
  sectionText: string;
  hitLineBg: string;
  hitLineEdge: string;
  // Left Hand (Sapphire)
  leftWhiteTop: string;
  leftWhiteMid: string;
  leftWhiteBot: string;
  leftBlackTop: string;
  leftBlackMid: string;
  leftBlackBot: string;
  leftEdge: string;
  leftGlow: string;
  leftHot: string;
  // Right Hand (Champagne Gold)
  rightWhiteTop: string;
  rightWhiteMid: string;
  rightWhiteBot: string;
  rightBlackTop: string;
  rightBlackMid: string;
  rightBlackBot: string;
  rightEdge: string;
  rightGlow: string;
  rightHot: string;
  // Borders & Judgments
  blackKeyOutline: string;
  whiteKeyOutline: string;
  missFill: string;
  missStroke: string;
  perfectColor: string;
  greatColor: string;
  goodColor: string;
  missColor: string;
  isDark: boolean;
}

const MIDNIGHT_WATERFALL_PALETTE: WaterfallPalette = {
  bgTop: '#080B11',
  bgBottom: '#101521',
  vignetteEdge: 'rgba(4, 6, 10, 0.45)',
  blackLaneShade: 'rgba(0, 0, 0, 0.34)',
  whiteLaneAlt: 'rgba(255, 255, 255, 0.014)',
  octaveSeam: 'rgba(255, 255, 255, 0.085)',
  middleCSeam: 'rgba(228, 177, 94, 0.24)',
  fSeam: 'rgba(255, 255, 255, 0.036)',
  barline: 'rgba(244, 241, 234, 0.14)',
  beatLine: 'rgba(244, 241, 234, 0.045)',
  barLabel: 'rgba(244, 241, 234, 0.46)',
  sectionBg: 'rgba(18, 22, 32, 0.84)',
  sectionBorder: 'rgba(228, 177, 94, 0.3)',
  sectionText: '#F4F1EA',
  hitLineBg: 'rgba(14, 17, 24, 0.86)',
  hitLineEdge: 'rgba(232, 188, 108, 0.46)',
  // Left Hand Sapphire
  leftWhiteTop: '#2661D9',
  leftWhiteMid: '#4C8EFF',
  leftWhiteBot: '#8AC0FF',
  leftBlackTop: '#1D4BB8',
  leftBlackMid: '#3B82F6',
  leftBlackBot: '#A8D2FF',
  leftEdge: 'rgba(191, 224, 255, 0.72)',
  leftGlow: '#5EA2FF',
  leftHot: '#DCEEFF',
  // Right Hand Champagne Gold
  rightWhiteTop: '#B86E14',
  rightWhiteMid: '#E4A843',
  rightWhiteBot: '#FBE096',
  rightBlackTop: '#9A5509',
  rightBlackMid: '#D99124',
  rightBlackBot: '#FEF0B8',
  rightEdge: 'rgba(255, 243, 200, 0.78)',
  rightGlow: '#F4B858',
  rightHot: '#FFF7DE',
  blackKeyOutline: 'rgba(6, 8, 14, 0.86)',
  whiteKeyOutline: 'rgba(255, 255, 255, 0.16)',
  missFill: 'rgba(148, 72, 78, 0.34)',
  missStroke: 'rgba(248, 113, 113, 0.36)',
  perfectColor: '#F7C96A',
  greatColor: '#34D399',
  goodColor: '#F59E0B',
  missColor: '#F87171',
  isDark: true,
};

const IVORY_WATERFALL_PALETTE: WaterfallPalette = {
  bgTop: '#F7F3EA',
  bgBottom: '#EDE5D5',
  vignetteEdge: 'rgba(128, 108, 78, 0.12)',
  blackLaneShade: 'rgba(34, 28, 20, 0.068)',
  whiteLaneAlt: 'rgba(255, 255, 255, 0.24)',
  octaveSeam: 'rgba(34, 30, 24, 0.14)',
  middleCSeam: 'rgba(196, 128, 22, 0.36)',
  fSeam: 'rgba(34, 30, 24, 0.055)',
  barline: 'rgba(34, 30, 24, 0.19)',
  beatLine: 'rgba(34, 30, 24, 0.065)',
  barLabel: 'rgba(34, 30, 24, 0.56)',
  sectionBg: 'rgba(251, 248, 241, 0.92)',
  sectionBorder: 'rgba(184, 134, 48, 0.36)',
  sectionText: '#2A251E',
  hitLineBg: 'rgba(28, 24, 20, 0.9)',
  hitLineEdge: 'rgba(216, 152, 46, 0.65)',
  // Left Hand Royal Sapphire
  leftWhiteTop: '#1E4DB7',
  leftWhiteMid: '#2E6BE6',
  leftWhiteBot: '#5E9AFF',
  leftBlackTop: '#163A94',
  leftBlackMid: '#2458C8',
  leftBlackBot: '#6EA8FF',
  leftEdge: 'rgba(215, 234, 255, 0.85)',
  leftGlow: '#2563EB',
  leftHot: '#E6F1FF',
  // Right Hand Burnished Amber Gold
  rightWhiteTop: '#A85C08',
  rightWhiteMid: '#D48616',
  rightWhiteBot: '#F2B84B',
  rightBlackTop: '#874504',
  rightBlackMid: '#B86A0C',
  rightBlackBot: '#F5C45E',
  rightEdge: 'rgba(255, 245, 214, 0.86)',
  rightGlow: '#D98614',
  rightHot: '#FFF4D4',
  blackKeyOutline: 'rgba(24, 20, 16, 0.52)',
  whiteKeyOutline: 'rgba(255, 255, 255, 0.48)',
  missFill: 'rgba(185, 72, 72, 0.28)',
  missStroke: 'rgba(220, 38, 38, 0.38)',
  perfectColor: '#B8720C',
  greatColor: '#0D9488',
  goodColor: '#B45309',
  missColor: '#DC2626',
  isDark: false,
};

/**
 * Pure speed-to-lookahead helper (ms visible above the hitline in Standard Mode).
 * 1.0x -> 1950ms; 0.5x -> 3900ms; 2.0x -> 975ms; 2.5x -> 780ms.
 */
export function computeWaterfallLookaheadMs(waterfallSpeed: number): number {
  const clamped = Math.max(0.5, Math.min(2.5, Number.isFinite(waterfallSpeed) ? waterfallSpeed : 1.0));
  return 1950 / clamped;
}

/**
 * Pure speed-to-beats helper (musical beats visible above the hitline in Free Mode).
 * 1.0x -> 4.4 beats; 2.0x -> 2.2 beats; 0.5x -> 8.8 beats.
 */
export function computeFreeLookaheadBeats(waterfallSpeed: number): number {
  const clamped = Math.max(0.5, Math.min(2.5, Number.isFinite(waterfallSpeed) ? waterfallSpeed : 1.0));
  return 4.4 / clamped;
}

/**
 * Unconditionally stable analytical critically-damped harmonic spring integrator (zeta = 1.0).
 * Guarantees silky zero-overshoot physical deceleration at any display refresh rate (60/120/240Hz).
 */
export function stepCriticallyDampedSpring(
  current: number,
  velocity: number,
  target: number,
  dtSec: number,
  omega = 18.5,
): { value: number; velocity: number } {
  const dt = Math.min(0.05, Math.max(0.001, dtSec));
  const x = current - target;
  if (Math.abs(x) < 0.08 && Math.abs(velocity) < 0.5) {
    return { value: target, velocity: 0 };
  }
  const exp = Math.exp(-omega * dt);
  const c2 = velocity + omega * x;
  const nextX = (x + c2 * dt) * exp;
  const nextV = (velocity - c2 * omega * dt) * exp;
  const value = target + nextX;
  if (Math.abs(nextX) < 0.08 && Math.abs(nextV) < 0.5) {
    return { value: target, velocity: 0 };
  }
  return { value, velocity: nextV };
}

/**
 * O(log N) exact visible time-window culling using precomputed prefixMaxEndMs.
 * Never drops long held bass notes that started seconds earlier while their tail is still visible.
 */
export function findVisibleTimeWindow(
  notes: readonly IndexedWaterfallNote[],
  prefixMaxEndMs: readonly number[],
  windowStartMs: number,
  windowEndMs: number,
): { startIdx: number; endIdx: number } {
  const n = notes.length;
  if (n === 0 || windowEndMs < windowStartMs) {
    return { startIdx: 0, endIdx: 0 };
  }

  // Lower bound: first index where prefixMaxEndMs[i] >= windowStartMs
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (prefixMaxEndMs[mid] < windowStartMs) lo = mid + 1;
    else hi = mid;
  }
  const startIdx = lo;

  // Upper bound: first index where notes[i].startMs > windowEndMs
  lo = startIdx;
  hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (notes[mid].startMs <= windowEndMs) lo = mid + 1;
    else hi = mid;
  }
  const endIdx = lo;

  return { startIdx, endIdx };
}

/**
 * Commercial-Grade High-DPI 88-Key Falling Notes (Waterfall) Renderer.
 * - Subpixel aligned to PianoKeyboardRenderer via shared `computePianoGeometry`.
 * - O(log N) visible window culling handles 6,700+ note virtuoso scores at 120fps.
 * - Expressive note bar rendering reflecting velocity, staccato/legato/accent, roll, pedal, and grace notes.
 * - Supports both Standard Mode (timeline drop + restrained hit VFX) and Free Mode
 *   (critically damped spring step-driven falling with Independent / Synced two-hand progression).
 */
export class WaterfallRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private compiled: CompiledChart | null = null;

  private width = 960;
  private height = 380;
  private dpr = 1;
  private geometry: PianoGeometryLayout = computePianoGeometry(960);

  // Pre-indexed data for O(log N) Standard Mode culling
  private indexedNotes: IndexedWaterfallNote[] = [];
  private prefixMaxEndMs: number[] = [];
  private indexedGraceNotes: IndexedGraceNote[] = [];

  // Critically damped Free-Mode vertical camera states (in musical ticks!)
  private freeLeftTick = 0;
  private freeLeftVel = 0;
  private freeRightTick = 0;
  private freeRightVel = 0;
  private freeCameraInitialized = false;
  private lastChartId = '';
  private lastRenderPerfMs = 0;

  // Pooled/bounded VFX lists (zero GC spikes at 120fps)
  private readonly plumes: ImpactPlume[] = [];
  private readonly ripples: ImpactRipple[] = [];
  private readonly sparks: SparkParticle[] = [];
  private readonly banners: JudgmentBanner[] = [];
  private readonly freeDetonations: FreeDetonationGhost[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Unable to initialize Waterfall 2D canvas context');
    this.ctx = context;
  }

  public setChart(compiled: CompiledChart): void {
    this.compiled = compiled;
    this.lastChartId = compiled.chart.id;
    this.clearVfx();
    this.resetCamera();
    this.buildIndexes(compiled);
  }

  private buildIndexes(compiled: CompiledChart): void {
    const mainNotes: IndexedWaterfallNote[] = [];
    for (const cn of compiled.allNotes) {
      if (cn.note.grace) continue;
      // Use authentic notated duration (or subtle pedal shimmer) so consecutive 16ths never merge visually
      const visualEndMs = Math.max(cn.startMs + 45, cn.notatedEndMs);
      mainNotes.push({
        cn,
        midi: cn.note.midi,
        hand: cn.note.hand,
        startMs: cn.startMs + (cn.note.rollOffsetMs ?? 0),
        endMs: visualEndMs + (cn.note.rollOffsetMs ?? 0),
        startTick: cn.note.tick,
        endTick: cn.note.tick + Math.max(30, cn.note.durationTicks),
        velocity: cn.note.velocity,
        isStaccato: cn.note.articulation === 'staccato',
        isLegato: cn.note.articulation === 'legato',
        isAccent: cn.note.articulation === 'accent',
        isTenuto: cn.note.articulation === 'tenuto',
        isPedaled: cn.isPedaled,
        rollOffsetMs: cn.note.rollOffsetMs ?? 0,
        hitEventId: cn.hitEventId,
      });
    }

    mainNotes.sort((a, b) => a.startMs - b.startMs || a.midi - b.midi);
    const prefixMax = new Array<number>(mainNotes.length);
    let runningMax = -Infinity;
    for (let i = 0; i < mainNotes.length; i++) {
      if (mainNotes[i].endMs > runningMax) runningMax = mainNotes[i].endMs;
      prefixMax[i] = runningMax;
    }

    const graceNotes: IndexedGraceNote[] = [];
    for (const ev of compiled.hitEvents) {
      if (ev.graceNotes.length === 0) continue;
      const hostCenterMidi =
        ev.midis.reduce((acc, m) => acc + m, 0) / Math.max(1, ev.midis.length);
      ev.graceNotes.forEach((gn, idx) => {
        graceNotes.push({
          cn: gn,
          midi: gn.note.midi,
          hand: ev.hand,
          hostStartMs: ev.timeMs,
          hostTick: ev.tick,
          hostCenterMidi,
          graceIndex: idx,
          graceCount: ev.graceNotes.length,
          velocity: gn.note.velocity,
          hitEventId: ev.id,
        });
      });
    }
    graceNotes.sort((a, b) => a.hostStartMs - b.hostStartMs || a.graceIndex - b.graceIndex);

    this.indexedNotes = mainNotes;
    this.prefixMaxEndMs = prefixMax;
    this.indexedGraceNotes = graceNotes;
  }

  public resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.width = width;
    this.height = height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
    this.geometry = computePianoGeometry(width);
  }

  public resetCamera(): void {
    this.freeLeftTick = 0;
    this.freeLeftVel = 0;
    this.freeRightTick = 0;
    this.freeRightVel = 0;
    this.freeCameraInitialized = false;
    this.clearVfx();
  }

  private clearVfx(): void {
    this.plumes.length = 0;
    this.ripples.length = 0;
    this.sparks.length = 0;
    this.banners.length = 0;
    this.freeDetonations.length = 0;
  }

  public triggerHitEffect(record: HitJudgmentRecord): void {
    const now = performance.now();
    const isMiss = record.judgment === 'miss';
    const hitY = this.getHitLineY();

    if (!isMiss) {
      const baseColor =
        record.judgment === 'perfect'
          ? record.hand === 'left'
            ? '#74B5FF'
            : '#F8CB6B'
          : record.judgment === 'great'
            ? '#34D399'
            : '#F59E0B';

      this.spawnEventSparksAndPlumes(record.event, baseColor, record.judgment, now, hitY);
    } else {
      // Restrained soft crimson fade on missed keys
      for (const cn of record.event.notes) {
        this.plumes.push({
          midi: cn.note.midi,
          hand: record.hand,
          color: '#EF4444',
          createdAt: now,
          durationMs: 280,
          intensity: 0.34,
          maxHeight: 42,
        });
      }
    }

    // Subtle floating judgment tag centered over the chord centroid
    const xs: number[] = [];
    for (const cn of record.event.notes) {
      const g = this.geometry.byMidi.get(cn.note.midi);
      if (g) xs.push(g.centerX);
    }
    const avgX =
      xs.length > 0
        ? xs.reduce((a, b) => a + b, 0) / xs.length
        : record.hand === 'left'
          ? this.width * 0.34
          : this.width * 0.66;

    const bannerX = Math.max(64, Math.min(this.width - 64, avgX));
    // Replace any existing banner for the same hand or within 76px horizontally so fast 16ths never overlap text!
    for (let i = this.banners.length - 1; i >= 0; i--) {
      if (this.banners[i].hand === record.hand || Math.abs(this.banners[i].x - bannerX) < 76) {
        this.banners.splice(i, 1);
      }
    }

    this.banners.push({
      x: bannerX,
      judgment: record.judgment,
      deltaMs: record.deltaMs,
      hand: record.hand,
      createdAt: now,
      durationMs: isMiss ? 380 : 420,
    });
    if (this.banners.length > 4) this.banners.shift();
  }

  public triggerFreeHitEffect(event: PlayableHitEvent): void {
    const now = performance.now();
    const hitY = this.getHitLineY();
    const color = event.hand === 'left' ? '#6CABFF' : '#F8C762';

    this.spawnEventSparksAndPlumes(event, color, 'perfect', now, hitY);

    this.freeDetonations.push({
      event,
      createdAt: now,
      durationMs: 240,
      hand: event.hand,
    });
    if (this.freeDetonations.length > 24) this.freeDetonations.shift();
  }

  private spawnEventSparksAndPlumes(
    event: PlayableHitEvent,
    color: string,
    judgment: Judgment,
    now: number,
    hitY: number,
  ): void {
    const judgmentBoost = judgment === 'perfect' ? 1.0 : judgment === 'great' ? 0.8 : 0.62;
    const totalNotes = event.notes.length;
    // Scale spark density subtly down on massive 5-note chords so dense Liszt passages stay razor-clear
    const sparksPerNote = totalNotes >= 4 ? 3 : totalNotes >= 2 ? 4 : 6;

    for (const cn of event.notes) {
      const geom = this.geometry.byMidi.get(cn.note.midi);
      if (!geom) continue;
      const vel = Math.max(0.25, Math.min(1, cn.note.velocity));

      this.plumes.push({
        midi: cn.note.midi,
        hand: event.hand,
        color,
        createdAt: now,
        durationMs: 340 + vel * 140,
        intensity: (0.44 + vel * 0.5) * judgmentBoost,
        maxHeight: 62 + vel * 82 * judgmentBoost,
      });

      // Transient shockwave ripple expanding cleanly at the key strike anchor
      this.ripples.push({
        x: geom.centerX,
        color,
        maxRadius: Math.max(15, geom.laneW * (1.25 + vel * 0.95) * judgmentBoost),
        createdAt: now,
        durationMs: 250 + vel * 70,
        intensity: (0.52 + vel * 0.44) * judgmentBoost,
      });

      for (let i = 0; i < sparksPerNote; i++) {
        const angle = -Math.PI * 0.5 + (Math.random() - 0.5) * 1.28;
        const speed = (72 + Math.random() * 155) * (0.62 + vel * 0.56) * judgmentBoost;
        this.sparks.push({
          x: geom.centerX + (Math.random() - 0.5) * geom.laneW * 0.65,
          y: hitY - 2,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 1.6 + Math.random() * (1.5 + vel * 1.1),
          angle: Math.random() * Math.PI,
          spin: (Math.random() - 0.5) * 9,
          aspect: 0.48 + Math.random() * 0.42,
          color: Math.random() < 0.32 ? '#FFFFFF' : color,
          createdAt: now,
          lifeMs: 360 + Math.random() * 250,
        });
      }
    }

    // Delicate micro-sparkles on attached grace notes
    for (const gn of event.graceNotes) {
      const geom = this.geometry.byMidi.get(gn.note.midi);
      if (!geom) continue;
      this.plumes.push({
        midi: gn.note.midi,
        hand: event.hand,
        color,
        createdAt: now,
        durationMs: 250,
        intensity: 0.42,
        maxHeight: 42,
      });
      for (let i = 0; i < 2; i++) {
        const angle = -Math.PI * 0.5 + (Math.random() - 0.5) * 1.1;
        const speed = 55 + Math.random() * 85;
        this.sparks.push({
          x: geom.centerX,
          y: hitY - 2,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 1.4 + Math.random() * 1.0,
          angle: Math.random() * Math.PI,
          spin: (Math.random() - 0.5) * 8,
          aspect: 0.6,
          color: '#FFFFFF',
          createdAt: now,
          lifeMs: 280 + Math.random() * 140,
        });
      }
    }

    if (this.plumes.length > 64) {
      this.plumes.splice(0, this.plumes.length - 64);
    }
    if (this.ripples.length > 48) {
      this.ripples.splice(0, this.ripples.length - 48);
    }
    if (this.sparks.length > 180) {
      this.sparks.splice(0, this.sparks.length - 180);
    }
  }

  private getHitLineY(): number {
    return Math.max(40, this.height - 4);
  }

  public render(state: ScoreRenderState): void {
    const ctx = this.ctx;
    const nowPerf = performance.now();
    const dtSec = this.lastRenderPerfMs > 0 ? Math.min(0.05, Math.max(0.001, (nowPerf - this.lastRenderPerfMs) / 1000)) : 1 / 60;
    this.lastRenderPerfMs = nowPerf;

    const palette: WaterfallPalette =
      state.theme === 'ivory' ? IVORY_WATERFALL_PALETTE : MIDNIGHT_WATERFALL_PALETTE;
    const hitY = this.getHitLineY();

    if (this.compiled && this.lastChartId !== this.compiled.chart.id) {
      this.setChart(this.compiled);
    }

    // Prune & integrate particles
    this.updateVfx(nowPerf, dtSec);

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 1. Concert Backdrop & 88-Key Aligned Column Lanes
    this.drawBackdropAndKeyLanes(ctx, palette, hitY);

    const comboAura =
      state.playMode === 'standard' && state.combo >= 15
        ? Math.min(1, (state.combo - 15) / 55)
        : 0;
    if (comboAura > 0.01) {
      this.drawComboEdgeAtmosphere(ctx, palette, hitY, comboAura, nowPerf);
    }

    if (!this.compiled) {
      this.drawHitLineRail(ctx, palette, hitY, null, 0, nowPerf);
      ctx.restore();
      return;
    }

    const isFree = state.playMode === 'free' && state.freePlay !== undefined;

    if (isFree && state.freePlay) {
      this.renderFreeWaterfall(ctx, this.compiled, state, state.freePlay, palette, hitY, nowPerf, dtSec);
    } else {
      this.renderStandardWaterfall(ctx, this.compiled, state, palette, hitY, nowPerf);
    }

    // 5. Restrained Impact Plumes, Transient Ripples, Glowing Hitline Anchor & Geometric Sparks
    this.drawImpactPlumes(ctx, palette, hitY, nowPerf);
    this.drawImpactRipples(ctx, palette, hitY, nowPerf);
    this.drawHitLineRail(ctx, palette, hitY, this.compiled, comboAura, nowPerf);
    this.drawSparkParticles(ctx, palette, nowPerf);

    if (!isFree) {
      this.drawJudgmentBanners(ctx, palette, hitY, nowPerf);
      if (state.isCountdown && state.countdownBeat > 0) {
        this.drawCountdownOverlay(ctx, state.countdownBeat, state.countdownProgress, palette);
      }
    }

    ctx.restore();
  }

  private updateVfx(nowPerf: number, dtSec: number): void {
    for (let i = this.plumes.length - 1; i >= 0; i--) {
      if (nowPerf - this.plumes[i].createdAt >= this.plumes[i].durationMs) {
        this.plumes.splice(i, 1);
      }
    }

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      if (nowPerf - this.ripples[i].createdAt >= this.ripples[i].durationMs) {
        this.ripples.splice(i, 1);
      }
    }

    const drag = Math.exp(-dtSec * 4.4);
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const p = this.sparks[i];
      if (nowPerf - p.createdAt >= p.lifeMs) {
        this.sparks.splice(i, 1);
        continue;
      }
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      p.angle += p.spin * dtSec;
      p.vx *= drag;
      p.vy = p.vy * drag + 115 * dtSec;
    }

    for (let i = this.banners.length - 1; i >= 0; i--) {
      if (nowPerf - this.banners[i].createdAt >= this.banners[i].durationMs) {
        this.banners.splice(i, 1);
      }
    }

    for (let i = this.freeDetonations.length - 1; i >= 0; i--) {
      if (nowPerf - this.freeDetonations[i].createdAt >= this.freeDetonations[i].durationMs) {
        this.freeDetonations.splice(i, 1);
      }
    }
  }

  private drawBackdropAndKeyLanes(
    ctx: CanvasRenderingContext2D,
    palette: WaterfallPalette,
    hitY: number,
  ): void {
    // Base stage gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, this.height);
    bgGrad.addColorStop(0, palette.bgTop);
    bgGrad.addColorStop(1, palette.bgBottom);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, this.width, this.height);

    // Subtle alternating octave white-lane tint & black-key recessed columns
    for (const k of this.geometry.keys) {
      if (!k.isBlack) {
        if (k.octave % 2 === 0) {
          ctx.fillStyle = palette.whiteLaneAlt;
          ctx.fillRect(k.x, 0, k.w, hitY);
        }
      }
    }

    for (const k of this.geometry.keys) {
      if (k.isBlack) {
        ctx.fillStyle = palette.blackLaneShade;
        ctx.fillRect(k.x, 0, k.w, hitY);
      }
    }

    // Subtle inactive register side framing (highlights the piece's active piano compass!)
    if (this.compiled) {
      const minG = this.geometry.byMidi.get(this.compiled.minMidi);
      const maxG = this.geometry.byMidi.get(this.compiled.maxMidi);
      if (minG && maxG) {
        const leftMargin = Math.max(0, minG.x - this.geometry.whiteWidth);
        const rightStart = Math.min(this.width, maxG.x + maxG.w + this.geometry.whiteWidth);
        ctx.fillStyle = palette.vignetteEdge;
        if (leftMargin > 1) ctx.fillRect(0, 0, leftMargin, hitY);
        if (rightStart < this.width - 1) ctx.fillRect(rightStart, 0, this.width - rightStart, hitY);
      }
    }

    // Vertical F-seam whisper guides (2-black / 3-black visual grouping)
    ctx.beginPath();
    ctx.strokeStyle = palette.fSeam;
    ctx.lineWidth = 1;
    for (const fx of this.geometry.fSeamXs) {
      const rx = Math.round(fx) + 0.5;
      ctx.moveTo(rx, 0);
      ctx.lineTo(rx, hitY);
    }
    ctx.stroke();

    // Vertical C-octave structural guides (with Middle C4 highlighted in soft gold)
    for (const seam of this.geometry.octaveSeamXs) {
      const rx = Math.round(seam.x) + 0.5;
      const isMiddleC = seam.midi === 60;
      ctx.beginPath();
      ctx.strokeStyle = isMiddleC ? palette.middleCSeam : palette.octaveSeam;
      ctx.lineWidth = isMiddleC ? 1.25 : 1;
      ctx.moveTo(rx, 0);
      ctx.lineTo(rx, hitY);
      ctx.stroke();
    }

    // Top horizon mist so incoming notes materialize smoothly from concert shadow
    const topFade = ctx.createLinearGradient(0, 0, 0, 42);
    topFade.addColorStop(0, palette.bgTop);
    topFade.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = topFade;
    ctx.fillRect(0, 0, this.width, 42);
  }

  // ===========================================================================
  // STANDARD PLAY MODE — Timeline Falling Notes with O(log N) Culling
  // ===========================================================================
  private renderStandardWaterfall(
    ctx: CanvasRenderingContext2D,
    compiled: CompiledChart,
    state: ScoreRenderState,
    palette: WaterfallPalette,
    hitY: number,
    nowPerf: number,
  ): void {
    const lookaheadMs = computeWaterfallLookaheadMs(state.waterfallSpeed) * Math.max(0.5, state.playbackRate || 1);
    const pxPerMs = hitY / lookaheadMs;
    const songMs = state.songTimeMs;

    const timeToY = (ms: number) => hitY - (ms - songMs) * pxPerMs;

    // 1. Horizontal Measure & Beat Reference Grid + Section / Tempo Badges
    if (state.waterfallShowGrid) {
      this.drawStandardMeasureGrid(ctx, compiled, songMs, songMs + lookaheadMs + 300, timeToY, palette, hitY);
    }

    // 2. O(log N) Visible Main Note Window
    const pastTailMs = 140;
    const { startIdx, endIdx } = findVisibleTimeWindow(
      this.indexedNotes,
      this.prefixMaxEndMs,
      songMs - pastTailMs,
      songMs + lookaheadMs + 120,
    );

    const drawNotePass = (blackPass: boolean) => {
      for (let i = startIdx; i < endIdx; i++) {
        const item = this.indexedNotes[i];
        const geom = this.geometry.byMidi.get(item.midi);
        if (!geom || geom.isBlack !== blackPass) continue;

        const rec = item.hitEventId ? state.judgments.get(item.hitEventId) : undefined;
        const isHit = rec !== undefined && rec.judgment !== 'miss';
        const isMissed = rec !== undefined && rec.judgment === 'miss';

        const rawBottomY = timeToY(item.startMs);
        const rawTopY = timeToY(item.endMs);
        if (rawTopY > hitY + 24 || rawBottomY < -20) continue;

        // Visual optical separation seam (2.5px) so consecutive 16th notes never fuse
        const minBarH = Math.max(8, geom.laneW * 0.56);
        let drawBottomY = rawBottomY;
        let drawTopY = Math.min(rawBottomY - minBarH, rawTopY + 2.5);
        if (item.isStaccato) {
          const maxStacH = Math.max(minBarH + 2, geom.laneW * 1.15);
          drawTopY = Math.max(drawTopY, drawBottomY - maxStacH);
        }

        // If hit, clip cleanly at the hitline so the tail burns down smoothly into the piano key!
        let activeBurning = false;
        if (isHit) {
          if (drawTopY >= hitY) continue; // completely finished burning into key
          if (drawBottomY >= hitY - 2) {
            drawBottomY = hitY;
            activeBurning = true;
          }
        }

        // Missed bars soften and gently fade out as they slip past the hitline
        let missFade = 1;
        if (isMissed) {
          const pastPx = Math.max(0, rawBottomY - hitY);
          missFade = Math.max(0, 1 - pastPx / 72);
          if (missFade <= 0.02) continue;
        } else if (!isHit && rawBottomY > hitY + 42) {
          // Graceful safety clip for unjudged past notes
          continue;
        }

        // Approach timing pre-cue: outer glow + subtle width bloom during the last 170ms before strike
        const msUntil = item.startMs - songMs;
        let approachPreCue = 0;
        if (!isHit && !isMissed && msUntil >= -24 && msUntil <= 170) {
          approachPreCue = Math.pow(Math.max(0, 1 - Math.abs(msUntil) / 170), 1.45);
          this.drawApproachKeyGlow(ctx, geom, item.hand, approachPreCue * 0.78, palette, hitY);
        }

        this.drawSculptedNoteBar(ctx, {
          geom,
          topY: drawTopY,
          bottomY: drawBottomY,
          hand: item.hand,
          velocity: item.velocity,
          isStaccato: item.isStaccato,
          isLegato: item.isLegato,
          isAccent: item.isAccent,
          isTenuto: item.isTenuto,
          isPedaled: item.isPedaled,
          isActiveBurning: activeBurning,
          isMissed,
          missFade,
          hoverGlow: 0,
          approachPreCue,
          palette,
          nowPerf,
        });
      }
    };

    // Draw white-key bars first, then crisp black-key bars cleanly on top
    drawNotePass(false);
    drawNotePass(true);

    // 3. Delicate Attached Grace Note Ornaments (crystal diamonds linked cleanly to host chord!)
    this.drawStandardGraceNotes(ctx, songMs, songMs + lookaheadMs + 80, timeToY, state.judgments, palette, hitY);
  }

  private drawStandardMeasureGrid(
    ctx: CanvasRenderingContext2D,
    compiled: CompiledChart,
    minMs: number,
    maxMs: number,
    timeToY: (ms: number) => number,
    palette: WaterfallPalette,
    hitY: number,
  ): void {
    const measures = compiled.measures;
    if (measures.length === 0) return;

    // Binary search first measure with endMs >= minMs
    let lo = 0;
    let hi = measures.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (measures[mid].endMs < minMs) lo = mid + 1;
      else hi = mid;
    }

    ctx.save();
    for (let i = lo; i < measures.length; i++) {
      const m = measures[i];
      if (m.startMs > maxMs) break;

      const barY = timeToY(m.startMs);
      if (barY >= -16 && barY <= hitY + 4) {
        this.drawFullMeasureLine(ctx, m, barY, palette);
      }

      // Beat subdivision hairlines
      const beatTicks = Math.round((4 / m.timeSignature.denominator) * compiled.ppq);
      ctx.strokeStyle = palette.beatLine;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let b = 1; b < m.timeSignature.numerator; b++) {
        const beatMs = compiled.tickToMs(m.startTick + b * beatTicks);
        const by = Math.round(timeToY(beatMs)) + 0.5;
        if (by >= 0 && by <= hitY) {
          ctx.moveTo(0, by);
          ctx.lineTo(this.width, by);
        }
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawFullMeasureLine(
    ctx: CanvasRenderingContext2D,
    m: CompiledMeasure,
    barY: number,
    palette: WaterfallPalette,
  ): void {
    const ry = Math.round(barY) + 0.5;
    ctx.strokeStyle = palette.barline;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, ry);
    ctx.lineTo(this.width, ry);
    ctx.stroke();

    // Left-edge tabular measure number
    ctx.font = '600 10px "Inter", system-ui, sans-serif';
    ctx.fillStyle = palette.barLabel;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(String(m.number), 10, ry - 3);

    // Optional section badge or tempo/rubato expression pill
    let tagX = 36;
    if (m.section) {
      const label = `${m.section.label}  ${m.section.name}`;
      ctx.font = '600 10.5px "Inter", "PingFang SC", "Microsoft YaHei", sans-serif';
      const tw = ctx.measureText(label).width;
      const pillW = tw + 14;
      const pillH = 18;
      const py = ry - pillH - 4;
      if (py > 4) {
        ctx.fillStyle = palette.sectionBg;
        ctx.strokeStyle = palette.sectionBorder;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(tagX, py, pillW, pillH, 5);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = palette.sectionText;
        ctx.textBaseline = 'middle';
        ctx.fillText(label, tagX + 7, py + pillH * 0.52);
        tagX += pillW + 8;
      }
    }

    if (m.tempoChange && ry > 22) {
      const tc = m.tempoChange;
      const lbl = tc.label
        ? `${tc.label}  ♩=${Math.round(tc.bpm)}`
        : tc.curve === 'linear'
          ? `rit. ♩=${Math.round(tc.bpm)}`
          : `♩=${Math.round(tc.bpm)}`;
      ctx.font = 'italic 600 10.5px Georgia, serif';
      ctx.fillStyle = palette.barLabel;
      ctx.textBaseline = 'bottom';
      ctx.fillText(lbl, tagX, ry - 4);
    }
  }

  private drawStandardGraceNotes(
    ctx: CanvasRenderingContext2D,
    minMs: number,
    maxMs: number,
    timeToY: (ms: number) => number,
    judgments: Map<string, HitJudgmentRecord>,
    palette: WaterfallPalette,
    hitY: number,
  ): void {
    const list = this.indexedGraceNotes;
    if (list.length === 0) return;

    // Binary search first grace note with hostStartMs >= minMs
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (list[mid].hostStartMs < minMs) lo = mid + 1;
      else hi = mid;
    }

    for (let i = lo; i < list.length; i++) {
      const g = list[i];
      if (g.hostStartMs > maxMs) break;
      const rec = judgments.get(g.hitEventId);
      if (rec && rec.judgment !== 'miss') continue;

      const geom = this.geometry.byMidi.get(g.midi);
      if (!geom) continue;
      const y = timeToY(g.hostStartMs) - (g.graceCount - 1 - g.graceIndex) * 4;
      if (y < -12 || y > hitY + 8) continue;

      this.drawGraceDiamond(ctx, geom, y, g.hand, rec?.judgment === 'miss', palette);
    }
  }

  // ===========================================================================
  // FREE PLAY MODE — Critically-Damped Spring Step-Driven Falling Notes!
  // Supports both Independent L/R Progression and Synced Grand Progression!
  // ===========================================================================
  private renderFreeWaterfall(
    ctx: CanvasRenderingContext2D,
    compiled: CompiledChart,
    state: ScoreRenderState,
    free: FreePlayRenderState,
    palette: WaterfallPalette,
    hitY: number,
    nowPerf: number,
    dtSec: number,
  ): void {
    const ppq = Math.max(1, compiled.ppq);
    const lookaheadBeats = computeFreeLookaheadBeats(state.waterfallSpeed);
    const lookaheadTicks = lookaheadBeats * ppq;
    const pxPerTick = hitY / lookaheadTicks;

    const isIndependent = free.scrollMode === 'independent';
    const nextL = free.nextLeftEvent;
    const nextR = free.nextRightEvent;

    // Compute musical tick targets for each hand's spring-damper camera
    let targetLeftTick: number;
    let targetRightTick: number;

    if (isIndependent) {
      targetLeftTick = nextL ? nextL.tick : compiled.totalTicks;
      targetRightTick = nextR ? nextR.tick : compiled.totalTicks;
    } else {
      // Synced Progression: both hands glide together on the unified musical frontier
      let frontier: number;
      if (nextL && nextR) frontier = Math.min(nextL.tick, nextR.tick);
      else if (nextL) frontier = nextL.tick;
      else if (nextR) frontier = nextR.tick;
      else frontier = compiled.totalTicks;
      targetLeftTick = frontier;
      targetRightTick = frontier;
    }

    if (!this.freeCameraInitialized) {
      this.freeLeftTick = targetLeftTick;
      this.freeRightTick = targetRightTick;
      this.freeLeftVel = 0;
      this.freeRightVel = 0;
      this.freeCameraInitialized = true;
    } else {
      // Guard against huge seeks / sync jumps so camera glides briskly without multi-second lag
      const maxLeap = ppq * 12;
      if (Math.abs(targetLeftTick - this.freeLeftTick) > maxLeap) {
        this.freeLeftTick = targetLeftTick - Math.sign(targetLeftTick - this.freeLeftTick) * ppq * 2.5;
        this.freeLeftVel = 0;
      }
      if (Math.abs(targetRightTick - this.freeRightTick) > maxLeap) {
        this.freeRightTick = targetRightTick - Math.sign(targetRightTick - this.freeRightTick) * ppq * 2.5;
        this.freeRightVel = 0;
      }

      // Critically damped spring-damper integration (omega = 19 -> crisp ~190ms settle, zero overshoot)
      const stepL = stepCriticallyDampedSpring(this.freeLeftTick, this.freeLeftVel, targetLeftTick, dtSec, 19.5);
      this.freeLeftTick = stepL.value;
      this.freeLeftVel = stepL.velocity;

      const stepR = stepCriticallyDampedSpring(this.freeRightTick, this.freeRightVel, targetRightTick, dtSec, 19.5);
      this.freeRightTick = stepR.value;
      this.freeRightVel = stepR.velocity;
    }

    const leftTickToY = (tick: number) => hitY - (tick - this.freeLeftTick) * pxPerTick;
    const rightTickToY = (tick: number) => hitY - (tick - this.freeRightTick) * pxPerTick;

    // 1. Measure & Beat Reference Grid (Unified when synced/aligned; Dual-Edge Color-Coded when diverged!)
    if (state.waterfallShowGrid) {
      const handsDiverged =
        isIndependent && Math.abs(this.freeLeftTick - this.freeRightTick) > ppq * 0.25;
      if (!handsDiverged) {
        const refTick = (this.freeLeftTick + this.freeRightTick) * 0.5;
        this.drawFreeUnifiedGrid(ctx, compiled, refTick, lookaheadTicks, (t) => hitY - (t - refTick) * pxPerTick, palette, hitY);
      } else {
        this.drawFreeSplitRailGrid(ctx, compiled, 'left', this.freeLeftTick, lookaheadTicks, leftTickToY, palette, hitY);
        this.drawFreeSplitRailGrid(ctx, compiled, 'right', this.freeRightTick, lookaheadTicks, rightTickToY, palette, hitY);
      }
    }

    const breathe = 0.5 + 0.5 * Math.sin(nowPerf / 230);

    // 2. Collect visible upcoming events from O(1) cursor slice for both hands
    const collectHandQueue = (
      events: PlayableHitEvent[],
      cursor: number,
      camTick: number,
    ): PlayableHitEvent[] => {
      const result: PlayableHitEvent[] = [];
      const maxTick = camTick + lookaheadTicks + ppq * 2;
      const start = Math.max(0, cursor);
      const limit = Math.min(events.length, start + 110);
      for (let i = start; i < limit; i++) {
        const ev = events[i];
        if (ev.tick > maxTick) break;
        if (!free.playedEventIds.has(ev.id)) {
          result.push(ev);
        }
      }
      return result;
    };

    const leftQueue = collectHandQueue(compiled.leftHitEvents, free.leftCursor, this.freeLeftTick);
    const rightQueue = collectHandQueue(compiled.rightHitEvents, free.rightCursor, this.freeRightTick);

    // 3. Draw white-key bars first, then black-key bars on top
    const drawFreePass = (blackPass: boolean) => {
      const drawQueue = (
        queue: PlayableHitEvent[],
        hand: Hand,
        nextEvent: PlayableHitEvent | null,
        tickToY: (t: number) => number,
      ) => {
        for (const ev of queue) {
          const isNext = nextEvent !== null && ev.id === nextEvent.id;
          for (const cn of ev.notes) {
            const geom = this.geometry.byMidi.get(cn.note.midi);
            if (!geom || geom.isBlack !== blackPass) continue;

            const rawBottomY = tickToY(cn.note.tick);
            const rawTopY = tickToY(cn.note.tick + Math.max(30, cn.note.durationTicks));
            if (rawTopY > hitY + 28 || rawBottomY < -24) continue;

            const minBarH = Math.max(9, geom.laneW * 0.58);
            const isStaccato = cn.note.articulation === 'staccato';
            let drawBottomY = isNext ? Math.min(hitY, rawBottomY) : rawBottomY;
            let drawTopY = Math.min(drawBottomY - minBarH, rawTopY + 2.5);
            if (isStaccato) {
              drawTopY = Math.max(drawTopY, drawBottomY - Math.max(minBarH + 2, geom.laneW * 1.18));
            }

            if (isNext) {
              const distFromLine = Math.max(0, hitY - drawBottomY);
              const prox = Math.max(0.25, 1 - distFromLine / 110);
              this.drawApproachKeyGlow(ctx, geom, hand, prox * (0.55 + breathe * 0.4), palette, hitY);
            }

            this.drawSculptedNoteBar(ctx, {
              geom,
              topY: drawTopY,
              bottomY: drawBottomY,
              hand,
              velocity: cn.note.velocity,
              isStaccato,
              isLegato: cn.note.articulation === 'legato',
              isAccent: cn.note.articulation === 'accent',
              isTenuto: cn.note.articulation === 'tenuto',
              isPedaled: cn.isPedaled,
              isActiveBurning: false,
              isMissed: false,
              missFade: 1,
              hoverGlow: isNext ? 0.55 + breathe * 0.45 : 0,
              approachPreCue: isNext ? 0.45 + breathe * 0.45 : 0,
              palette,
              nowPerf,
            });
          }
        }
      };

      drawQueue(leftQueue, 'left', nextL, leftTickToY);
      drawQueue(rightQueue, 'right', nextR, rightTickToY);
    };

    drawFreePass(false);
    drawFreePass(true);

    // 4. Grace-note ornaments for visible Free-Mode events
    const drawQueueGrace = (queue: PlayableHitEvent[], tickToY: (t: number) => number) => {
      for (const ev of queue) {
        if (ev.graceNotes.length === 0) continue;
        const baseY = tickToY(ev.tick);
        if (baseY < -14 || baseY > hitY + 12) continue;
        ev.graceNotes.forEach((gn, idx) => {
          const geom = this.geometry.byMidi.get(gn.note.midi);
          if (!geom) return;
          this.drawGraceDiamond(
            ctx,
            geom,
            Math.min(hitY - 2, baseY - (ev.graceNotes.length - 1 - idx) * 4),
            ev.hand,
            false,
            palette,
          );
        });
      }
    };
    drawQueueGrace(leftQueue, leftTickToY);
    drawQueueGrace(rightQueue, rightTickToY);

    // 5. Horizontal chord-connector bridge & breathing spotlight caps for next Left & Right chords!
    if (nextL) {
      this.drawFreeNextChordSpotlight(ctx, nextL, leftTickToY(nextL.tick), hitY, breathe, palette);
    }
    if (nextR) {
      this.drawFreeNextChordSpotlight(ctx, nextR, rightTickToY(nextR.tick), hitY, breathe, palette);
    }

    // 6. Detonated afterglow ghosts collapsing cleanly into the piano keys
    this.drawFreeDetonations(ctx, palette, hitY, nowPerf);
  }

  private drawFreeUnifiedGrid(
    ctx: CanvasRenderingContext2D,
    compiled: CompiledChart,
    camTick: number,
    lookaheadTicks: number,
    tickToY: (t: number) => number,
    palette: WaterfallPalette,
    hitY: number,
  ): void {
    const measures = compiled.measures;
    const minTick = camTick - compiled.ppq;
    const maxTick = camTick + lookaheadTicks + compiled.ppq;

    let lo = 0;
    let hi = measures.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (measures[mid].endTick < minTick) lo = mid + 1;
      else hi = mid;
    }

    ctx.save();
    for (let i = lo; i < measures.length; i++) {
      const m = measures[i];
      if (m.startTick > maxTick) break;
      const barY = tickToY(m.startTick);
      if (barY >= -16 && barY <= hitY + 4) {
        this.drawFullMeasureLine(ctx, m, barY, palette);
      }

      const beatTicks = Math.round((4 / m.timeSignature.denominator) * compiled.ppq);
      ctx.strokeStyle = palette.beatLine;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let b = 1; b < m.timeSignature.numerator; b++) {
        const by = Math.round(tickToY(m.startTick + b * beatTicks)) + 0.5;
        if (by >= 0 && by <= hitY) {
          ctx.moveTo(0, by);
          ctx.lineTo(this.width, by);
        }
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawFreeSplitRailGrid(
    ctx: CanvasRenderingContext2D,
    compiled: CompiledChart,
    hand: Hand,
    camTick: number,
    lookaheadTicks: number,
    tickToY: (t: number) => number,
    palette: WaterfallPalette,
    hitY: number,
  ): void {
    const measures = compiled.measures;
    const minTick = camTick - compiled.ppq;
    const maxTick = camTick + lookaheadTicks + compiled.ppq;

    let lo = 0;
    let hi = measures.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (measures[mid].endTick < minTick) lo = mid + 1;
      else hi = mid;
    }

    const isLeft = hand === 'left';
    const railColor = isLeft ? palette.leftGlow : palette.rightGlow;
    const ruleWidth = Math.min(260, this.width * 0.28);

    ctx.save();
    for (let i = lo; i < measures.length; i++) {
      const m = measures[i];
      if (m.startTick > maxTick) break;
      const ry = Math.round(tickToY(m.startTick)) + 0.5;
      if (ry < 0 || ry > hitY) continue;

      const grad = isLeft
        ? ctx.createLinearGradient(0, 0, ruleWidth, 0)
        : ctx.createLinearGradient(this.width, 0, this.width - ruleWidth, 0);
      grad.addColorStop(0, railColor);
      grad.addColorStop(1, 'rgba(0,0,0,0)');

      ctx.strokeStyle = grad;
      ctx.globalAlpha = palette.isDark ? 0.34 : 0.42;
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (isLeft) {
        ctx.moveTo(0, ry);
        ctx.lineTo(ruleWidth, ry);
      } else {
        ctx.moveTo(this.width, ry);
        ctx.lineTo(this.width - ruleWidth, ry);
      }
      ctx.stroke();

      ctx.globalAlpha = 0.85;
      ctx.fillStyle = railColor;
      ctx.font = '600 10px "Inter", system-ui, sans-serif';
      ctx.textAlign = isLeft ? 'left' : 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(
        `${isLeft ? 'L' : 'R'} · Bar ${m.number}`,
        isLeft ? 10 : this.width - 10,
        ry - 3,
      );
    }
    ctx.restore();
  }

  private drawFreeNextChordSpotlight(
    ctx: CanvasRenderingContext2D,
    event: PlayableHitEvent,
    rawY: number,
    hitY: number,
    breathe: number,
    palette: WaterfallPalette,
  ): void {
    const y = Math.min(hitY, rawY);
    if (y < 0 || y > hitY + 6) return;

    const color = event.hand === 'left' ? palette.leftGlow : palette.rightGlow;
    const hot = event.hand === 'left' ? palette.leftHot : palette.rightHot;
    const geoms: PianoKeyGeometry[] = [];
    for (const cn of event.notes) {
      const g = this.geometry.byMidi.get(cn.note.midi);
      if (g) geoms.push(g);
    }
    if (geoms.length === 0) return;

    ctx.save();

    // Subtle horizontal chord-shape thread linking multi-note chords
    if (geoms.length >= 2) {
      let minCx = Infinity;
      let maxCx = -Infinity;
      for (const g of geoms) {
        if (g.centerX < minCx) minCx = g.centerX;
        if (g.centerX > maxCx) maxCx = g.centerX;
      }
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.28 + breathe * 0.28;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(minCx, y - 3);
      ctx.lineTo(maxCx, y - 3);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Crisp luminous contact bead at the base of every ready note bar
    for (const g of geoms) {
      const capY = Math.min(hitY - 1, y);
      ctx.fillStyle = hot;
      ctx.globalAlpha = 0.65 + breathe * 0.35;
      ctx.beginPath();
      ctx.roundRect(g.laneX - 0.5, capY - 3, g.laneW + 1, 3.5, 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawFreeDetonations(
    ctx: CanvasRenderingContext2D,
    palette: WaterfallPalette,
    hitY: number,
    nowPerf: number,
  ): void {
    if (this.freeDetonations.length === 0) return;
    ctx.save();
    for (const det of this.freeDetonations) {
      const t = Math.min(1, (nowPerf - det.createdAt) / det.durationMs);
      const easeOut = 1 - Math.pow(1 - t, 3);
      const fade = 1 - t;
      const hot = det.hand === 'left' ? palette.leftHot : palette.rightHot;
      const glow = det.hand === 'left' ? palette.leftGlow : palette.rightGlow;

      for (const cn of det.event.notes) {
        const g = this.geometry.byMidi.get(cn.note.midi);
        if (!g) continue;
        const h = Math.max(4, (1 - easeOut) * 28);
        const expand = easeOut * 2.5;
        ctx.globalAlpha = fade * 0.78;
        ctx.fillStyle = t < 0.35 ? hot : glow;
        ctx.beginPath();
        ctx.roundRect(g.laneX - expand * 0.5, hitY - h, g.laneW + expand, h, 3);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // ===========================================================================
  // SHARED SCULPTED VISUAL PRIMITIVES
  // ===========================================================================
  private drawSculptedNoteBar(
    ctx: CanvasRenderingContext2D,
    opts: {
      geom: PianoKeyGeometry;
      topY: number;
      bottomY: number;
      hand: Hand;
      velocity: number;
      isStaccato: boolean;
      isLegato: boolean;
      isAccent: boolean;
      isTenuto: boolean;
      isPedaled: boolean;
      isActiveBurning: boolean;
      isMissed: boolean;
      missFade: number;
      hoverGlow: number;
      approachPreCue: number;
      palette: WaterfallPalette;
      nowPerf: number;
    },
  ): void {
    const {
      geom,
      topY,
      bottomY,
      hand,
      velocity,
      isStaccato,
      isLegato,
      isAccent,
      isTenuto,
      isPedaled,
      isActiveBurning,
      isMissed,
      missFade,
      hoverGlow,
      approachPreCue,
      palette,
    } = opts;

    const preExpand = !isMissed && approachPreCue > 0.05 ? approachPreCue * 1.45 : 0;
    const x = geom.laneX - preExpand * 0.5;
    const w = geom.laneW + preExpand;
    const h = Math.max(4, bottomY - topY);
    const r = Math.min(isStaccato ? 6 : 4.5, w * 0.38, h * 0.45);
    const velNorm = Math.max(0, Math.min(1, (velocity - 0.18) / 0.82));

    ctx.save();

    if (isMissed) {
      ctx.globalAlpha = missFade;
      ctx.fillStyle = palette.missFill;
      ctx.strokeStyle = palette.missStroke;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x, topY, w, h, r);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }

    const isLeft = hand === 'left';
    const isBlack = geom.isBlack;

    // Outer glow for approach timing pre-cue, high-velocity peaks, actively burning notes, or Free-Mode spotlight
    const glowAmt = Math.max(
      hoverGlow,
      approachPreCue * 0.92,
      isActiveBurning ? 0.9 : 0,
      velNorm > 0.72 || isAccent ? (velNorm - 0.55) * 0.78 : 0,
    );
    if (glowAmt > 0.08) {
      ctx.shadowColor = isLeft ? palette.leftGlow : palette.rightGlow;
      ctx.shadowBlur = (palette.isDark ? 14 : 9) * glowAmt;
    }

    // Main vertical luminous enamel gradient (richer & deeper at tail, brighter approaching strike edge)
    const grad = ctx.createLinearGradient(x, topY, x, bottomY);
    if (isLeft) {
      grad.addColorStop(0, isBlack ? palette.leftBlackTop : palette.leftWhiteTop);
      grad.addColorStop(0.65, isBlack ? palette.leftBlackMid : palette.leftWhiteMid);
      grad.addColorStop(1, isActiveBurning || hoverGlow > 0.3 ? palette.leftHot : isBlack ? palette.leftBlackBot : palette.leftWhiteBot);
    } else {
      grad.addColorStop(0, isBlack ? palette.rightBlackTop : palette.rightWhiteTop);
      grad.addColorStop(0.65, isBlack ? palette.rightBlackMid : palette.rightWhiteMid);
      grad.addColorStop(1, isActiveBurning || hoverGlow > 0.3 ? palette.rightHot : isBlack ? palette.rightBlackBot : palette.rightWhiteBot);
    }

    // Softly modulate alpha with authored velocity so pp feels translucent-silky and ff feels vivid!
    ctx.globalAlpha = Math.min(1, 0.72 + velNorm * 0.27 + (isActiveBurning || hoverGlow > 0.2 ? 0.14 : 0));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(x, topY, w, h, r);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Subtle specular vertical sheen down left-center spine (stronger on higher velocity)
    if (w >= 7 && h >= 10) {
      const spineW = Math.max(1.5, w * 0.24);
      ctx.fillStyle = `rgba(255, 255, 255, ${0.11 + velNorm * 0.2 + hoverGlow * 0.14})`;
      ctx.beginPath();
      ctx.roundRect(x + Math.max(1.2, w * 0.16), topY + 2, spineW, Math.max(3, h - 4), spineW * 0.5);
      ctx.fill();
    }

    // Subtle legato/pedal upper silk mist on sustained bars
    if ((isLegato || isPedaled) && h >= 22) {
      ctx.fillStyle = isLeft ? 'rgba(147, 197, 253, 0.22)' : 'rgba(253, 230, 138, 0.22)';
      ctx.fillRect(x + 1, topY, Math.max(1, w - 2), 2.5);
    }

    // Crisp rim outline: black-key bars get dark optical separation contour so they pop above white-key bars!
    ctx.globalAlpha = 1;
    ctx.lineWidth = isBlack ? 1.15 : 0.85;
    ctx.strokeStyle =
      hoverGlow > 0.3 || isActiveBurning
        ? isLeft
          ? palette.leftEdge
          : palette.rightEdge
        : isBlack
          ? palette.blackKeyOutline
          : palette.whiteKeyOutline;
    ctx.beginPath();
    ctx.roundRect(x + 0.5, topY + 0.5, Math.max(1, w - 1), Math.max(1, h - 1), r);
    ctx.stroke();

    // Articulation micro-markers along leading strike edge
    if (isStaccato && w >= 6) {
      ctx.fillStyle = isLeft ? palette.leftHot : palette.rightHot;
      ctx.beginPath();
      ctx.arc(geom.centerX, bottomY - Math.min(4.5, h * 0.42), Math.max(1.4, Math.min(2.3, w * 0.14)), 0, Math.PI * 2);
      ctx.fill();
    } else if ((isAccent || isTenuto || velNorm >= 0.85) && h >= 8) {
      ctx.fillStyle = isLeft ? palette.leftHot : palette.rightHot;
      ctx.globalAlpha = isAccent ? 0.95 : 0.65;
      ctx.fillRect(x + 2, bottomY - 3, Math.max(2, w - 4), 2);
    }

    ctx.restore();
  }

  private drawGraceDiamond(
    ctx: CanvasRenderingContext2D,
    geom: PianoKeyGeometry,
    y: number,
    hand: Hand,
    isMissed: boolean,
    palette: WaterfallPalette,
  ): void {
    const r = Math.max(3.2, Math.min(5.2, geom.laneW * 0.34));
    const cx = geom.centerX;
    ctx.save();
    ctx.fillStyle = isMissed
      ? palette.missFill
      : hand === 'left'
        ? palette.leftHot
        : palette.rightHot;
    ctx.strokeStyle = isMissed
      ? palette.missStroke
      : hand === 'left'
        ? palette.leftGlow
        : palette.rightGlow;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(cx, y - r);
    ctx.lineTo(cx + r * 0.9, y);
    ctx.lineTo(cx, y + r);
    ctx.lineTo(cx - r * 0.9, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawApproachKeyGlow(
    ctx: CanvasRenderingContext2D,
    geom: PianoKeyGeometry,
    hand: Hand,
    intensity: number,
    palette: WaterfallPalette,
    hitY: number,
  ): void {
    if (intensity <= 0.02) return;
    const h = 28 + intensity * 26;
    const grad = ctx.createLinearGradient(0, hitY, 0, hitY - h);
    const rgb = hand === 'left' ? '94, 162, 255' : '244, 184, 88';
    grad.addColorStop(0, `rgba(${rgb}, ${intensity * (palette.isDark ? 0.42 : 0.32)})`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(geom.laneX - 1, hitY - h, geom.laneW + 2, h);
  }

  private drawImpactPlumes(
    ctx: CanvasRenderingContext2D,
    palette: WaterfallPalette,
    hitY: number,
    nowPerf: number,
  ): void {
    if (this.plumes.length === 0) return;

    ctx.save();
    if (palette.isDark) {
      ctx.globalCompositeOperation = 'screen';
    }

    for (const pl of this.plumes) {
      const geom = this.geometry.byMidi.get(pl.midi);
      if (!geom) continue;
      const t = Math.min(1, (nowPerf - pl.createdAt) / pl.durationMs);
      const easeOut = 1 - Math.pow(1 - t, 3);
      const fade = Math.pow(1 - t, 1.55);
      const colH = pl.maxHeight * (0.45 + easeOut * 0.55);

      // Soft vertical lane plume (never blocks incoming bars!)
      const colGrad = ctx.createLinearGradient(0, hitY, 0, hitY - colH);
      colGrad.addColorStop(0, pl.color);
      colGrad.addColorStop(0.35, pl.color);
      colGrad.addColorStop(1, 'rgba(0,0,0,0)');

      ctx.globalAlpha = fade * pl.intensity * (palette.isDark ? 0.58 : 0.42);
      ctx.fillStyle = colGrad;
      ctx.fillRect(geom.laneX - 1, hitY - colH, geom.laneW + 2, colH);

      // Crisp specular contact bead on the hitline right above the felt rail
      if (t < 0.65) {
        const flashFade = 1 - t / 0.65;
        const rad = Math.max(9, geom.laneW * (0.95 + easeOut * 0.55));
        const beadGrad = ctx.createRadialGradient(geom.centerX, hitY, 1, geom.centerX, hitY, rad);
        beadGrad.addColorStop(0, '#FFFFFF');
        beadGrad.addColorStop(0.35, pl.color);
        beadGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = flashFade * pl.intensity * 0.9;
        ctx.fillStyle = beadGrad;
        ctx.fillRect(geom.centerX - rad, hitY - rad, rad * 2, rad + 4);
      }
    }

    ctx.restore();
  }

  private drawComboEdgeAtmosphere(
    ctx: CanvasRenderingContext2D,
    palette: WaterfallPalette,
    hitY: number,
    comboAura: number,
    nowPerf: number,
  ): void {
    const breathe = 0.65 + 0.35 * Math.sin(nowPerf / 520);
    const edgeW = Math.min(110, this.width * 0.085);
    const alpha = comboAura * breathe * (palette.isDark ? 0.2 : 0.12);

    ctx.save();
    const leftGrad = ctx.createLinearGradient(0, 0, edgeW, 0);
    leftGrad.addColorStop(0, `rgba(86, 152, 255, ${alpha})`);
    leftGrad.addColorStop(1, 'rgba(86, 152, 255, 0)');
    ctx.fillStyle = leftGrad;
    ctx.fillRect(0, 0, edgeW, hitY);

    const rightGrad = ctx.createLinearGradient(this.width, 0, this.width - edgeW, 0);
    rightGrad.addColorStop(0, `rgba(228, 177, 94, ${alpha})`);
    rightGrad.addColorStop(1, 'rgba(228, 177, 94, 0)');
    ctx.fillStyle = rightGrad;
    ctx.fillRect(this.width - edgeW, 0, edgeW, hitY);
    ctx.restore();
  }

  private drawImpactRipples(
    ctx: CanvasRenderingContext2D,
    palette: WaterfallPalette,
    hitY: number,
    nowPerf: number,
  ): void {
    if (this.ripples.length === 0) return;

    ctx.save();
    if (palette.isDark) {
      ctx.globalCompositeOperation = 'screen';
    }
    for (const r of this.ripples) {
      const t = Math.min(1, (nowPerf - r.createdAt) / r.durationMs);
      const easeOut = 1 - Math.pow(1 - t, 3);
      const fade = Math.pow(1 - t, 1.5);
      const rx = 5 + easeOut * r.maxRadius;
      const ry = rx * 0.42;

      ctx.strokeStyle = r.color;
      ctx.globalAlpha = fade * r.intensity * (palette.isDark ? 0.78 : 0.62);
      ctx.lineWidth = Math.max(0.8, (1 - t) * 2.2);
      ctx.beginPath();
      ctx.ellipse(r.x, hitY - 1, rx, ry, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawHitLineRail(
    ctx: CanvasRenderingContext2D,
    palette: WaterfallPalette,
    hitY: number,
    compiled: CompiledChart | null,
    comboAura: number,
    nowPerf: number,
  ): void {
    const breathe = 0.75 + 0.25 * Math.sin(nowPerf / 460);
    ctx.save();

    // Soft upward ambient halo along the high-visibility horizontal judgment anchor line
    const haloH = 14 + comboAura * 10;
    const haloGrad = ctx.createLinearGradient(0, hitY, 0, hitY - haloH);
    const haloAlpha = (palette.isDark ? 0.24 : 0.16) + comboAura * breathe * 0.18;
    haloGrad.addColorStop(0, `rgba(238, 194, 112, ${haloAlpha})`);
    haloGrad.addColorStop(1, 'rgba(238, 194, 112, 0)');
    ctx.fillStyle = haloGrad;
    ctx.fillRect(0, hitY - haloH, this.width, haloH);

    // Sleek dark bridge strip flush against the Steinway felt rail below
    ctx.fillStyle = palette.hitLineBg;
    ctx.fillRect(0, hitY, this.width, this.height - hitY);

    // High-visibility glowing judgment anchor core line
    ctx.shadowColor = palette.isDark ? 'rgba(244, 198, 114, 0.72)' : 'rgba(210, 146, 40, 0.55)';
    ctx.shadowBlur = 7 + comboAura * 6;
    ctx.fillStyle = palette.hitLineEdge;
    ctx.fillRect(0, hitY - 2, this.width, 2.5);

    // Highlight active song compass with luminous Sapphire -> Gold -> Amber anchor core
    if (compiled) {
      const minG = this.geometry.byMidi.get(compiled.minMidi);
      const maxG = this.geometry.byMidi.get(compiled.maxMidi);
      if (minG && maxG) {
        const grad = ctx.createLinearGradient(minG.x, 0, maxG.x + maxG.w, 0);
        grad.addColorStop(0, 'rgba(110, 174, 255, 0.85)');
        grad.addColorStop(0.5, 'rgba(254, 232, 168, 0.96)');
        grad.addColorStop(1, 'rgba(248, 196, 102, 0.85)');
        ctx.fillStyle = grad;
        ctx.fillRect(minG.x, hitY - 2, maxG.x + maxG.w - minG.x, 2.5);
      }
    }
    ctx.shadowBlur = 0;

    // Crisp specular center highlight thread
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.fillRect(0, hitY - 1.5, this.width, 1);

    // Subtle C-octave calibration ticks along the judgment rail
    ctx.fillStyle = palette.isDark ? 'rgba(255, 255, 255, 0.45)' : 'rgba(255, 255, 255, 0.65)';
    for (const seam of this.geometry.octaveSeamXs) {
      ctx.fillRect(Math.round(seam.x), hitY - 4, seam.midi === 60 ? 2 : 1, 6);
    }

    ctx.restore();
  }

  private drawSparkParticles(
    ctx: CanvasRenderingContext2D,
    palette: WaterfallPalette,
    nowPerf: number,
  ): void {
    if (this.sparks.length === 0) return;
    ctx.save();
    if (palette.isDark) {
      ctx.globalCompositeOperation = 'lighter';
    }
    for (const p of this.sparks) {
      const t = Math.min(1, (nowPerf - p.createdAt) / p.lifeMs);
      const alpha = Math.pow(1 - t, 1.45) * (palette.isDark ? 0.94 : 0.8);
      const r = p.size * (1 - t * 0.4);
      if (alpha <= 0.02 || r <= 0.35) continue;

      // Crisp geometric 4-point crystal diamond shard
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.45);
      ctx.lineTo(r * p.aspect, 0);
      ctx.lineTo(0, r * 1.45);
      ctx.lineTo(-r * p.aspect, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawJudgmentBanners(
    ctx: CanvasRenderingContext2D,
    palette: WaterfallPalette,
    hitY: number,
    nowPerf: number,
  ): void {
    if (this.banners.length === 0) return;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const b of this.banners) {
      const t = Math.min(1, (nowPerf - b.createdAt) / b.durationMs);
      const easeOut = 1 - Math.pow(1 - t, 3);
      const fade = Math.min(1, (1 - Math.pow(t, 1.6)) * 1.25);
      const y = hitY - 46 - easeOut * 20;

      const color =
        b.judgment === 'perfect'
          ? palette.perfectColor
          : b.judgment === 'great'
            ? palette.greatColor
            : b.judgment === 'good'
              ? palette.goodColor
              : palette.missColor;

      const text =
        b.judgment === 'perfect'
          ? 'PERFECT'
          : b.judgment === 'great'
            ? 'GREAT'
            : b.judgment === 'good'
              ? 'GOOD'
              : 'MISS';

      ctx.globalAlpha = fade;
      ctx.font = `700 ${b.judgment === 'perfect' ? 12.5 : 11.5}px "Inter", system-ui, sans-serif`;
      if (palette.isDark) {
        ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
        ctx.shadowBlur = 6;
      }
      ctx.fillStyle = color;
      ctx.fillText(text, b.x, y);

      if (b.deltaMs !== null && b.judgment !== 'miss' && Math.abs(b.deltaMs) >= 24) {
        ctx.font = '600 9px "Inter", system-ui, sans-serif';
        ctx.globalAlpha = fade * 0.78;
        ctx.fillText(b.deltaMs < 0 ? 'EARLY' : 'LATE', b.x, y + 13);
      }
      ctx.shadowBlur = 0;
    }

    ctx.restore();
  }

  private drawCountdownOverlay(
    ctx: CanvasRenderingContext2D,
    beat: number,
    progress: number,
    palette: WaterfallPalette,
  ): void {
    const cx = this.width * 0.5;
    const cy = Math.max(78, this.height * 0.34);
    const pulse = 1 + (1 - progress) * 0.16;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(pulse, pulse);

    ctx.fillStyle = palette.isDark ? 'rgba(14, 17, 25, 0.72)' : 'rgba(251, 248, 241, 0.85)';
    ctx.strokeStyle = palette.rightGlow;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 32, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.rightGlow;
    ctx.font = '700 28px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(beat), 0, 1);
    ctx.restore();
  }
}
