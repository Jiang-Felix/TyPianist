import {
  BASS_FLAT_POSITIONS,
  BASS_SHARP_POSITIONS,
  TREBLE_FLAT_POSITIONS,
  TREBLE_SHARP_POSITIONS,
} from '../core/chart/pitch';
import type {
  BeamGroup,
  CompiledChart,
  CompiledMeasure,
  CompiledNote,
  Hand,
  PlayableHitEvent,
  RestSymbol,
} from '../core/chart/types';
import type {
  FreeScrollMode,
  FreeSyncGuidance,
  HitJudgmentRecord,
  Judgment,
  NotationMode,
  PlayMode,
  ScoreTheme,
  ScoreViewMode,
} from '../core/game/types';
import {
  buildFlowLayout,
  buildSheetLayout,
  tickToFlowX,
  tickToSheetPos,
  type FlowLayout,
  type SheetLayout,
} from './layoutEngine';
import {
  BRAVURA_METRICS,
  drawGrandStaffBrace,
  ensureBravuraLoaded,
  getAccidentalGlyph,
  getDynamicGlyph,
  getFlagGlyph,
  getNoteheadGlyph,
  getRestGlyph,
  getTimeSigGlyphs,
  isBravuraLoaded,
  SMUFL,
} from './smufl';
import { stepCriticallyDampedSpring } from './waterfallRenderer';

export interface FreePlayRenderState {
  scrollMode: FreeScrollMode;
  playedEventIds: Set<string>;
  nextLeftEvent: PlayableHitEvent | null;
  nextRightEvent: PlayableHitEvent | null;
  syncGuidance: FreeSyncGuidance;
  leftMeasure: number;
  rightMeasure: number;
  totalMeasures: number;
  leftCursor: number;
  leftTotal: number;
  rightCursor: number;
  rightTotal: number;
}

export interface ScoreRenderState {
  playMode: PlayMode;
  notationMode: NotationMode;
  songTimeMs: number;
  playbackRate: number;
  waterfallSpeed: number;
  waterfallShowGrid: boolean;
  combo: number;
  isCountdown: boolean;
  countdownBeat: number;
  countdownProgress: number;
  viewMode: ScoreViewMode;
  theme: ScoreTheme;
  showHandColorsOnNotes: boolean;
  judgments: Map<string, HitJudgmentRecord>;
  freePlay?: FreePlayRenderState;
}

interface CenterJudgmentToast {
  hand: Hand;
  judgment: Judgment;
  deltaMs: number | null;
  createdAt: number;
  durationMs: number;
}

interface HitVfxBurst {
  id: number;
  createdAt: number;
  durationMs: number;
  hand: Hand;
  judgment: Judgment;
  deltaMs: number | null;
  tick: number;
  staffPositions: number[];
  notes: CompiledNote[];
  motes: Array<{ angle: number; speed: number; size: number }>;
  suppressText?: boolean;
}

interface Palette {
  paperBgTop: string;
  paperBgBottom: string;
  paperVignette: string;
  staffLine: string;
  barline: string;
  inkPrimary: string;
  inkMuted: string;
  inkFaint: string;
  activeMeasureFill: string;
  beatGuideLine: string;
  playheadCore: string;
  playheadGlow: string;
  leftInk: string;
  leftGlow: string;
  leftSpotlightBg: string;
  rightInk: string;
  rightGlow: string;
  rightSpotlightBg: string;
  perfectColor: string;
  greatColor: string;
  goodColor: string;
  missColor: string;
  sectionBadgeBg: string;
  sectionBadgeBorder: string;
  sectionBadgeText: string;
  headerShadow: string;
  dividerBg: string;
  dividerLine: string;
}

const IVORY_PALETTE: Palette = {
  paperBgTop: '#FBF8F1',
  paperBgBottom: '#F3EDE0',
  paperVignette: 'rgba(130, 108, 76, 0.08)',
  staffLine: 'rgba(34, 31, 27, 0.44)',
  barline: 'rgba(34, 31, 27, 0.56)',
  inkPrimary: '#1A1917',
  inkMuted: 'rgba(32, 30, 26, 0.62)',
  inkFaint: 'rgba(32, 30, 26, 0.28)',
  activeMeasureFill: 'rgba(218, 165, 78, 0.085)',
  beatGuideLine: 'rgba(34, 31, 27, 0.06)',
  playheadCore: '#D6891B',
  playheadGlow: 'rgba(222, 148, 42, 0.24)',
  leftInk: '#2563EB',
  leftGlow: 'rgba(37, 99, 235, 0.36)',
  leftSpotlightBg: 'rgba(37, 99, 235, 0.14)',
  rightInk: '#C97B12',
  rightGlow: 'rgba(217, 136, 28, 0.38)',
  rightSpotlightBg: 'rgba(217, 136, 28, 0.14)',
  perfectColor: '#C97D10',
  greatColor: '#0D9488',
  goodColor: '#B45309',
  missColor: '#DC2626',
  sectionBadgeBg: 'rgba(26, 25, 23, 0.06)',
  sectionBadgeBorder: 'rgba(26, 25, 23, 0.16)',
  sectionBadgeText: '#2A2723',
  headerShadow: 'rgba(20, 16, 10, 0.09)',
  dividerBg: 'rgba(228, 220, 204, 0.72)',
  dividerLine: 'rgba(42, 36, 28, 0.16)',
};

const MIDNIGHT_PALETTE: Palette = {
  paperBgTop: '#151821',
  paperBgBottom: '#11141C',
  paperVignette: 'rgba(0, 0, 0, 0.25)',
  staffLine: 'rgba(232, 226, 214, 0.32)',
  barline: 'rgba(232, 226, 214, 0.44)',
  inkPrimary: '#ECE7DC',
  inkMuted: 'rgba(236, 231, 220, 0.62)',
  inkFaint: 'rgba(236, 231, 220, 0.24)',
  activeMeasureFill: 'rgba(234, 184, 96, 0.065)',
  beatGuideLine: 'rgba(236, 231, 220, 0.05)',
  playheadCore: '#F4B858',
  playheadGlow: 'rgba(244, 184, 88, 0.26)',
  leftInk: '#5EA2FF',
  leftGlow: 'rgba(94, 162, 255, 0.42)',
  leftSpotlightBg: 'rgba(94, 162, 255, 0.16)',
  rightInk: '#F4B858',
  rightGlow: 'rgba(244, 184, 88, 0.44)',
  rightSpotlightBg: 'rgba(244, 184, 88, 0.16)',
  perfectColor: '#F6C468',
  greatColor: '#34D399',
  goodColor: '#FBBF24',
  missColor: '#F87171',
  sectionBadgeBg: 'rgba(255, 255, 255, 0.06)',
  sectionBadgeBorder: 'rgba(255, 255, 255, 0.15)',
  sectionBadgeText: '#E8E2D6',
  headerShadow: 'rgba(0, 0, 0, 0.45)',
  dividerBg: 'rgba(11, 13, 19, 0.78)',
  dividerLine: 'rgba(255, 255, 255, 0.1)',
};

/**
 * High-DPI Vector Grand Staff Engraving & Real-Time Sweeping Renderer.
 * Supports:
 * 1. Standard Mode: Flow Ribbon & Multi-System Concert Sheet Page sweeping
 * 2. Free Mode (Independent Scroll): Dedicated independently-scrolling Treble & Bass ribbons with next-note spotlights
 * 3. Free Mode (Synced Scroll): Unified Grand Staff with independent Gold & Sapphire hand spotlights
 */
export class GrandStaffRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private compiled: CompiledChart | null = null;
  private flowLayout: FlowLayout | null = null;
  private freeSplitFlowLayout: FlowLayout | null = null;
  private sheetLayout: SheetLayout | null = null;

  private width = 960;
  private height = 380;
  private dpr = 1;

  // Smooth critically-damped physical spring camera states
  private smoothSheetScrollY = 0;
  private smoothSheetScrollVel = 0;
  private smoothFlowCameraX = 0;
  private smoothFlowCameraVel = 0;
  private smoothFreeRightX = 0;
  private smoothFreeRightVel = 0;
  private smoothFreeLeftX = 0;
  private smoothFreeLeftVel = 0;
  private lastRenderPerfMs = 0;
  private lastCameraResetSongId = '';

  // Active hit VFX bursts + compact non-blocking center-gutter judgment toast
  private readonly bursts: HitVfxBurst[] = [];
  private latestGutterToast: CenterJudgmentToast | null = null;
  private burstSeq = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Unable to initialize 2D canvas context');
    this.ctx = context;
    void ensureBravuraLoaded();
  }

  public setChart(compiled: CompiledChart): void {
    this.compiled = compiled;
    this.bursts.length = 0;
    this.resetCamera();
    this.lastCameraResetSongId = compiled.chart.id;
    this.rebuildLayouts();
  }

  public resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.width = width;
    this.height = height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
    this.rebuildLayouts();
  }

  private getFlowSpace(): number {
    return Math.max(9.5, Math.min(13.2, this.height / 27));
  }

  private getFreeSplitSpace(): number {
    return Math.max(8.8, Math.min(12.2, this.height / 30));
  }

  private getVisibleSheetSystems(): number {
    return this.height >= 410 ? 2 : 1;
  }

  private getSheetSpace(): number {
    const visibleSystems = this.getVisibleSheetSystems();
    if (visibleSystems === 2) {
      return Math.max(6.8, Math.min(10.2, (this.height - 44) / 45.8));
    }
    return Math.max(8.0, Math.min(12.0, (this.height - 36) / 23.2));
  }

  private rebuildLayouts(): void {
    if (!this.compiled) return;
    this.flowLayout = buildFlowLayout(this.compiled, this.getFlowSpace());
    this.freeSplitFlowLayout = buildFlowLayout(this.compiled, this.getFreeSplitSpace());
    this.sheetLayout = buildSheetLayout(this.compiled, this.width, this.getSheetSpace());
  }

  public resetCamera(): void {
    this.smoothSheetScrollY = 0;
    this.smoothSheetScrollVel = 0;
    this.smoothFlowCameraX = 0;
    this.smoothFlowCameraVel = 0;
    this.smoothFreeRightX = 0;
    this.smoothFreeRightVel = 0;
    this.smoothFreeLeftX = 0;
    this.smoothFreeLeftVel = 0;
    this.bursts.length = 0;
    this.latestGutterToast = null;
  }

  public triggerHitEffect(record: HitJudgmentRecord): void {
    const motes: HitVfxBurst['motes'] = [];
    const moteCount =
      record.judgment === 'perfect' ? 10 : record.judgment === 'great' ? 6 : record.judgment === 'good' ? 4 : 0;
    for (let i = 0; i < moteCount; i++) {
      const baseAngle = (Math.PI * 2 * i) / moteCount + (Math.random() - 0.5) * 0.45;
      motes.push({
        angle: baseAngle,
        speed: 18 + Math.random() * 26,
        size: 1.5 + Math.random() * 2.2,
      });
    }

    const now = performance.now();
    this.bursts.push({
      id: ++this.burstSeq,
      createdAt: now,
      durationMs: record.judgment === 'miss' ? 360 : 480,
      hand: record.hand,
      judgment: record.judgment,
      deltaMs: record.deltaMs,
      tick: record.event.tick,
      staffPositions: record.event.notes.map((n) => n.engravedStaffPosition),
      notes: record.event.notes,
      motes,
      suppressText: true, // Judgment label is rendered in the open central gutter so it NEVER covers notes!
    });
    if (this.bursts.length > 52) {
      this.bursts.splice(0, this.bursts.length - 52);
    }

    this.latestGutterToast = {
      hand: record.hand,
      judgment: record.judgment,
      deltaMs: record.deltaMs,
      createdAt: now,
      durationMs: record.judgment === 'miss' ? 320 : 360,
    };
  }

  public triggerFreeHitEffect(event: PlayableHitEvent): void {
    const motes: HitVfxBurst['motes'] = [];
    for (let i = 0; i < 8; i++) {
      const baseAngle = (Math.PI * 2 * i) / 8 + (Math.random() - 0.5) * 0.4;
      motes.push({
        angle: baseAngle,
        speed: 16 + Math.random() * 24,
        size: 1.5 + Math.random() * 2.0,
      });
    }
    this.bursts.push({
      id: ++this.burstSeq,
      createdAt: performance.now(),
      durationMs: 560,
      hand: event.hand,
      judgment: 'perfect',
      deltaMs: null,
      tick: event.tick,
      staffPositions: event.notes.map((n) => n.engravedStaffPosition),
      notes: event.notes,
      motes,
      suppressText: true,
    });
    if (this.bursts.length > 52) {
      this.bursts.splice(0, this.bursts.length - 52);
    }
  }

  private posY(bottomLineY: number, staffPos: number, s: number): number {
    return bottomLineY - staffPos * (s * 0.5);
  }

  private springStep(
    current: number,
    velocity: number,
    target: number,
    dtSec: number,
    omega = 15,
  ): { value: number; velocity: number } {
    if (Math.abs(target - current) > 620) {
      return { value: target, velocity: 0 };
    }
    return stepCriticallyDampedSpring(current, velocity, target, dtSec, omega);
  }

  public render(state: ScoreRenderState): void {
    const ctx = this.ctx;
    const palette = state.theme === 'midnight' ? MIDNIGHT_PALETTE : IVORY_PALETTE;
    const nowPerf = performance.now();
    const dtSec = this.lastRenderPerfMs > 0 ? (nowPerf - this.lastRenderPerfMs) / 1000 : 1 / 60;
    this.lastRenderPerfMs = nowPerf;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 1. Concert Music Paper Backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, 0, this.height);
    bgGrad.addColorStop(0, palette.paperBgTop);
    bgGrad.addColorStop(1, palette.paperBgBottom);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, this.width, this.height);

    // Subtle top/bottom vignette evoking concert desk lighting
    const topVig = ctx.createLinearGradient(0, 0, 0, 26);
    topVig.addColorStop(0, palette.paperVignette);
    topVig.addColorStop(1, 'transparent');
    ctx.fillStyle = topVig;
    ctx.fillRect(0, 0, this.width, 26);

    const botVig = ctx.createLinearGradient(0, this.height - 28, 0, this.height);
    botVig.addColorStop(0, 'transparent');
    botVig.addColorStop(1, palette.paperVignette);
    ctx.fillStyle = botVig;
    ctx.fillRect(0, this.height - 28, this.width, 28);

    if (!this.compiled) {
      ctx.restore();
      return;
    }

    if (this.lastCameraResetSongId !== this.compiled.chart.id) {
      this.resetCamera();
      this.lastCameraResetSongId = this.compiled.chart.id;
    }

    // Prune expired hit bursts
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      if (nowPerf - this.bursts[i].createdAt > this.bursts[i].durationMs) {
        this.bursts.splice(i, 1);
      }
    }

    if (
      state.playMode === 'free' &&
      state.freePlay &&
      state.freePlay.scrollMode === 'independent'
    ) {
      this.renderFreeIndependentMode(ctx, this.compiled, state, state.freePlay, palette, nowPerf, dtSec);
    } else if (state.viewMode === 'flow') {
      this.renderFlowMode(ctx, this.compiled, state, palette, nowPerf, dtSec);
    } else {
      this.renderSheetMode(ctx, this.compiled, state, palette, nowPerf, dtSec);
    }

    // Restrained high-combo edge breathing atmosphere (never covers staff or notes)
    if (state.playMode === 'standard' && state.combo >= 15) {
      this.drawComboEdgeAtmosphere(ctx, state.combo, state.theme, nowPerf);
    }

    ctx.restore();
  }

  // ===========================================================================
  // FREE PLAY INDEPENDENT DUAL-STAFF RIBBON MODE
  // Upper Treble Staff & Lower Bass Staff scroll independently, each locked smoothly
  // onto its own hand's next-to-trigger note/chord with luminous breathing spotlights!
  // ===========================================================================
  private renderFreeIndependentMode(
    ctx: CanvasRenderingContext2D,
    compiled: CompiledChart,
    state: ScoreRenderState,
    free: FreePlayRenderState,
    palette: Palette,
    nowPerf: number,
    dtSec: number,
  ): void {
    const s = this.getFreeSplitSpace();
    if (!this.freeSplitFlowLayout) this.freeSplitFlowLayout = buildFlowLayout(compiled, s);
    const layout = this.freeSplitFlowLayout;

    const dividerH = 26;
    const halfH = (this.height - dividerH) * 0.5;
    const upperRect = { top: 0, bottom: halfH };
    const dividerTop = halfH;
    const lowerRect = { top: halfH + dividerH, bottom: this.height };

    const staffH = s * 4;
    const trebleTopY = upperRect.top + Math.max(s * 3.8, (halfH - staffH) * 0.54);
    const trebleBottomY = trebleTopY + staffH;

    const bassTopY = lowerRect.top + Math.max(s * 3.2, (halfH - staffH) * 0.45);
    const bassBottomY = bassTopY + staffH;

    const headerW = layout.headerWidth - s * 1.1; // slightly trimmer since single-clef per lane
    const scoreViewportStart = headerW;
    const scoreViewportWidth = Math.max(200, this.width - scoreViewportStart);
    const focusOffsetX = Math.min(240, scoreViewportWidth * 0.24);
    const maxScrollX = Math.max(0, layout.totalWidth - scoreViewportWidth + s * 6);

    // Independent Target Cameras for Right Hand (Treble) and Left Hand (Bass)
    const rightFocusTick = free.nextRightEvent ? free.nextRightEvent.tick : compiled.totalTicks;
    const leftFocusTick = free.nextLeftEvent ? free.nextLeftEvent.tick : compiled.totalTicks;

    const rightTargetWorldX = tickToFlowX(rightFocusTick, compiled, layout);
    const leftTargetWorldX = tickToFlowX(leftFocusTick, compiled, layout);

    const targetRightCam = Math.max(0, Math.min(maxScrollX, rightTargetWorldX - focusOffsetX));
    const targetLeftCam = Math.max(0, Math.min(maxScrollX, leftTargetWorldX - focusOffsetX));

    const stepRight = this.springStep(this.smoothFreeRightX, this.smoothFreeRightVel, targetRightCam, dtSec, 17);
    this.smoothFreeRightX = stepRight.value;
    this.smoothFreeRightVel = stepRight.velocity;

    const stepLeft = this.springStep(this.smoothFreeLeftX, this.smoothFreeLeftVel, targetLeftCam, dtSec, 17);
    this.smoothFreeLeftX = stepLeft.value;
    this.smoothFreeLeftVel = stepLeft.velocity;

    const renderSingleStaffLane = (
      hand: Hand,
      clipTop: number,
      clipBottom: number,
      staffTopY: number,
      staffBottomY: number,
      camX: number,
      nextEvent: PlayableHitEvent | null,
      focusTick: number,
    ) => {
      const worldToScreenX = (wx: number) => scoreViewportStart + (wx - camX);
      const visLeft = camX - s * 14;
      const visRight = camX + scoreViewportWidth + s * 14;

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, clipTop, this.width, clipBottom - clipTop);
      ctx.clip();

      // Continuous 5-line single staff
      this.drawSingleStaffLines(ctx, 18, this.width - 14, staffTopY, s, palette.staffLine);

      // Clip scrolling measure body to right of sticky clef header
      ctx.save();
      ctx.beginPath();
      ctx.rect(scoreViewportStart - 2, clipTop, this.width - scoreViewportStart + 4, clipBottom - clipTop);
      ctx.clip();

      // Measure contents for this single hand
      for (let i = 0; i < compiled.measures.length; i++) {
        const m = compiled.measures[i];
        const box = layout.measures[i];
        if (box.xEnd < visLeft || box.xStart > visRight) continue;

        const sxStart = worldToScreenX(box.xStart);
        const sxEnd = worldToScreenX(box.xEnd);
        const sxContentStart = worldToScreenX(box.xContentStart);
        const sxContentEnd = worldToScreenX(box.xContentEnd);

        const isActiveM = nextEvent ? nextEvent.measureIndex === m.index : false;
        if (isActiveM) {
          ctx.fillStyle = hand === 'right' ? palette.rightSpotlightBg : palette.leftSpotlightBg;
          ctx.globalAlpha = 0.42;
          ctx.fillRect(sxStart, staffTopY - s * 1.4, sxEnd - sxStart, staffH + s * 2.8);
          ctx.globalAlpha = 1;
        }

        this.drawSingleHandMeasureContents(
          ctx,
          compiled,
          m,
          hand,
          sxStart,
          sxContentStart,
          sxContentEnd,
          sxEnd,
          staffTopY,
          staffBottomY,
          s,
          state,
          palette,
          i === compiled.measures.length - 1,
          i > 0,
        );
      }

      // Phrase slurs for this hand
      this.drawSingleHandSlursFlow(
        ctx,
        compiled,
        layout,
        hand,
        worldToScreenX,
        visLeft,
        visRight,
        staffBottomY,
        s,
        palette,
      );

      // Next-Note Luminous Focus Beam & Breathing Spotlight Halos
      if (nextEvent) {
        const fx = worldToScreenX(tickToFlowX(nextEvent.tick, compiled, layout));
        this.drawFreeFocusSpotlight(
          ctx,
          hand,
          fx,
          staffTopY,
          staffBottomY,
          nextEvent,
          s,
          palette,
          nowPerf,
        );
      }

      // Hit bursts for this hand only
      for (const burst of this.bursts) {
        if (burst.hand !== hand) continue;
        const bx = worldToScreenX(tickToFlowX(burst.tick, compiled, layout));
        if (bx < scoreViewportStart - 40 || bx > this.width + 40) continue;
        this.drawHitBurst(
          ctx,
          burst,
          bx,
          hand === 'right' ? staffBottomY : -9999,
          hand === 'left' ? staffBottomY : -9999,
          s,
          palette,
          nowPerf,
        );
      }

      ctx.restore(); // end scrolling body clip

      // Sticky Single-Clef Left Header
      this.drawSingleClefStickyHeader(
        ctx,
        compiled,
        hand,
        headerW,
        clipTop,
        clipBottom,
        staffTopY,
        staffBottomY,
        s,
        palette,
        focusTick,
      );

      ctx.restore(); // end lane clip
    };

    // Draw Upper Right-Hand Treble Lane
    renderSingleStaffLane(
      'right',
      upperRect.top,
      upperRect.bottom,
      trebleTopY,
      trebleBottomY,
      this.smoothFreeRightX,
      free.nextRightEvent,
      rightFocusTick,
    );

    // Draw Lower Left-Hand Bass Lane
    renderSingleStaffLane(
      'left',
      lowerRect.top,
      lowerRect.bottom,
      bassTopY,
      bassBottomY,
      this.smoothFreeLeftX,
      free.nextLeftEvent,
      leftFocusTick,
    );

    // Draw Sleek Center Alignment Divider Strip
    this.drawFreeCenterDivider(
      ctx,
      dividerTop,
      dividerH,
      scoreViewportStart + focusOffsetX,
      free,
      palette,
      nowPerf,
    );
  }

  private drawFreeCenterDivider(
    ctx: CanvasRenderingContext2D,
    topY: number,
    height: number,
    focusX: number,
    free: FreePlayRenderState,
    palette: Palette,
    nowPerf: number,
  ): void {
    const midY = topY + height * 0.5;
    ctx.save();
    ctx.fillStyle = palette.dividerBg;
    ctx.fillRect(0, topY, this.width, height);

    // Crisp top & bottom hairline rules
    ctx.fillStyle = palette.dividerLine;
    ctx.fillRect(0, topY, this.width, 1);
    ctx.fillRect(0, topY + height - 1, this.width, 1);

    // Left lane status: RH vs LH bar/hit indicators
    ctx.font = '600 11px "Inter", "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    ctx.fillStyle = palette.rightInk;
    ctx.fillText(
      `右手高音 · 第 ${free.rightMeasure} 小节 (${free.rightCursor}/${free.rightTotal})`,
      22,
      midY,
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = palette.leftInk;
    ctx.fillText(
      `左手低音 · 第 ${free.leftMeasure} 小节 (${free.leftCursor}/${free.leftTotal})`,
      this.width - 22,
      midY,
    );

    // Center guidance pill anchored visually near the focus column!
    const pillX = Math.max(260, Math.min(this.width - 260, focusX));
    let badgeText = '◆ 双手同时触发';
    let badgeColor = palette.playheadCore;
    if (free.syncGuidance === 'left-first') {
      badgeText = '↓ 下一步：左手先行';
      badgeColor = palette.leftInk;
    } else if (free.syncGuidance === 'right-first') {
      badgeText = '↑ 下一步：右手先行';
      badgeColor = palette.rightInk;
    } else if (free.syncGuidance === 'done') {
      badgeText = '✓ 全曲自由演奏完成';
      badgeColor = palette.greatColor;
    }

    const pulse = free.syncGuidance === 'together' ? 0.8 + 0.2 * Math.sin(nowPerf / 220) : 1;
    const textW = ctx.measureText(badgeText).width;
    const padX = 12;
    const pillW = textW + padX * 2;
    const pillH = 20;

    ctx.globalAlpha = pulse;
    ctx.fillStyle =
      free.syncGuidance === 'left-first'
        ? palette.leftSpotlightBg
        : free.syncGuidance === 'right-first'
          ? palette.rightSpotlightBg
          : palette.activeMeasureFill;
    ctx.strokeStyle = badgeColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(pillX - pillW * 0.5, midY - pillH * 0.5, pillW, pillH, 999);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = badgeColor;
    ctx.fillText(badgeText, pillX, midY + 0.5);

    ctx.restore();
  }

  private drawSingleClefStickyHeader(
    ctx: CanvasRenderingContext2D,
    compiled: CompiledChart,
    hand: Hand,
    headerW: number,
    clipTop: number,
    clipBottom: number,
    staffTopY: number,
    staffBottomY: number,
    s: number,
    palette: Palette,
    focusTick: number,
  ): void {
    const vertGrad = ctx.createLinearGradient(0, clipTop, 0, clipBottom);
    vertGrad.addColorStop(0, palette.paperBgTop);
    vertGrad.addColorStop(1, palette.paperBgBottom);
    ctx.fillStyle = vertGrad;
    ctx.fillRect(0, clipTop, headerW - 4, clipBottom - clipTop);

    const shadowGrad = ctx.createLinearGradient(headerW - 4, 0, headerW + 18, 0);
    shadowGrad.addColorStop(0, palette.headerShadow);
    shadowGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = shadowGrad;
    ctx.fillRect(headerW - 4, clipTop, 22, clipBottom - clipTop);

    const leftEdge = 24;
    this.drawSingleStaffLines(ctx, leftEdge, headerW - 2, staffTopY, s, palette.staffLine);

    // Colored vertical staff rail marking Hand identity
    ctx.fillStyle = hand === 'right' ? palette.rightInk : palette.leftInk;
    ctx.fillRect(leftEdge - 2, staffTopY, 3, s * 4);

    const activeMeasure =
      compiled.measures.find((m) => focusTick >= m.startTick && focusTick < m.endTick) ??
      compiled.measures[compiled.measures.length - 1] ??
      compiled.measures[0];

    const startX = leftEdge + s * 0.85;
    const fifths = activeMeasure.keySignature.fifths;
    const timeSig = activeMeasure.timeSignature;

    ctx.save();
    ctx.fillStyle = palette.inkPrimary;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';

    if (isBravuraLoaded()) {
      ctx.font = `${s * 4}px "Bravura"`;
      if (hand === 'right') {
        ctx.fillText(SMUFL.gClef, startX, this.posY(staffBottomY, 2, s));
      } else {
        ctx.fillText(SMUFL.fClef, startX + s * 0.12, this.posY(staffBottomY, 6, s));
      }

      let cursorX = startX + s * 3.45;
      if (fifths !== 0) {
        const isSharp = fifths > 0;
        const glyph = isSharp ? SMUFL.accidentalSharp : SMUFL.accidentalFlat;
        const count = Math.min(7, Math.abs(fifths));
        const positions =
          hand === 'right'
            ? isSharp
              ? TREBLE_SHARP_POSITIONS
              : TREBLE_FLAT_POSITIONS
            : isSharp
              ? BASS_SHARP_POSITIONS
              : BASS_FLAT_POSITIONS;
        for (let i = 0; i < count; i++) {
          ctx.fillText(glyph, cursorX, this.posY(staffBottomY, positions[i], s));
          cursorX += s * 1.02;
        }
        cursorX += s * 0.45;
      }

      ctx.textAlign = 'center';
      const tsX = cursorX + s * 1.0;
      ctx.fillText(getTimeSigGlyphs(timeSig.numerator), tsX, this.posY(staffBottomY, 6, s));
      ctx.fillText(getTimeSigGlyphs(timeSig.denominator), tsX, this.posY(staffBottomY, 2, s));
    }

    ctx.restore();
  }

  private drawSingleHandMeasureContents(
    ctx: CanvasRenderingContext2D,
    compiled: CompiledChart,
    measure: CompiledMeasure,
    hand: Hand,
    xStart: number,
    xContentStart: number,
    xContentEnd: number,
    xEnd: number,
    staffTopY: number,
    staffBottomY: number,
    s: number,
    state: ScoreRenderState,
    palette: Palette,
    isFinalMeasure: boolean,
    allowInlineSignatures: boolean,
  ): void {
    const measureLenTicks = Math.max(1, measure.endTick - measure.startTick);
    const tickToX = (tick: number) =>
      xContentStart + ((tick - measure.startTick) / measureLenTicks) * (xContentEnd - xContentStart);

    // Subtle beat pulse hairlines
    const beatTicks = Math.round((4 / measure.timeSignature.denominator) * compiled.ppq);
    ctx.save();
    ctx.strokeStyle = palette.beatGuideLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let b = 1; b < measure.timeSignature.numerator; b++) {
      const bx = Math.round(tickToX(measure.startTick + b * beatTicks)) + 0.5;
      ctx.moveTo(bx, staffTopY);
      ctx.lineTo(bx, staffBottomY);
    }
    ctx.stroke();
    ctx.restore();

    // Measure number
    ctx.save();
    ctx.font = `500 ${Math.max(9.5, Math.round(s * 1.0))}px "Inter", system-ui, sans-serif`;
    ctx.fillStyle = palette.inkFaint;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(String(measure.number), xStart + 4, staffTopY - s * 0.6);
    ctx.restore();

    // Section badge + Rubato/Tempo expression label (show cleanly on upper Treble lane)
    let singleLaneSectionRightX = xStart;
    if (hand === 'right' && measure.section) {
      ctx.save();
      const badgeY = staffTopY - s * 2.25;
      const labelText = `${measure.section.label}  ${measure.section.name}`;
      ctx.font = `600 ${Math.max(10, Math.round(s * 1.02))}px "Inter", "PingFang SC", "Microsoft YaHei", sans-serif`;
      const textW = ctx.measureText(labelText).width;
      const padX = 7;
      const boxH = Math.max(16, s * 1.65);
      const boxX = xStart + 3;
      const boxY = badgeY - boxH + 3;
      singleLaneSectionRightX = boxX + textW + padX * 2;

      ctx.fillStyle = palette.sectionBadgeBg;
      ctx.strokeStyle = palette.sectionBadgeBorder;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, textW + padX * 2, boxH, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = palette.sectionBadgeText;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelText, boxX + padX, boxY + boxH * 0.52);
      ctx.restore();
    }

    if (hand === 'right' && measure.tempoChange) {
      ctx.save();
      const tempoX = measure.section ? singleLaneSectionRightX + 9 : xStart + s * 2.1;
      const tempoY = staffTopY - s * 2.05;
      const tc = measure.tempoChange;
      const lblLower = tc.label?.toLowerCase() ?? '';
      const isRit = lblLower.includes('rit') || lblLower.includes('adagio') || lblLower.includes('lento') || lblLower.includes('morendo');
      const isAccel = lblLower.includes('accel') || lblLower.includes('presto') || lblLower.includes('vivace') || lblLower.includes('stringendo');

      ctx.fillStyle = isRit ? palette.leftInk : isAccel ? palette.rightInk : palette.inkMuted;
      ctx.font = `italic 600 ${Math.max(9.5, Math.round(s * 0.98))}px Georgia, serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      const label = tc.label
        ? `${tc.label}  ♩ = ${Math.round(tc.bpm)}`
        : tc.curve === 'linear'
          ? `rit. ♩ = ${Math.round(tc.bpm)}`
          : `♩ = ${Math.round(tc.bpm)}`;
      ctx.fillText(label, tempoX, tempoY);
      ctx.restore();
    }

    // Inline key/time changes mid-piece
    if (allowInlineSignatures && (measure.showKeySignature || measure.showTimeSignature) && isBravuraLoaded()) {
      let cx = xStart + s * 0.65;
      ctx.save();
      ctx.fillStyle = palette.inkPrimary;
      ctx.font = `${s * 4}px "Bravura"`;
      ctx.textBaseline = 'alphabetic';
      if (measure.showKeySignature && measure.keySignature.fifths !== 0) {
        const isSharp = measure.keySignature.fifths > 0;
        const glyph = isSharp ? SMUFL.accidentalSharp : SMUFL.accidentalFlat;
        const count = Math.min(7, Math.abs(measure.keySignature.fifths));
        const pos =
          hand === 'right'
            ? isSharp
              ? TREBLE_SHARP_POSITIONS
              : TREBLE_FLAT_POSITIONS
            : isSharp
              ? BASS_SHARP_POSITIONS
              : BASS_FLAT_POSITIONS;
        for (let i = 0; i < count; i++) {
          ctx.fillText(glyph, cx, this.posY(staffBottomY, pos[i], s));
          cx += s * 1.0;
        }
        cx += s * 0.4;
      }
      if (measure.showTimeSignature) {
        ctx.textAlign = 'center';
        const tx = cx + s * 0.9;
        ctx.fillText(getTimeSigGlyphs(measure.timeSignature.numerator), tx, this.posY(staffBottomY, 6, s));
        ctx.fillText(getTimeSigGlyphs(measure.timeSignature.denominator), tx, this.posY(staffBottomY, 2, s));
      }
      ctx.restore();
    }

    // Dynamics on Treble lane bottom margin
    if (hand === 'right' && measure.dynamics.length > 0 && isBravuraLoaded()) {
      ctx.save();
      ctx.font = `${s * 3.0}px "Bravura"`;
      ctx.fillStyle = palette.inkMuted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      for (const dyn of measure.dynamics) {
        ctx.fillText(getDynamicGlyph(dyn.level), tickToX(dyn.tick), staffBottomY + s * 2.4);
      }
      ctx.restore();
    }

    // Pedal markings on Bass lane bottom margin
    if (hand === 'left' && measure.pedals.length > 0) {
      const pedY = staffBottomY + s * 2.85;
      ctx.save();
      ctx.strokeStyle = palette.inkFaint;
      ctx.fillStyle = palette.inkMuted;
      ctx.lineWidth = Math.max(0.9, s * 0.11);
      for (const ped of measure.pedals) {
        const px1 = tickToX(ped.startTick);
        const px2 = tickToX(ped.endTick);
        if (ped.isStart && isBravuraLoaded()) {
          ctx.font = `${s * 2.85}px "Bravura"`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(SMUFL.pedalMark, px1 - s * 0.45, pedY + s * 0.2);
        }
        const lineStart = ped.isStart ? px1 + s * 2.95 : xStart;
        const lineEnd = ped.isEnd ? px2 - s * 1.0 : xEnd;
        if (lineEnd > lineStart + 6) {
          ctx.beginPath();
          ctx.setLineDash([3, 3]);
          ctx.moveTo(lineStart, pedY - s * 0.42);
          ctx.lineTo(lineEnd, pedY - s * 0.42);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        if (ped.isEnd && isBravuraLoaded()) {
          ctx.font = `${s * 2.6}px "Bravura"`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(SMUFL.pedalUp, px2 - s * 0.25, pedY + s * 0.12);
        }
      }
      ctx.restore();
    }

    // Rests
    const rests = hand === 'right' ? measure.rightRests : measure.leftRests;
    for (const r of rests) {
      this.drawRest(ctx, r, tickToX, xContentStart, xContentEnd, staffBottomY, s, palette.inkMuted);
    }

    // Beams belonging to this hand
    const handBeams = measure.beams.filter((b) => b.hand === hand);
    const beamedNoteIds = new Set<string>();
    for (const b of handBeams) {
      for (const col of b.columns) {
        for (const n of col.notes) beamedNoteIds.add(n.note.id);
      }
    }

    const handNotes = hand === 'right' ? measure.rightNotes : measure.leftNotes;
    this.drawInlineClefs(ctx, measure, hand, tickToX, staffBottomY, s, palette);
    this.drawHandNotesInMeasure(
      ctx,
      handNotes,
      tickToX,
      staffBottomY,
      s,
      beamedNoteIds,
      state,
      palette,
    );

    for (const b of handBeams) {
      this.drawBeamGroup(ctx, b, tickToX, staffBottomY, s, state, palette);
    }

    this.drawOctaveBrackets(
      ctx,
      measure,
      hand,
      tickToX,
      xStart,
      xEnd,
      staffTopY,
      staffBottomY,
      s,
      palette,
    );

    // Barline
    ctx.save();
    ctx.fillStyle = palette.barline;
    const thinW = Math.max(1.1, s * BRAVURA_METRICS.thinBarlineThickness);
    if (isFinalMeasure) {
      const thickW = Math.max(3.2, s * BRAVURA_METRICS.thickBarlineThickness);
      const sep = Math.max(2.5, s * BRAVURA_METRICS.barlineSeparation);
      ctx.fillStyle = palette.inkPrimary;
      ctx.fillRect(xEnd - thickW, staffTopY, thickW, staffBottomY - staffTopY);
      ctx.fillRect(xEnd - thickW - sep - thinW, staffTopY, thinW, staffBottomY - staffTopY);
    } else {
      ctx.fillRect(Math.round(xEnd - thinW * 0.5), staffTopY, thinW, staffBottomY - staffTopY);
    }
    ctx.restore();
  }

  private drawFreeFocusSpotlight(
    ctx: CanvasRenderingContext2D,
    hand: Hand,
    x: number,
    staffTopY: number,
    staffBottomY: number,
    nextEvent: PlayableHitEvent,
    s: number,
    palette: Palette,
    nowPerf: number,
  ): void {
    const color = hand === 'right' ? palette.rightInk : palette.leftInk;
    const glowBg = hand === 'right' ? palette.rightSpotlightBg : palette.leftSpotlightBg;
    const breathe = 0.5 + 0.5 * Math.sin(nowPerf / 230);
    const rx = Math.round(x) + 0.5;

    ctx.save();

    // Soft vertical focus column aura
    const colGrad = ctx.createLinearGradient(rx - 20, 0, rx + 20, 0);
    colGrad.addColorStop(0, 'rgba(0,0,0,0)');
    colGrad.addColorStop(0.5, glowBg);
    colGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = colGrad;
    ctx.fillRect(rx - 20, staffTopY - s * 2.2, 40, staffBottomY - staffTopY + s * 4.4);

    // Subtle crisp vertical pointer hairline
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.45 + breathe * 0.25;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(rx, staffTopY - s * 1.9);
    ctx.lineTo(rx, staffBottomY + s * 1.9);
    ctx.stroke();

    // Jewel pointer diamond at outer edge
    const jewelY = hand === 'right' ? staffTopY - s * 2.2 : staffBottomY + s * 2.2;
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(rx, jewelY - 4.5);
    ctx.lineTo(rx + 4.5, jewelY);
    ctx.lineTo(rx, jewelY + 4.5);
    ctx.lineTo(rx - 4.5, jewelY);
    ctx.closePath();
    ctx.fill();

    // Breathing concentric spotlight rings around EVERY notehead in the next chord!
    for (const cn of nextEvent.notes) {
      const ny = this.posY(staffBottomY, cn.engravedStaffPosition, s);
      const outerR = s * (1.15 + breathe * 0.36);

      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.45 + breathe * 0.4;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(x, ny, outerR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = glowBg;
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.arc(x, ny, s * 0.96, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  // ===========================================================================
  // FLOW RIBBON MODE (Standard Mode + Synced Free Mode)
  // ===========================================================================
  private renderFlowMode(
    ctx: CanvasRenderingContext2D,
    compiled: CompiledChart,
    state: ScoreRenderState,
    palette: Palette,
    nowPerf: number,
    dtSec: number,
  ): void {
    const s = this.getFlowSpace();
    if (!this.flowLayout) this.flowLayout = buildFlowLayout(compiled, s);
    const layout = this.flowLayout;

    const trebleHeight = s * 4;
    const staffGap = s * 7.4;
    const totalGrandHeight = trebleHeight + staffGap + trebleHeight;
    const topMargin = Math.max(s * 4.4, (this.height - totalGrandHeight) * 0.49);

    const trebleTopY = topMargin;
    const trebleBottomY = trebleTopY + trebleHeight;
    const bassTopY = trebleBottomY + staffGap;
    const bassBottomY = bassTopY + trebleHeight;

    const isFreeSynced = state.playMode === 'free' && state.freePlay !== undefined;

    let focusTick: number;
    if (isFreeSynced && state.freePlay) {
      const nextL = state.freePlay.nextLeftEvent;
      const nextR = state.freePlay.nextRightEvent;
      if (nextL && nextR) focusTick = Math.min(nextL.tick, nextR.tick);
      else if (nextL) focusTick = nextL.tick;
      else if (nextR) focusTick = nextR.tick;
      else focusTick = compiled.totalTicks;
    } else {
      focusTick = compiled.msToTick(state.songTimeMs);
    }

    const playheadWorldX = tickToFlowX(focusTick, compiled, layout);

    const scoreViewportStart = layout.headerWidth;
    const scoreViewportWidth = Math.max(200, this.width - scoreViewportStart);
    const idealPlayheadScreenOffset = Math.min(260, scoreViewportWidth * 0.25);

    const maxScrollX = Math.max(0, layout.totalWidth - scoreViewportWidth + s * 6);
    const targetCameraX = Math.max(0, Math.min(maxScrollX, playheadWorldX - idealPlayheadScreenOffset));

    const flowStep = this.springStep(
      this.smoothFlowCameraX,
      this.smoothFlowCameraVel,
      targetCameraX,
      dtSec,
      isFreeSynced ? 16 : 22,
    );
    this.smoothFlowCameraX = flowStep.value;
    this.smoothFlowCameraVel = flowStep.velocity;

    const worldToScreenX = (wx: number) => scoreViewportStart + (wx - this.smoothFlowCameraX);
    const playheadScreenX = worldToScreenX(playheadWorldX);

    this.drawStaffLines(ctx, 18, this.width - 14, trebleTopY, bassTopY, s, palette.staffLine);

    ctx.save();
    ctx.beginPath();
    ctx.rect(scoreViewportStart - 2, 0, this.width - scoreViewportStart + 4, this.height);
    ctx.clip();

    const visLeftWorld = this.smoothFlowCameraX - s * 14;
    const visRightWorld = this.smoothFlowCameraX + scoreViewportWidth + s * 14;

    for (let i = 0; i < compiled.measures.length; i++) {
      const m = compiled.measures[i];
      const box = layout.measures[i];
      if (box.xEnd < visLeftWorld || box.xStart > visRightWorld) continue;

      const sxStart = worldToScreenX(box.xStart);
      const sxEnd = worldToScreenX(box.xEnd);
      const sxContentStart = worldToScreenX(box.xContentStart);
      const sxContentEnd = worldToScreenX(box.xContentEnd);

      const isActiveMeasure = isFreeSynced
        ? focusTick >= m.startTick && focusTick < m.endTick
        : state.songTimeMs >= m.startMs && state.songTimeMs < m.endMs;

      if (isActiveMeasure) {
        ctx.fillStyle = palette.activeMeasureFill;
        ctx.fillRect(
          sxStart,
          trebleTopY - s * 1.4,
          sxEnd - sxStart,
          bassBottomY - trebleTopY + s * 2.8,
        );
      }

      this.drawMeasureContents(
        ctx,
        compiled,
        m,
        sxStart,
        sxContentStart,
        sxContentEnd,
        sxEnd,
        trebleTopY,
        trebleBottomY,
        bassTopY,
        bassBottomY,
        s,
        state,
        palette,
        i === compiled.measures.length - 1,
        i > 0,
      );
    }

    this.drawSlursAndTiesFlow(
      ctx,
      compiled,
      layout,
      worldToScreenX,
      visLeftWorld,
      visRightWorld,
      trebleBottomY,
      bassBottomY,
      s,
      palette,
    );

    if (isFreeSynced && state.freePlay) {
      // Draw independent Gold & Sapphire spotlights directly on the unified Grand Staff!
      if (state.freePlay.nextRightEvent) {
        const rx = worldToScreenX(tickToFlowX(state.freePlay.nextRightEvent.tick, compiled, layout));
        this.drawFreeFocusSpotlight(
          ctx,
          'right',
          rx,
          trebleTopY,
          trebleBottomY,
          state.freePlay.nextRightEvent,
          s,
          palette,
          nowPerf,
        );
      }
      if (state.freePlay.nextLeftEvent) {
        const lx = worldToScreenX(tickToFlowX(state.freePlay.nextLeftEvent.tick, compiled, layout));
        this.drawFreeFocusSpotlight(
          ctx,
          'left',
          lx,
          bassTopY,
          bassBottomY,
          state.freePlay.nextLeftEvent,
          s,
          palette,
          nowPerf,
        );
      }
    } else {
      this.drawPlayhead(
        ctx,
        playheadScreenX,
        trebleTopY - s * 2.6,
        bassBottomY + s * 2.4,
        palette,
        state,
      );
    }

    for (const burst of this.bursts) {
      const bx = worldToScreenX(tickToFlowX(burst.tick, compiled, layout));
      if (bx < scoreViewportStart - 40 || bx > this.width + 40) continue;
      this.drawHitBurst(ctx, burst, bx, trebleBottomY, bassBottomY, s, palette, nowPerf);
    }

    if (!isFreeSynced) {
      const gutterX = Math.max(scoreViewportStart + 72, Math.min(this.width - 72, playheadScreenX));
      this.drawCenterGutterJudgment(ctx, gutterX, (trebleBottomY + bassTopY) * 0.5, palette, nowPerf);
    }

    ctx.restore();

    this.drawStickyFlowHeader(
      ctx,
      compiled,
      layout,
      trebleTopY,
      trebleBottomY,
      bassTopY,
      bassBottomY,
      s,
      palette,
      focusTick,
    );
  }

  private drawStickyFlowHeader(
    ctx: CanvasRenderingContext2D,
    compiled: CompiledChart,
    layout: FlowLayout,
    trebleTopY: number,
    trebleBottomY: number,
    bassTopY: number,
    bassBottomY: number,
    s: number,
    palette: Palette,
    currentTick: number,
  ): void {
    const headerW = layout.headerWidth;

    ctx.save();
    const vertGrad = ctx.createLinearGradient(0, 0, 0, this.height);
    vertGrad.addColorStop(0, palette.paperBgTop);
    vertGrad.addColorStop(1, palette.paperBgBottom);
    ctx.fillStyle = vertGrad;
    ctx.fillRect(0, 0, headerW - 4, this.height);

    const shadowGrad = ctx.createLinearGradient(headerW - 4, 0, headerW + 18, 0);
    shadowGrad.addColorStop(0, palette.headerShadow);
    shadowGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = shadowGrad;
    ctx.fillRect(headerW - 4, trebleTopY - s * 2.5, 22, bassBottomY - trebleTopY + s * 5);
    ctx.restore();

    const leftEdge = 24;
    this.drawStaffLines(ctx, leftEdge, headerW - 2, trebleTopY, bassTopY, s, palette.staffLine);

    ctx.fillStyle = palette.inkPrimary;
    ctx.fillRect(leftEdge, trebleTopY, Math.max(1.4, s * 0.16), bassBottomY - trebleTopY);
    drawGrandStaffBrace(ctx, leftEdge - 3, trebleTopY, bassBottomY, palette.inkPrimary);

    const activeMeasure =
      compiled.measures.find((m) => currentTick >= m.startTick && currentTick < m.endTick) ??
      compiled.measures[compiled.measures.length - 1] ??
      compiled.measures[0];

    this.drawClefKeyTimeHeader(
      ctx,
      leftEdge + s * 0.9,
      trebleBottomY,
      bassBottomY,
      s,
      activeMeasure.keySignature.fifths,
      activeMeasure.timeSignature,
      true,
      palette.inkPrimary,
    );

    ctx.save();
    ctx.fillStyle = palette.rightInk;
    ctx.beginPath();
    ctx.arc(leftEdge - 14, trebleTopY + s * 2, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = palette.leftInk;
    ctx.beginPath();
    ctx.arc(leftEdge - 14, bassTopY + s * 2, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // ===========================================================================
  // SHEET PAGE MODE (2-System Concert Engraving + Sweeping Playhead / Free Spotlights)
  // ===========================================================================
  private renderSheetMode(
    ctx: CanvasRenderingContext2D,
    compiled: CompiledChart,
    state: ScoreRenderState,
    palette: Palette,
    nowPerf: number,
    dtSec: number,
  ): void {
    const s = this.getSheetSpace();
    if (!this.sheetLayout) this.sheetLayout = buildSheetLayout(compiled, this.width, s);
    const layout = this.sheetLayout;

    const isFreeSynced = state.playMode === 'free' && state.freePlay !== undefined;
    let currentTick: number;
    if (isFreeSynced && state.freePlay) {
      const nextL = state.freePlay.nextLeftEvent;
      const nextR = state.freePlay.nextRightEvent;
      if (nextL && nextR) currentTick = Math.min(nextL.tick, nextR.tick);
      else if (nextL) currentTick = nextL.tick;
      else if (nextR) currentTick = nextR.tick;
      else currentTick = compiled.totalTicks;
    } else {
      currentTick = compiled.msToTick(state.songTimeMs);
    }

    const playPos = tickToSheetPos(currentTick, compiled, layout);

    const visibleSystems = this.getVisibleSheetSystems();
    const stride = layout.systemHeight + layout.systemGap;
    const totalBandH =
      visibleSystems === 2 ? layout.systemHeight * 2 + layout.systemGap : layout.systemHeight;
    const topPad = Math.max(s * 3.8 + 14, (this.height - totalBandH) * 0.5);

    const maxSystemScroll = Math.max(0, (layout.systems.length - visibleSystems) * stride);
    const targetScrollY = Math.max(0, Math.min(maxSystemScroll, playPos.systemIndex * stride));

    const sheetStep = this.springStep(this.smoothSheetScrollY, this.smoothSheetScrollVel, targetScrollY, dtSec, 11.5);
    this.smoothSheetScrollY = sheetStep.value;
    this.smoothSheetScrollVel = sheetStep.velocity;

    const trebleH = s * 4;
    const staffGap = s * 6.8;

    // Only draw systems strictly aligned to the visible page band (plus 1 transitioning neighbor during spring turn)
    const activeFirstSys = Math.floor(this.smoothSheetScrollY / Math.max(1, stride));
    const isTransitioning = Math.abs(this.smoothSheetScrollY - targetScrollY) > 1.5;

    for (const sys of layout.systems) {
      if (!isTransitioning) {
        if (sys.systemIndex < activeFirstSys || sys.systemIndex >= activeFirstSys + visibleSystems) {
          continue;
        }
      } else {
        if (sys.systemIndex < activeFirstSys - 1 || sys.systemIndex > activeFirstSys + visibleSystems) {
          continue;
        }
      }

      const sysTopY = topPad + sys.systemIndex * stride - this.smoothSheetScrollY;
      const trebleTopY = sysTopY;
      const trebleBottomY = trebleTopY + trebleH;
      const bassTopY = trebleBottomY + staffGap;
      const bassBottomY = bassTopY + trebleH;

      if (bassBottomY + s * 3.5 < 0 || trebleTopY - s * 4.0 > this.height) continue;

      const isPastSystem = sys.systemIndex < playPos.systemIndex;
      ctx.save();
      if (isPastSystem) ctx.globalAlpha = 0.42;

      this.drawStaffLines(ctx, sys.xLeft, sys.xRight, trebleTopY, bassTopY, s, palette.staffLine);

      ctx.fillStyle = palette.inkPrimary;
      ctx.fillRect(sys.xLeft, trebleTopY, Math.max(1.3, s * 0.15), bassBottomY - trebleTopY);
      drawGrandStaffBrace(ctx, sys.xLeft - 2.5, trebleTopY, bassBottomY, palette.inkPrimary);

      const firstMeasure = compiled.measures[sys.measures[0].measureIndex];
      this.drawClefKeyTimeHeader(
        ctx,
        sys.xLeft + s * 0.85,
        trebleBottomY,
        bassBottomY,
        s,
        sys.keySignatureFifths,
        firstMeasure.timeSignature,
        firstMeasure.showTimeSignature,
        palette.inkPrimary,
      );

      for (const mBox of sys.measures) {
        const m = compiled.measures[mBox.measureIndex];
        const isActiveMeasure = isFreeSynced
          ? currentTick >= m.startTick && currentTick < m.endTick
          : state.songTimeMs >= m.startMs && state.songTimeMs < m.endMs;
        if (isActiveMeasure) {
          ctx.fillStyle = palette.activeMeasureFill;
          ctx.fillRect(
            mBox.xStart,
            trebleTopY - s * 1.2,
            mBox.xEnd - mBox.xStart,
            bassBottomY - trebleTopY + s * 2.4,
          );
        }

        this.drawMeasureContents(
          ctx,
          compiled,
          m,
          mBox.xStart,
          mBox.xContentStart,
          mBox.xContentEnd,
          mBox.xEnd,
          trebleTopY,
          trebleBottomY,
          bassTopY,
          bassBottomY,
          s,
          state,
          palette,
          m.index === compiled.measures.length - 1,
          mBox !== sys.measures[0],
        );
      }

      this.drawSlursAndTiesSheet(
        ctx,
        compiled,
        layout,
        sys.systemIndex,
        trebleBottomY,
        bassBottomY,
        s,
        palette,
      );

      if (isFreeSynced && state.freePlay) {
        if (state.freePlay.nextRightEvent) {
          const rp = tickToSheetPos(state.freePlay.nextRightEvent.tick, compiled, layout);
          if (rp.systemIndex === sys.systemIndex) {
            this.drawFreeFocusSpotlight(
              ctx,
              'right',
              rp.x,
              trebleTopY,
              trebleBottomY,
              state.freePlay.nextRightEvent,
              s,
              palette,
              nowPerf,
            );
          }
        }
        if (state.freePlay.nextLeftEvent) {
          const lp = tickToSheetPos(state.freePlay.nextLeftEvent.tick, compiled, layout);
          if (lp.systemIndex === sys.systemIndex) {
            this.drawFreeFocusSpotlight(
              ctx,
              'left',
              lp.x,
              bassTopY,
              bassBottomY,
              state.freePlay.nextLeftEvent,
              s,
              palette,
              nowPerf,
            );
          }
        }
      } else if (sys.systemIndex === playPos.systemIndex) {
        this.drawPlayhead(
          ctx,
          playPos.x,
          trebleTopY - s * 2.2,
          bassBottomY + s * 2.0,
          palette,
          state,
        );
      }

      for (const burst of this.bursts) {
        const bp = tickToSheetPos(burst.tick, compiled, layout);
        if (bp.systemIndex !== sys.systemIndex) continue;
        this.drawHitBurst(ctx, burst, bp.x, trebleBottomY, bassBottomY, s, palette, nowPerf);
      }

      // Lightweight, non-blocking judgment pill fixed strictly inside the active system's central gutter
      if (!isFreeSynced && sys.systemIndex === playPos.systemIndex) {
        const centerX = (sys.xHeaderEnd + sys.xRight) * 0.5;
        this.drawCenterGutterJudgment(ctx, centerX, (trebleBottomY + bassTopY) * 0.5, palette, nowPerf);
      }

      ctx.restore();
    }

    // Soft top & bottom paper-gradient feather masks eliminate any harsh edge clipping during page turns
    const featherH = Math.min(34, this.height * 0.08);
    const topMask = ctx.createLinearGradient(0, 0, 0, featherH);
    topMask.addColorStop(0, palette.paperBgTop);
    topMask.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = topMask;
    ctx.fillRect(0, 0, this.width, featherH);

    const botMask = ctx.createLinearGradient(0, this.height - featherH, 0, this.height);
    botMask.addColorStop(0, 'rgba(0, 0, 0, 0)');
    botMask.addColorStop(1, palette.paperBgBottom);
    ctx.fillStyle = botMask;
    ctx.fillRect(0, this.height - featherH, this.width, featherH);
  }

  // ===========================================================================
  // SHARED ENGRAVING PRIMITIVES
  // ===========================================================================
  private drawSingleStaffLines(
    ctx: CanvasRenderingContext2D,
    x1: number,
    x2: number,
    staffTopY: number,
    s: number,
    color: string,
  ): void {
    const lw = Math.max(0.9, s * BRAVURA_METRICS.staffLineThickness);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const y = Math.round(staffTopY + i * s) + 0.5;
      ctx.moveTo(x1, y);
      ctx.lineTo(x2, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawStaffLines(
    ctx: CanvasRenderingContext2D,
    x1: number,
    x2: number,
    trebleTopY: number,
    bassTopY: number,
    s: number,
    color: string,
  ): void {
    this.drawSingleStaffLines(ctx, x1, x2, trebleTopY, s, color);
    this.drawSingleStaffLines(ctx, x1, x2, bassTopY, s, color);
  }

  private drawClefKeyTimeHeader(
    ctx: CanvasRenderingContext2D,
    startX: number,
    trebleBottomY: number,
    bassBottomY: number,
    s: number,
    fifths: number,
    timeSig: { numerator: number; denominator: number },
    showTimeSig: boolean,
    color: string,
  ): void {
    const fontSize = s * 4;
    ctx.save();
    ctx.fillStyle = color;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';

    if (isBravuraLoaded()) {
      ctx.font = `${fontSize}px "Bravura"`;
      ctx.fillText(SMUFL.gClef, startX, this.posY(trebleBottomY, 2, s));
      ctx.fillText(SMUFL.fClef, startX + s * 0.12, this.posY(bassBottomY, 6, s));

      let cursorX = startX + s * 3.55;

      if (fifths !== 0) {
        const isSharp = fifths > 0;
        const glyph = isSharp ? SMUFL.accidentalSharp : SMUFL.accidentalFlat;
        const count = Math.min(7, Math.abs(fifths));
        const tPositions = isSharp ? TREBLE_SHARP_POSITIONS : TREBLE_FLAT_POSITIONS;
        const bPositions = isSharp ? BASS_SHARP_POSITIONS : BASS_FLAT_POSITIONS;
        for (let i = 0; i < count; i++) {
          ctx.fillText(glyph, cursorX, this.posY(trebleBottomY, tPositions[i], s));
          ctx.fillText(glyph, cursorX, this.posY(bassBottomY, bPositions[i], s));
          cursorX += s * 1.02;
        }
        cursorX += s * 0.55;
      }

      if (showTimeSig) {
        ctx.textAlign = 'center';
        const tsX = cursorX + s * 1.1;
        const numStr = getTimeSigGlyphs(timeSig.numerator);
        const denStr = getTimeSigGlyphs(timeSig.denominator);
        ctx.fillText(numStr, tsX, this.posY(trebleBottomY, 6, s));
        ctx.fillText(denStr, tsX, this.posY(trebleBottomY, 2, s));
        ctx.fillText(numStr, tsX, this.posY(bassBottomY, 6, s));
        ctx.fillText(denStr, tsX, this.posY(bassBottomY, 2, s));
      }
    } else {
      ctx.font = `italic ${Math.round(s * 3.1)}px Georgia, serif`;
      ctx.fillText('𝄞', startX, trebleBottomY - s * 0.4);
      ctx.fillText('𝄢', startX, bassBottomY - s * 1.1);
      if (showTimeSig) {
        ctx.font = `700 ${Math.round(s * 2.0)}px Georgia, serif`;
        ctx.textAlign = 'center';
        const tsX = startX + s * 4.5;
        ctx.fillText(String(timeSig.numerator), tsX, trebleBottomY - s * 2.2);
        ctx.fillText(String(timeSig.denominator), tsX, trebleBottomY - s * 0.3);
        ctx.fillText(String(timeSig.numerator), tsX, bassBottomY - s * 2.2);
        ctx.fillText(String(timeSig.denominator), tsX, bassBottomY - s * 0.3);
      }
    }

    ctx.restore();
  }

  private drawMeasureContents(
    ctx: CanvasRenderingContext2D,
    compiled: CompiledChart,
    measure: CompiledMeasure,
    xStart: number,
    xContentStart: number,
    xContentEnd: number,
    xEnd: number,
    trebleTopY: number,
    trebleBottomY: number,
    bassTopY: number,
    bassBottomY: number,
    s: number,
    state: ScoreRenderState,
    palette: Palette,
    isFinalMeasure: boolean,
    allowInlineSignatures: boolean,
  ): void {
    const measureLenTicks = Math.max(1, measure.endTick - measure.startTick);
    const tickToX = (tick: number) =>
      xContentStart + ((tick - measure.startTick) / measureLenTicks) * (xContentEnd - xContentStart);

    const beatTicks = Math.round((4 / measure.timeSignature.denominator) * compiled.ppq);
    ctx.save();
    ctx.strokeStyle = palette.beatGuideLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let b = 1; b < measure.timeSignature.numerator; b++) {
      const bx = Math.round(tickToX(measure.startTick + b * beatTicks)) + 0.5;
      ctx.moveTo(bx, trebleTopY);
      ctx.lineTo(bx, trebleBottomY);
      ctx.moveTo(bx, bassTopY);
      ctx.lineTo(bx, bassBottomY);
    }
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.font = `500 ${Math.max(10, Math.round(s * 1.05))}px "Inter", system-ui, sans-serif`;
    ctx.fillStyle = palette.inkFaint;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(String(measure.number), xStart + 4, trebleTopY - s * 0.7);
    ctx.restore();

    let sectionBadgeRightX = xStart;
    if (measure.section) {
      ctx.save();
      const badgeY = trebleTopY - s * 2.55;
      const labelText = `${measure.section.label}  ${measure.section.name}`;
      ctx.font = `600 ${Math.max(10.5, Math.round(s * 1.08))}px "Inter", "PingFang SC", "Microsoft YaHei", sans-serif`;
      const textW = ctx.measureText(labelText).width;
      const padX = 7;
      const boxH = Math.max(17, s * 1.75);
      const boxX = xStart + 3;
      const boxY = badgeY - boxH + 3;
      sectionBadgeRightX = boxX + textW + padX * 2;

      ctx.fillStyle = palette.sectionBadgeBg;
      ctx.strokeStyle = palette.sectionBadgeBorder;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, textW + padX * 2, boxH, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = palette.sectionBadgeText;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelText, boxX + padX, boxY + boxH * 0.52);
      ctx.restore();
    }

    if (measure.tempoChange) {
      ctx.save();
      const tempoX = measure.section ? sectionBadgeRightX + 10 : xStart + s * 2.2;
      const tempoY = trebleTopY - s * 2.3;
      const tc = measure.tempoChange;
      const isRit = tc.label?.toLowerCase().includes('rit') || tc.label?.toLowerCase().includes('adagio') || tc.label?.toLowerCase().includes('lento');
      const isAccel = tc.label?.toLowerCase().includes('accel') || tc.label?.toLowerCase().includes('presto') || tc.label?.toLowerCase().includes('vivace');

      // Subtle top rubato telegraph accent strip when linear tempo ramp or dramatic expression starts
      if (tc.curve === 'linear' || isRit || isAccel) {
        ctx.fillStyle = isRit
          ? 'rgba(86, 152, 255, 0.14)'
          : isAccel
            ? 'rgba(228, 177, 94, 0.16)'
            : 'rgba(160, 160, 180, 0.1)';
        ctx.fillRect(xStart, trebleTopY - s * 1.15, xEnd - xStart, 3);
      }

      ctx.fillStyle = isRit ? palette.leftInk : isAccel ? palette.rightInk : palette.inkMuted;
      ctx.font = `italic 600 ${Math.max(10, Math.round(s * 1.05))}px Georgia, serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      const label = tc.label
        ? `${tc.label}  ♩ = ${Math.round(tc.bpm)}`
        : tc.curve === 'linear'
          ? `rit. ♩ = ${Math.round(tc.bpm)}`
          : `♩ = ${Math.round(tc.bpm)}`;
      ctx.fillText(label, tempoX, tempoY);
      ctx.restore();
    }

    if (allowInlineSignatures && (measure.showKeySignature || measure.showTimeSignature)) {
      let cx = xStart + s * 0.65;
      if (isBravuraLoaded()) {
        ctx.save();
        ctx.fillStyle = palette.inkPrimary;
        ctx.font = `${s * 4}px "Bravura"`;
        ctx.textBaseline = 'alphabetic';
        if (measure.showKeySignature && measure.keySignature.fifths !== 0) {
          const isSharp = measure.keySignature.fifths > 0;
          const glyph = isSharp ? SMUFL.accidentalSharp : SMUFL.accidentalFlat;
          const count = Math.min(7, Math.abs(measure.keySignature.fifths));
          const tPos = isSharp ? TREBLE_SHARP_POSITIONS : TREBLE_FLAT_POSITIONS;
          const bPos = isSharp ? BASS_SHARP_POSITIONS : BASS_FLAT_POSITIONS;
          for (let i = 0; i < count; i++) {
            ctx.fillText(glyph, cx, this.posY(trebleBottomY, tPos[i], s));
            ctx.fillText(glyph, cx, this.posY(bassBottomY, bPos[i], s));
            cx += s * 1.0;
          }
          cx += s * 0.4;
        }
        if (measure.showTimeSignature) {
          ctx.textAlign = 'center';
          const tx = cx + s * 0.9;
          ctx.fillText(getTimeSigGlyphs(measure.timeSignature.numerator), tx, this.posY(trebleBottomY, 6, s));
          ctx.fillText(getTimeSigGlyphs(measure.timeSignature.denominator), tx, this.posY(trebleBottomY, 2, s));
          ctx.fillText(getTimeSigGlyphs(measure.timeSignature.numerator), tx, this.posY(bassBottomY, 6, s));
          ctx.fillText(getTimeSigGlyphs(measure.timeSignature.denominator), tx, this.posY(bassBottomY, 2, s));
        }
        ctx.restore();
      }
    }

    if (measure.dynamics.length > 0 && isBravuraLoaded()) {
      const midGrandY = (trebleBottomY + bassTopY) * 0.5 + s * 0.55;
      ctx.save();
      ctx.font = `${s * 3.3}px "Bravura"`;
      ctx.fillStyle = palette.inkMuted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      for (const dyn of measure.dynamics) {
        const dx = tickToX(dyn.tick);
        ctx.fillText(getDynamicGlyph(dyn.level), dx, midGrandY);
      }
      ctx.restore();
    }

    if (measure.pedals.length > 0) {
      const pedY = bassBottomY + s * 3.15;
      ctx.save();
      ctx.strokeStyle = palette.inkFaint;
      ctx.fillStyle = palette.inkMuted;
      ctx.lineWidth = Math.max(0.9, s * 0.11);

      for (const ped of measure.pedals) {
        const px1 = tickToX(ped.startTick);
        const px2 = tickToX(ped.endTick);
        if (ped.isStart && isBravuraLoaded()) {
          ctx.font = `${s * 3.0}px "Bravura"`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(SMUFL.pedalMark, px1 - s * 0.45, pedY + s * 0.2);
        }
        const lineStart = ped.isStart ? px1 + s * 3.05 : xStart;
        const lineEnd = ped.isEnd ? px2 - s * 1.05 : xEnd;
        if (lineEnd > lineStart + 6) {
          ctx.beginPath();
          ctx.setLineDash([3, 3]);
          ctx.moveTo(lineStart, pedY - s * 0.45);
          ctx.lineTo(lineEnd, pedY - s * 0.45);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        if (ped.isEnd && isBravuraLoaded()) {
          ctx.font = `${s * 2.7}px "Bravura"`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(SMUFL.pedalUp, px2 - s * 0.25, pedY + s * 0.12);
        }
      }
      ctx.restore();
    }

    for (const r of measure.rightRests) {
      this.drawRest(ctx, r, tickToX, xContentStart, xContentEnd, trebleBottomY, s, palette.inkMuted);
    }
    for (const r of measure.leftRests) {
      this.drawRest(ctx, r, tickToX, xContentStart, xContentEnd, bassBottomY, s, palette.inkMuted);
    }

    const beamedNoteIds = new Set<string>();
    for (const beam of measure.beams) {
      for (const col of beam.columns) {
        for (const n of col.notes) beamedNoteIds.add(n.note.id);
      }
    }

    this.drawInlineClefs(ctx, measure, 'right', tickToX, trebleBottomY, s, palette);
    this.drawHandNotesInMeasure(
      ctx,
      measure.rightNotes,
      tickToX,
      trebleBottomY,
      s,
      beamedNoteIds,
      state,
      palette,
    );
    this.drawHandNotesInMeasure(
      ctx,
      measure.leftNotes,
      tickToX,
      bassBottomY,
      s,
      beamedNoteIds,
      state,
      palette,
    );

    for (const beam of measure.beams) {
      const bottomY = beam.hand === 'right' ? trebleBottomY : bassBottomY;
      this.drawBeamGroup(ctx, beam, tickToX, bottomY, s, state, palette);
    }

    // Engraved 8va / 15ma / 8vb octave-shift dashed brackets
    this.drawOctaveBrackets(
      ctx,
      measure,
      'right',
      tickToX,
      xStart,
      xEnd,
      trebleTopY,
      trebleBottomY,
      s,
      palette,
    );
    this.drawOctaveBrackets(
      ctx,
      measure,
      'left',
      tickToX,
      xStart,
      xEnd,
      bassTopY,
      bassBottomY,
      s,
      palette,
    );

    ctx.save();
    ctx.fillStyle = palette.barline;
    const thinW = Math.max(1.1, s * BRAVURA_METRICS.thinBarlineThickness);
    if (isFinalMeasure) {
      const thickW = Math.max(3.2, s * BRAVURA_METRICS.thickBarlineThickness);
      const sep = Math.max(2.5, s * BRAVURA_METRICS.barlineSeparation);
      ctx.fillStyle = palette.inkPrimary;
      ctx.fillRect(xEnd - thickW, trebleTopY, thickW, bassBottomY - trebleTopY);
      ctx.fillRect(xEnd - thickW - sep - thinW, trebleTopY, thinW, bassBottomY - trebleTopY);
    } else {
      ctx.fillRect(Math.round(xEnd - thinW * 0.5), trebleTopY, thinW, bassBottomY - trebleTopY);
    }
    ctx.restore();
  }

  private drawRest(
    ctx: CanvasRenderingContext2D,
    rest: RestSymbol,
    tickToX: (tick: number) => number,
    xContentStart: number,
    xContentEnd: number,
    staffBottomY: number,
    s: number,
    color: string,
  ): void {
    const x = rest.isWholeMeasure
      ? (xContentStart + xContentEnd) * 0.5
      : tickToX(rest.tick);
    const staffPos = rest.durationType === 'whole' ? 6 : 4;
    const y = this.posY(staffBottomY, staffPos, s);

    ctx.save();
    ctx.fillStyle = color;
    if (isBravuraLoaded()) {
      ctx.font = `${s * 4}px "Bravura"`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(getRestGlyph(rest.durationType), x, y);
      if (rest.dots > 0) {
        const dotY = this.posY(staffBottomY, 5, s);
        for (let d = 0; d < rest.dots; d++) {
          ctx.beginPath();
          ctx.arc(x + s * (1.1 + d * 0.5), dotY, s * 0.19, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else {
      ctx.fillRect(x - s * 0.55, y - s * 0.2, s * 1.1, s * 0.4);
    }
    ctx.restore();
  }

  private resolveNoteColor(
    cn: CompiledNote,
    state: ScoreRenderState,
    palette: Palette,
  ): { fill: string; glowColor: string | null; glowStrength: number; alpha: number } {
    const isLeft = cn.note.hand === 'left';

    // FREE PLAY MODE color semantics: unmistakable next-to-trigger spotlight vs serene played ink
    if (state.playMode === 'free' && state.freePlay) {
      const nextEvent = isLeft ? state.freePlay.nextLeftEvent : state.freePlay.nextRightEvent;
      if (nextEvent && cn.hitEventId === nextEvent.id) {
        return {
          fill: isLeft ? palette.leftInk : palette.rightInk,
          glowColor: isLeft ? palette.leftGlow : palette.rightGlow,
          glowStrength: 13,
          alpha: 1.0,
        };
      }
      if (cn.hitEventId && state.freePlay.playedEventIds.has(cn.hitEventId)) {
        return {
          fill: isLeft ? palette.leftInk : palette.rightInk,
          glowColor: null,
          glowStrength: 0,
          alpha: 0.56,
        };
      }
      if (state.showHandColorsOnNotes) {
        return {
          fill:
            state.theme === 'midnight'
              ? isLeft
                ? '#BDD7FF'
                : '#FBE0B4'
              : isLeft
                ? '#1B2F52'
                : '#3A2712',
          glowColor: null,
          glowStrength: 0,
          alpha: 0.94,
        };
      }
      return { fill: palette.inkPrimary, glowColor: null, glowStrength: 0, alpha: 0.94 };
    }

    // STANDARD MODE color semantics
    const judgmentRec = cn.hitEventId ? state.judgments.get(cn.hitEventId) : undefined;
    if (judgmentRec) {
      if (judgmentRec.judgment === 'miss') {
        return { fill: palette.missColor, glowColor: null, glowStrength: 0, alpha: 0.58 };
      }
      const glow = isLeft ? palette.leftGlow : palette.rightGlow;
      const hitColor = isLeft ? palette.leftInk : palette.rightInk;
      const elapsed = Math.max(0, state.songTimeMs - judgmentRec.judgedAtSongMs);
      const decay = Math.max(0, 1 - elapsed / 480);
      return {
        fill: hitColor,
        glowColor: decay > 0.05 ? glow : null,
        glowStrength: decay * 14,
        alpha: 0.96,
      };
    }

    const msUntil = cn.startMs - state.songTimeMs;
    if (msUntil > -140 && msUntil < 360) {
      const proximity = 1 - Math.abs(msUntil) / 360;
      const accent = isLeft ? palette.leftInk : palette.rightInk;
      return {
        fill: state.showHandColorsOnNotes ? accent : palette.inkPrimary,
        glowColor: isLeft ? palette.leftGlow : palette.rightGlow,
        glowStrength: Math.max(0, proximity) * 9,
        alpha: 1.0,
      };
    }

    if (state.showHandColorsOnNotes) {
      return {
        fill:
          state.theme === 'midnight'
            ? isLeft
              ? '#BDD7FF'
              : '#FBE0B4'
            : isLeft
              ? '#1B2F52'
              : '#3A2712',
        glowColor: null,
        glowStrength: 0,
        alpha: 0.95,
      };
    }
    return { fill: palette.inkPrimary, glowColor: null, glowStrength: 0, alpha: 0.96 };
  }

  private drawInlineClefs(
    ctx: CanvasRenderingContext2D,
    measure: CompiledMeasure,
    hand: Hand,
    tickToX: (tick: number) => number,
    staffBottomY: number,
    s: number,
    palette: Palette,
  ): void {
    const clefs = measure.inlineClefs.filter((c) => c.hand === hand);
    if (clefs.length === 0 || !isBravuraLoaded()) return;

    ctx.save();
    ctx.fillStyle = palette.inkPrimary;
    ctx.globalAlpha = 0.85;
    ctx.font = `${s * 3.15}px "Bravura"`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';

    for (const c of clefs) {
      const cx = tickToX(c.tick) - s * 1.1;
      if (c.clef === 'bass') {
        ctx.fillText(SMUFL.fClef, cx, this.posY(staffBottomY, 6, s));
      } else {
        ctx.fillText(SMUFL.gClef, cx, this.posY(staffBottomY, 2, s));
      }
    }
    ctx.restore();
  }

  private drawOctaveBrackets(
    ctx: CanvasRenderingContext2D,
    measure: CompiledMeasure,
    hand: Hand,
    tickToX: (tick: number) => number,
    xStart: number,
    xEnd: number,
    staffTopY: number,
    staffBottomY: number,
    s: number,
    palette: Palette,
  ): void {
    const spans = measure.octaveShifts.filter((o) => o.span.hand === hand);
    if (spans.length === 0) return;

    ctx.save();
    const isAbove = hand === 'right';
    const hookDir = isAbove ? 1 : -1;
    const handNotes = hand === 'right' ? measure.rightNotes : measure.leftNotes;

    ctx.strokeStyle = palette.inkMuted;
    ctx.fillStyle = palette.inkPrimary;
    ctx.lineWidth = Math.max(1.0, s * 0.11);

    for (const item of spans) {
      const x1 = item.isStart ? tickToX(item.startTick) - s * 0.55 : xStart;
      const x2 = item.isEnd ? Math.min(xEnd - 2, tickToX(item.endTick) + s * 0.75) : xEnd;
      if (x2 <= x1 + 4) continue;

      // Dynamically clear the highest/lowest engraved notehead inside this span so the dashed bracket never slices notes
      let extremePos = isAbove ? -Infinity : Infinity;
      for (const cn of handNotes) {
        if (
          cn.octaveShift === item.span.type &&
          cn.note.tick >= item.startTick - 12 &&
          cn.note.tick <= item.endTick + 12
        ) {
          if (isAbove && cn.engravedStaffPosition > extremePos) {
            extremePos = cn.engravedStaffPosition;
          }
          if (!isAbove && cn.engravedStaffPosition < extremePos) {
            extremePos = cn.engravedStaffPosition;
          }
        }
      }

      const bracketY = isAbove
        ? Math.min(
            staffTopY - s * 1.7,
            Number.isFinite(extremePos)
              ? this.posY(staffBottomY, extremePos, s) - s * 1.4
              : staffTopY - s * 1.7,
          )
        : Math.max(
            staffBottomY + s * 1.95,
            Number.isFinite(extremePos)
              ? this.posY(staffBottomY, extremePos, s) + s * 1.5
              : staffBottomY + s * 1.95,
          );

      let lineStartX = x1;
      if (item.isStart) {
        const label = item.span.type; // '8va' | '15ma' | '8vb'
        ctx.font = `italic 700 ${Math.max(10, Math.round(s * 1.15))}px Georgia, serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, x1, bracketY);
        const labelW = ctx.measureText(label).width;
        lineStartX = x1 + labelW + 4;
      }

      if (x2 > lineStartX + 4) {
        ctx.beginPath();
        ctx.setLineDash([4, 3]);
        ctx.moveTo(lineStartX, bracketY);
        ctx.lineTo(x2, bracketY);
        ctx.stroke();
        ctx.setLineDash([]);

        if (item.isEnd) {
          ctx.beginPath();
          ctx.moveTo(x2, bracketY);
          ctx.lineTo(x2, bracketY + hookDir * s * 0.75);
          ctx.stroke();
        }
      }
    }

    ctx.restore();
  }

  private drawGraceGroup(
    ctx: CanvasRenderingContext2D,
    graceNotes: CompiledNote[],
    hostX: number,
    hostTopPos: number,
    staffBottomY: number,
    s: number,
    state: ScoreRenderState,
    palette: Palette,
  ): void {
    if (graceNotes.length === 0) return;
    const ordered = [...graceNotes].sort(
      (a, b) => (a.note.graceOrder ?? 0) - (b.note.graceOrder ?? 0) || a.note.midi - b.note.midi,
    );

    const gs = s * 0.64; // authentic miniature grace note scale
    const gHeadW = gs * BRAVURA_METRICS.noteheadWidth;
    const gStep = Math.max(gHeadW * 1.35, s * 0.92);
    const stemW = Math.max(0.85, gs * BRAVURA_METRICS.stemThickness);
    const startX = hostX - s * 1.35 - (ordered.length - 1) * gStep;

    const coords = ordered.map((gn, idx) => {
      const gx = startX + idx * gStep;
      const gy = this.posY(staffBottomY, gn.engravedStaffPosition, s);
      const nc = this.resolveNoteColor(gn, state, palette);
      return { gn, gx, gy, nc };
    });

    ctx.save();
    // 1. Miniature ledger lines & noteheads
    for (const c of coords) {
      const pos = c.gn.engravedStaffPosition;
      if (pos <= -2 || pos >= 10) {
        ctx.strokeStyle = palette.inkPrimary;
        ctx.globalAlpha = 0.65;
        ctx.lineWidth = Math.max(0.85, gs * 0.16);
        ctx.beginPath();
        for (let p = -2; p >= pos; p -= 2) {
          const ly = Math.round(this.posY(staffBottomY, p, s)) + 0.5;
          ctx.moveTo(c.gx - gHeadW * 0.75, ly);
          ctx.lineTo(c.gx + gHeadW * 0.75, ly);
        }
        for (let p = 10; p <= pos; p += 2) {
          const ly = Math.round(this.posY(staffBottomY, p, s)) + 0.5;
          ctx.moveTo(c.gx - gHeadW * 0.75, ly);
          ctx.lineTo(c.gx + gHeadW * 0.75, ly);
        }
        ctx.stroke();
      }

      ctx.globalAlpha = c.nc.alpha * 0.92;
      ctx.fillStyle = c.nc.fill;
      if (isBravuraLoaded()) {
        ctx.font = `${gs * 4}px "Bravura"`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(SMUFL.noteheadBlack, c.gx - gHeadW * 0.5, c.gy);
        if (c.gn.displayAccidental) {
          ctx.font = `${gs * 3.7}px "Bravura"`;
          ctx.fillText(getAccidentalGlyph(c.gn.displayAccidental), c.gx - gHeadW * 1.45, c.gy);
        }
      } else {
        ctx.beginPath();
        ctx.ellipse(c.gx, c.gy, gHeadW * 0.5, gs * 0.45, -0.32, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 2. Miniature upward stems + acciaccatura slash (single) or double beam (group)
    const minY = Math.min(...coords.map((c) => c.gy));
    const beamY = minY - s * 2.25;

    for (const c of coords) {
      const sx = c.gx + gHeadW * 0.5 - stemW * 0.5;
      const tipY = coords.length === 1 ? c.gy - s * 2.35 : beamY;
      ctx.fillStyle = c.nc.fill;
      ctx.globalAlpha = c.nc.alpha * 0.92;
      ctx.fillRect(sx - stemW * 0.5, tipY, stemW, Math.max(2, c.gy - tipY));

      if (coords.length === 1) {
        if (isBravuraLoaded()) {
          ctx.font = `${gs * 4}px "Bravura"`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(SMUFL.flag8thUp, sx - stemW * 0.5, tipY);
        }
        // Classic diagonal acciaccatura slash across miniature stem
        ctx.strokeStyle = c.nc.fill;
        ctx.lineWidth = Math.max(0.9, gs * 0.14);
        ctx.beginPath();
        ctx.moveTo(sx - s * 0.45, tipY + s * 0.95);
        ctx.lineTo(sx + s * 0.65, tipY + s * 0.25);
        ctx.stroke();
      }
    }

    if (coords.length >= 2) {
      const firstSx = coords[0].gx + gHeadW * 0.5 - stemW * 0.5;
      const lastSx = coords[coords.length - 1].gx + gHeadW * 0.5 - stemW * 0.5;
      const bThick = Math.max(1.8, gs * 0.42);
      ctx.fillStyle = coords[0].nc.fill;
      ctx.globalAlpha = 0.92;
      ctx.fillRect(firstSx, beamY, lastSx - firstSx + stemW, bThick);
      ctx.fillRect(firstSx, beamY + bThick + 1.6, lastSx - firstSx + stemW, bThick);
    }

    // 3. Delicate grace slur arc leading into host notehead
    const lastGrace = coords[coords.length - 1];
    const hostY = this.posY(staffBottomY, hostTopPos, s);
    this.drawEngravedSlur(
      ctx,
      lastGrace.gx,
      lastGrace.gy + s * 0.65,
      hostX - s * 0.3,
      hostY + s * 0.65,
      false,
      s * 0.72,
      palette.inkMuted,
    );

    ctx.restore();
  }

  private drawHandNotesInMeasure(
    ctx: CanvasRenderingContext2D,
    notes: CompiledNote[],
    tickToX: (tick: number) => number,
    staffBottomY: number,
    s: number,
    beamedNoteIds: Set<string>,
    state: ScoreRenderState,
    palette: Palette,
  ): void {
    if (notes.length === 0) return;

    const byTick = new Map<number, CompiledNote[]>();
    const graceByTick = new Map<number, CompiledNote[]>();
    for (const cn of notes) {
      if (cn.note.grace) {
        const gArr = graceByTick.get(cn.note.tick);
        if (gArr) gArr.push(cn);
        else graceByTick.set(cn.note.tick, [cn]);
        continue;
      }
      const arr = byTick.get(cn.note.tick);
      if (arr) arr.push(cn);
      else byTick.set(cn.note.tick, [cn]);
    }

    const headW = s * BRAVURA_METRICS.noteheadWidth;
    const stemW = Math.max(1.1, s * BRAVURA_METRICS.stemThickness);
    const ledgerExt = s * BRAVURA_METRICS.ledgerLineExtension;
    const ledgerLw = Math.max(1.1, s * BRAVURA_METRICS.ledgerLineThickness);

    const renderedGraceTicks = new Set<number>();

    for (const chord of byTick.values()) {
      chord.sort((a, b) => a.engravedStaffPosition - b.engravedStaffPosition);
      const colTick = chord[0].note.tick;
      const colX = tickToX(colTick);
      const isBeamed = chord.some((cn) => beamedNoteIds.has(cn.note.id));
      const stemDir = chord[0].stemDirection;
      const repColor = this.resolveNoteColor(chord[chord.length - 1], state, palette);

      let minPos = Infinity;
      let maxPos = -Infinity;
      let hasWhole = false;
      for (const cn of chord) {
        if (cn.engravedStaffPosition < minPos) minPos = cn.engravedStaffPosition;
        if (cn.engravedStaffPosition > maxPos) maxPos = cn.engravedStaffPosition;
        if (cn.durationType === 'whole') hasWhole = true;
      }

      // Render attached miniature grace notes neatly to the left of this host chord
      const attachedGrace = graceByTick.get(colTick);
      if (attachedGrace && attachedGrace.length > 0) {
        renderedGraceTicks.add(colTick);
        this.drawGraceGroup(ctx, attachedGrace, colX, minPos, staffBottomY, s, state, palette);
      }

      const effHeadW = hasWhole ? s * BRAVURA_METRICS.wholeNoteheadWidth : headW;
      const headLeftX = colX - effHeadW * 0.5;

      if (minPos <= -2 || maxPos >= 10) {
        ctx.save();
        ctx.strokeStyle = palette.inkPrimary;
        ctx.globalAlpha = 0.72;
        ctx.lineWidth = ledgerLw;
        ctx.beginPath();
        for (let p = -2; p >= minPos; p -= 2) {
          const ly = Math.round(this.posY(staffBottomY, p, s)) + 0.5;
          ctx.moveTo(headLeftX - ledgerExt, ly);
          ctx.lineTo(headLeftX + effHeadW + ledgerExt, ly);
        }
        for (let p = 10; p <= maxPos; p += 2) {
          const ly = Math.round(this.posY(staffBottomY, p, s)) + 0.5;
          ctx.moveTo(headLeftX - ledgerExt, ly);
          ctx.lineTo(headLeftX + effHeadW + ledgerExt, ly);
        }
        ctx.stroke();
        ctx.restore();
      }

      const hasArp =
        chord.length >= 2 &&
        chord.some((cn) => cn.note.articulation === 'arpeggio' || (cn.note.rollOffsetMs ?? 0) > 0);
      if (hasArp) {
        const topY = this.posY(staffBottomY, maxPos, s) - s * 0.45;
        const botY = this.posY(staffBottomY, minPos, s) + s * 0.45;
        const hasAcc = chord.some((cn) => cn.displayAccidental !== null);
        const arpX = headLeftX - (hasAcc ? s * 2.15 : s * 0.85);
        this.drawArpeggioWave(ctx, arpX, topY, botY, s, repColor.fill);
      }

      let accLane = 0;
      let prevAccPos = -999;

      for (const cn of chord) {
        const nc = this.resolveNoteColor(cn, state, palette);
        const ny = this.posY(staffBottomY, cn.engravedStaffPosition, s);
        const thisHeadW =
          cn.durationType === 'whole' ? s * BRAVURA_METRICS.wholeNoteheadWidth : headW;
        const offsetX = cn.headOffsetSide * (headW - stemW * 0.6);
        const nx = colX - thisHeadW * 0.5 + offsetX;

        ctx.save();
        ctx.globalAlpha = nc.alpha;
        ctx.fillStyle = nc.fill;
        if (nc.glowColor && nc.glowStrength > 0.5) {
          ctx.shadowColor = nc.glowColor;
          ctx.shadowBlur = nc.glowStrength;
        }

        if (isBravuraLoaded()) {
          ctx.font = `${s * 4}px "Bravura"`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(getNoteheadGlyph(cn.durationType), nx, ny);
        } else {
          ctx.beginPath();
          ctx.ellipse(nx + thisHeadW * 0.5, ny, thisHeadW * 0.5, s * 0.46, -0.32, 0, Math.PI * 2);
          if (cn.durationType === 'whole' || cn.durationType === 'half') {
            ctx.lineWidth = s * 0.2;
            ctx.strokeStyle = nc.fill;
            ctx.stroke();
          } else {
            ctx.fill();
          }
        }

        if (cn.dots > 0) {
          const dotStaffPos =
            cn.engravedStaffPosition % 2 === 0
              ? cn.engravedStaffPosition + 1
              : cn.engravedStaffPosition;
          const dotY = this.posY(staffBottomY, dotStaffPos, s);
          const extraShift = chord.some((c) => c.headOffsetSide === 1) ? headW : 0;
          for (let d = 0; d < cn.dots; d++) {
            ctx.beginPath();
            ctx.arc(
              colX + thisHeadW * 0.5 + extraShift + s * (0.45 + d * 0.45),
              dotY,
              s * 0.18,
              0,
              Math.PI * 2,
            );
            ctx.fill();
          }
        }

        if (cn.displayAccidental && isBravuraLoaded()) {
          if (Math.abs(cn.engravedStaffPosition - prevAccPos) <= 4) {
            accLane = (accLane + 1) % 2;
          } else {
            accLane = 0;
          }
          prevAccPos = cn.engravedStaffPosition;
          ctx.shadowBlur = 0;
          const accX = headLeftX - s * (1.18 + accLane * 1.05);
          ctx.font = `${s * 3.8}px "Bravura"`;
          ctx.fillText(getAccidentalGlyph(cn.displayAccidental), accX, ny);
        }

        ctx.restore();
      }

      const needsStem = chord.some((cn) => cn.durationType !== 'whole');
      if (needsStem && !isBeamed) {
        const stemX =
          stemDir === 'up'
            ? colX + headW * 0.5 - stemW * 0.5
            : colX - headW * 0.5 + stemW * 0.5;
        const lowY = this.posY(staffBottomY, minPos, s);
        const highY = this.posY(staffBottomY, maxPos, s);

        const stemLen = s * 3.5;
        let tipY: number;
        if (stemDir === 'up') {
          tipY = Math.min(highY - stemLen, this.posY(staffBottomY, 4, s));
        } else {
          tipY = Math.max(lowY + stemLen, this.posY(staffBottomY, 4, s));
        }

        ctx.save();
        ctx.fillStyle = repColor.fill;
        ctx.globalAlpha = repColor.alpha;
        const yTop = stemDir === 'up' ? tipY : highY + s * 0.16;
        const yBot = stemDir === 'up' ? lowY - s * 0.16 : tipY;
        ctx.fillRect(stemX - stemW * 0.5, yTop, stemW, Math.max(2, yBot - yTop));

        const flagGlyph = getFlagGlyph(chord[0].durationType, stemDir);
        if (flagGlyph && isBravuraLoaded()) {
          ctx.font = `${s * 4}px "Bravura"`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(flagGlyph, stemX - stemW * 0.5, tipY);
        }
        ctx.restore();
      }

      const art = chord[0].note.articulation;
      if (art === 'staccato' || art === 'accent' || art === 'tenuto') {
        const placeBelow = stemDir === 'up';
        const anchorPos = placeBelow ? minPos - 2 : maxPos + 2;
        const adjustedPos =
          anchorPos >= 0 && anchorPos <= 8 && anchorPos % 2 === 0
            ? placeBelow
              ? anchorPos - 1
              : anchorPos + 1
            : anchorPos;
        const ay = this.posY(staffBottomY, adjustedPos, s);

        ctx.save();
        ctx.fillStyle = repColor.fill;
        ctx.strokeStyle = repColor.fill;
        ctx.globalAlpha = repColor.alpha;

        if (art === 'staccato') {
          ctx.beginPath();
          ctx.arc(colX, ay, s * 0.19, 0, Math.PI * 2);
          ctx.fill();
        } else if (art === 'tenuto') {
          ctx.lineWidth = Math.max(1.3, s * 0.16);
          ctx.beginPath();
          ctx.moveTo(colX - s * 0.55, ay);
          ctx.lineTo(colX + s * 0.55, ay);
          ctx.stroke();
        } else if (art === 'accent') {
          ctx.lineWidth = Math.max(1.2, s * 0.15);
          ctx.beginPath();
          ctx.moveTo(colX - s * 0.55, ay - s * 0.28);
          ctx.lineTo(colX + s * 0.55, ay);
          ctx.lineTo(colX - s * 0.55, ay + s * 0.28);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Render any standalone grace notes whose tick preceded a host in a different beat
    for (const [gTick, gList] of graceByTick.entries()) {
      if (renderedGraceTicks.has(gTick)) continue;
      this.drawGraceGroup(
        ctx,
        gList,
        tickToX(gTick) + s * 0.9,
        gList[0].engravedStaffPosition,
        staffBottomY,
        s,
        state,
        palette,
      );
    }
  }

  private drawBeamGroup(
    ctx: CanvasRenderingContext2D,
    beam: BeamGroup,
    tickToX: (tick: number) => number,
    staffBottomY: number,
    s: number,
    state: ScoreRenderState,
    palette: Palette,
  ): void {
    const cols = beam.columns;
    if (cols.length < 2) return;

    const headW = s * BRAVURA_METRICS.noteheadWidth;
    const stemW = Math.max(1.1, s * BRAVURA_METRICS.stemThickness);
    const beamThick = Math.max(3.2, s * BRAVURA_METRICS.beamThickness);
    const beamGap = Math.max(2.0, s * BRAVURA_METRICS.beamSpacing);
    const dir = beam.stemDirection;

    const colGeom = cols.map((col) => {
      const cx = tickToX(col.tick);
      const sx = dir === 'up' ? cx + headW * 0.5 - stemW * 0.5 : cx - headW * 0.5 + stemW * 0.5;
      let minP = Infinity;
      let maxP = -Infinity;
      for (const n of col.notes) {
        if (n.engravedStaffPosition < minP) minP = n.engravedStaffPosition;
        if (n.engravedStaffPosition > maxP) maxP = n.engravedStaffPosition;
      }
      const repColor = this.resolveNoteColor(col.notes[col.notes.length - 1], state, palette);
      return {
        sx,
        lowY: this.posY(staffBottomY, minP, s),
        highY: this.posY(staffBottomY, maxP, s),
        beamCount: col.beamCount,
        color: repColor,
      };
    });

    const first = colGeom[0];
    const last = colGeom[colGeom.length - 1];
    const dx = Math.max(1, last.sx - first.sx);

    const rawFirstY = dir === 'up' ? first.highY - s * 3.4 : first.lowY + s * 3.4;
    const rawLastY = dir === 'up' ? last.highY - s * 3.4 : last.lowY + s * 3.4;
    const maxSlope = 0.24;
    const slope = Math.max(-maxSlope, Math.min(maxSlope, (rawLastY - rawFirstY) / dx));

    let y0 = rawFirstY;
    const minStemLen = s * 2.75;
    for (const cg of colGeom) {
      const lineY = y0 + slope * (cg.sx - first.sx);
      if (dir === 'up') {
        const needed = cg.highY - minStemLen;
        if (lineY > needed) y0 -= lineY - needed;
      } else {
        const needed = cg.lowY + minStemLen;
        if (lineY < needed) y0 += needed - lineY;
      }
    }

    const beamYAt = (x: number) => y0 + slope * (x - first.sx);

    for (const cg of colGeom) {
      const by = beamYAt(cg.sx);
      ctx.save();
      ctx.fillStyle = cg.color.fill;
      ctx.globalAlpha = cg.color.alpha;
      const yTop = dir === 'up' ? by : cg.highY + s * 0.16;
      const yBot = dir === 'up' ? cg.lowY - s * 0.16 : by;
      ctx.fillRect(cg.sx - stemW * 0.5, yTop, stemW, Math.max(2, yBot - yTop));
      ctx.restore();
    }

    const anyPlayed = cols.some((c) => {
      const id = c.notes[0]?.hitEventId;
      if (!id) return false;
      return state.playMode === 'free' && state.freePlay
        ? state.freePlay.playedEventIds.has(id)
        : state.judgments.has(id);
    });
    const beamColor = anyPlayed
      ? beam.hand === 'left'
        ? palette.leftInk
        : palette.rightInk
      : colGeom[0].color.fill;

    ctx.save();
    ctx.fillStyle = beamColor;
    ctx.globalAlpha = anyPlayed && state.playMode === 'free' ? 0.72 : 0.94;

    const drawBeamBar = (x1: number, x2: number, level: number) => {
      const shift = level * (beamThick + beamGap) * (dir === 'up' ? 1 : -1);
      const y1 = beamYAt(x1) + shift;
      const y2 = beamYAt(x2) + shift;
      const thickDir = dir === 'up' ? beamThick : -beamThick;
      ctx.beginPath();
      ctx.moveTo(x1 - stemW * 0.5, y1);
      ctx.lineTo(x2 + stemW * 0.5, y2);
      ctx.lineTo(x2 + stemW * 0.5, y2 + thickDir);
      ctx.lineTo(x1 - stemW * 0.5, y1 + thickDir);
      ctx.closePath();
      ctx.fill();
    };

    drawBeamBar(first.sx, last.sx, 0);

    for (let level = 1; level <= 2; level++) {
      const reqCount = level + 1;
      let runStart = -1;
      for (let i = 0; i <= colGeom.length; i++) {
        const ok = i < colGeom.length && colGeom[i].beamCount >= reqCount;
        if (ok && runStart === -1) {
          runStart = i;
        } else if (!ok && runStart !== -1) {
          const runEnd = i - 1;
          if (runEnd > runStart) {
            drawBeamBar(colGeom[runStart].sx, colGeom[runEnd].sx, level);
          } else {
            const sx = colGeom[runStart].sx;
            const stubLen = s * 1.1;
            const x1 = runStart === 0 ? sx : sx - stubLen;
            const x2 = runStart === 0 ? sx + stubLen : sx;
            drawBeamBar(x1, x2, level);
          }
          runStart = -1;
        }
      }
    }

    ctx.restore();
  }

  private drawArpeggioWave(
    ctx: CanvasRenderingContext2D,
    x: number,
    topY: number,
    botY: number,
    s: number,
    color: string,
  ): void {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = Math.max(1.1, s * 0.13);
    ctx.beginPath();
    const step = Math.max(4, s * 0.45);
    const amp = s * 0.22;
    let y = topY;
    let sign = 1;
    ctx.moveTo(x, y);
    while (y < botY) {
      const nextY = Math.min(botY, y + step);
      const midY = (y + nextY) * 0.5;
      ctx.quadraticCurveTo(x + amp * sign, midY, x, nextY);
      y = nextY;
      sign *= -1;
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawSingleHandSlursFlow(
    ctx: CanvasRenderingContext2D,
    compiled: CompiledChart,
    layout: FlowLayout,
    hand: Hand,
    worldToScreenX: (wx: number) => number,
    visLeft: number,
    visRight: number,
    bottomY: number,
    s: number,
    palette: Palette,
  ): void {
    let slurStartNote: CompiledNote | null = null;
    for (const cn of compiled.allNotes) {
      if (cn.note.hand !== hand) continue;
      if (cn.note.slurStart) slurStartNote = cn;
      if (cn.note.slurEnd && slurStartNote && slurStartNote !== cn) {
        const x1w = tickToFlowX(slurStartNote.note.tick, compiled, layout);
        const x2w = tickToFlowX(cn.note.tick, compiled, layout);
        if (x2w >= visLeft && x1w <= visRight) {
          const sx1 = worldToScreenX(x1w);
          const sx2 = worldToScreenX(x2w);
          const curveAbove = hand === 'right';
          const y1 =
            this.posY(bottomY, slurStartNote.engravedStaffPosition, s) +
            (curveAbove ? -s * 1.35 : s * 1.35);
          const y2 =
            this.posY(bottomY, cn.engravedStaffPosition, s) + (curveAbove ? -s * 1.35 : s * 1.35);
          this.drawEngravedSlur(ctx, sx1, y1, sx2, y2, curveAbove, s, palette.inkMuted);
        }
        slurStartNote = null;
      }
    }
  }

  private drawSlursAndTiesFlow(
    ctx: CanvasRenderingContext2D,
    compiled: CompiledChart,
    layout: FlowLayout,
    worldToScreenX: (wx: number) => number,
    visLeft: number,
    visRight: number,
    trebleBottomY: number,
    bassBottomY: number,
    s: number,
    palette: Palette,
  ): void {
    this.drawSingleHandSlursFlow(
      ctx,
      compiled,
      layout,
      'right',
      worldToScreenX,
      visLeft,
      visRight,
      trebleBottomY,
      s,
      palette,
    );
    this.drawSingleHandSlursFlow(
      ctx,
      compiled,
      layout,
      'left',
      worldToScreenX,
      visLeft,
      visRight,
      bassBottomY,
      s,
      palette,
    );
  }

  private drawSlursAndTiesSheet(
    ctx: CanvasRenderingContext2D,
    compiled: CompiledChart,
    layout: SheetLayout,
    systemIndex: number,
    trebleBottomY: number,
    bassBottomY: number,
    s: number,
    palette: Palette,
  ): void {
    const drawHandSlurs = (hand: Hand) => {
      const bottomY = hand === 'right' ? trebleBottomY : bassBottomY;
      let slurStartNote: CompiledNote | null = null;

      for (const cn of compiled.allNotes) {
        if (cn.note.hand !== hand) continue;
        if (cn.note.slurStart) slurStartNote = cn;
        if (cn.note.slurEnd && slurStartNote && slurStartNote !== cn) {
          const p1 = tickToSheetPos(slurStartNote.note.tick, compiled, layout);
          const p2 = tickToSheetPos(cn.note.tick, compiled, layout);
          if (p1.systemIndex === systemIndex && p2.systemIndex === systemIndex && p2.x > p1.x + 6) {
            const curveAbove = hand === 'right';
            const y1 =
              this.posY(bottomY, slurStartNote.engravedStaffPosition, s) +
              (curveAbove ? -s * 1.3 : s * 1.3);
            const y2 =
              this.posY(bottomY, cn.engravedStaffPosition, s) + (curveAbove ? -s * 1.3 : s * 1.3);
            this.drawEngravedSlur(ctx, p1.x, y1, p2.x, y2, curveAbove, s, palette.inkMuted);
          }
          slurStartNote = null;
        }
      }
    };

    drawHandSlurs('right');
    drawHandSlurs('left');
  }

  private drawEngravedSlur(
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    above: boolean,
    s: number,
    color: string,
  ): void {
    const span = Math.max(10, x2 - x1);
    const arch = Math.min(s * 2.4, Math.max(s * 0.9, span * 0.08)) * (above ? -1 : 1);
    const cx1 = x1 + span * 0.25;
    const cx2 = x1 + span * 0.75;
    const midThick = Math.max(1.6, s * 0.2) * (above ? -1 : 1);

    ctx.save();
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.56;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.bezierCurveTo(cx1, y1 + arch, cx2, y2 + arch, x2, y2);
    ctx.bezierCurveTo(cx2, y2 + arch + midThick, cx1, y1 + arch + midThick, x1, y1);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawPlayhead(
    ctx: CanvasRenderingContext2D,
    x: number,
    topY: number,
    bottomY: number,
    palette: Palette,
    state: ScoreRenderState,
  ): void {
    ctx.save();
    const rx = Math.round(x) + 0.5;

    const glowGrad = ctx.createLinearGradient(rx - 22, 0, rx + 22, 0);
    glowGrad.addColorStop(0, 'rgba(0,0,0,0)');
    glowGrad.addColorStop(0.5, palette.playheadGlow);
    glowGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glowGrad;
    ctx.fillRect(rx - 22, topY, 44, bottomY - topY);

    const lineGrad = ctx.createLinearGradient(0, topY, 0, bottomY);
    lineGrad.addColorStop(0, 'rgba(222, 148, 42, 0.15)');
    lineGrad.addColorStop(0.12, palette.playheadCore);
    lineGrad.addColorStop(0.88, palette.playheadCore);
    lineGrad.addColorStop(1, 'rgba(222, 148, 42, 0.15)');
    ctx.strokeStyle = lineGrad;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(rx, topY);
    ctx.lineTo(rx, bottomY);
    ctx.stroke();

    ctx.fillStyle = palette.playheadCore;
    ctx.beginPath();
    ctx.moveTo(rx, topY - 4);
    ctx.lineTo(rx + 4.5, topY + 2);
    ctx.lineTo(rx, topY + 8);
    ctx.lineTo(rx - 4.5, topY + 2);
    ctx.closePath();
    ctx.fill();

    if (state.isCountdown && state.countdownBeat > 0) {
      const pulse = 1 + (1 - state.countdownProgress) * 0.25;
      ctx.save();
      ctx.translate(rx, topY - 18);
      ctx.scale(pulse, pulse);
      ctx.font = '700 18px "Inter", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = palette.playheadCore;
      ctx.fillText(String(state.countdownBeat), 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawHitBurst(
    ctx: CanvasRenderingContext2D,
    burst: HitVfxBurst,
    x: number,
    trebleBottomY: number,
    bassBottomY: number,
    s: number,
    palette: Palette,
    nowPerf: number,
  ): void {
    const t = Math.max(0, Math.min(1, (nowPerf - burst.createdAt) / burst.durationMs));
    const easeOut = 1 - Math.pow(1 - t, 3);
    const fade = 1 - Math.pow(t, 1.5);
    const bottomY = burst.hand === 'right' ? trebleBottomY : bassBottomY;

    const ringColor =
      burst.judgment === 'perfect'
        ? burst.hand === 'left'
          ? palette.leftInk
          : palette.rightInk
        : burst.judgment === 'great'
          ? palette.greatColor
          : burst.judgment === 'good'
            ? palette.goodColor
            : palette.missColor;

    ctx.save();
    for (const pos of burst.staffPositions) {
      const ny = this.posY(bottomY, pos, s);

      if (burst.judgment !== 'miss') {
        const radius = s * (0.65 + easeOut * (burst.judgment === 'perfect' ? 2.5 : 1.7));
        ctx.strokeStyle = ringColor;
        ctx.globalAlpha = fade * 0.8;
        ctx.lineWidth = Math.max(1, (1 - t) * 2.5);
        ctx.beginPath();
        ctx.arc(x, ny, radius, 0, Math.PI * 2);
        ctx.stroke();

        if (burst.judgment === 'perfect' && t < 0.4) {
          ctx.fillStyle = ringColor;
          ctx.globalAlpha = (1 - t / 0.4) * 0.35;
          ctx.beginPath();
          ctx.arc(x, ny, s * (0.8 + easeOut * 0.9), 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.strokeStyle = palette.missColor;
        ctx.globalAlpha = fade * 0.72;
        ctx.lineWidth = 1.8;
        const r = s * 0.55;
        ctx.beginPath();
        ctx.moveTo(x - r, ny - r);
        ctx.lineTo(x + r, ny + r);
        ctx.moveTo(x + r, ny - r);
        ctx.lineTo(x - r, ny + r);
        ctx.stroke();
      }
    }

    const midPos =
      burst.staffPositions.reduce((a, b) => a + b, 0) / Math.max(1, burst.staffPositions.length);
    const midY = this.posY(bottomY, midPos, s);
    for (const m of burst.motes) {
      const dist = easeOut * m.speed;
      const mx = x + Math.cos(m.angle) * dist;
      const my = midY + Math.sin(m.angle) * dist - easeOut * 8;
      ctx.fillStyle = ringColor;
      ctx.globalAlpha = fade * 0.85;
      ctx.beginPath();
      ctx.arc(mx, my, m.size * (1 - t * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }

    if (!burst.suppressText) {
      const labelY =
        burst.hand === 'right'
          ? trebleBottomY - s * 5.2 - easeOut * 14
          : bassBottomY + s * 2.1 + easeOut * 10;

      const labelText =
        burst.judgment === 'perfect'
          ? 'PERFECT'
          : burst.judgment === 'great'
            ? 'GREAT'
            : burst.judgment === 'good'
              ? 'GOOD'
              : 'MISS';

      ctx.globalAlpha = Math.min(1, fade * 1.25);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${burst.judgment === 'perfect' ? 12.5 : 11.5}px "Inter", system-ui, sans-serif`;
      ctx.fillStyle = ringColor;
      ctx.fillText(labelText, x, labelY);

      if (burst.deltaMs !== null && burst.judgment !== 'miss' && Math.abs(burst.deltaMs) >= 24) {
        const timingTag = burst.deltaMs < 0 ? 'EARLY' : 'LATE';
        ctx.font = '600 9px "Inter", system-ui, sans-serif';
        ctx.globalAlpha = fade * 0.78;
        ctx.fillText(timingTag, x, labelY + (burst.hand === 'right' ? 12 : -12));
      }
    }

    ctx.restore();
  }

  private drawCenterGutterJudgment(
    ctx: CanvasRenderingContext2D,
    x: number,
    gutterMidY: number,
    palette: Palette,
    nowPerf: number,
  ): void {
    const toast = this.latestGutterToast;
    if (!toast) return;
    const elapsed = nowPerf - toast.createdAt;
    if (elapsed >= toast.durationMs) {
      this.latestGutterToast = null;
      return;
    }

    const t = Math.max(0, Math.min(1, elapsed / toast.durationMs));
    const easeOut = 1 - Math.pow(1 - t, 3);
    const fade = t < 0.72 ? 1 : 1 - (t - 0.72) / 0.28;
    const y = gutterMidY + (1 - easeOut) * 3;

    const color =
      toast.judgment === 'perfect'
        ? palette.perfectColor
        : toast.judgment === 'great'
          ? palette.greatColor
          : toast.judgment === 'good'
            ? palette.goodColor
            : palette.missColor;

    const mainLabel =
      toast.judgment === 'perfect'
        ? 'PERFECT'
        : toast.judgment === 'great'
          ? 'GREAT'
          : toast.judgment === 'good'
            ? 'GOOD'
            : 'MISS';

    const timingSub =
      toast.deltaMs !== null && toast.judgment !== 'miss' && Math.abs(toast.deltaMs) >= 24
        ? toast.deltaMs < 0
          ? ' · EARLY'
          : ' · LATE'
        : '';

    const fullText = `${mainLabel}${timingSub}`;

    ctx.save();
    ctx.font = '700 10.5px "Inter", system-ui, sans-serif';
    const textW = ctx.measureText(fullText).width;
    const pillW = textW + 18;
    const pillH = 20;

    ctx.globalAlpha = fade * 0.88;
    ctx.fillStyle = palette.paperBgTop;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x - pillW * 0.5, y - pillH * 0.5, pillW, pillH, 999);
    ctx.fill();
    ctx.globalAlpha = fade * 0.42;
    ctx.stroke();

    ctx.globalAlpha = fade;
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fullText, x, y + 0.5);
    ctx.restore();
  }

  private drawComboEdgeAtmosphere(
    ctx: CanvasRenderingContext2D,
    combo: number,
    theme: ScoreTheme,
    nowPerf: number,
  ): void {
    const tier = Math.min(1, (combo - 15) / 55);
    const breathe = 0.65 + 0.35 * Math.sin(nowPerf / 520);
    const alpha = tier * breathe * (theme === 'midnight' ? 0.16 : 0.1);
    const edgeW = Math.min(72, this.width * 0.055);

    ctx.save();
    const leftGrad = ctx.createLinearGradient(0, 0, edgeW, 0);
    leftGrad.addColorStop(0, `rgba(86, 152, 255, ${alpha})`);
    leftGrad.addColorStop(1, 'rgba(86, 152, 255, 0)');
    ctx.fillStyle = leftGrad;
    ctx.fillRect(0, 0, edgeW, this.height);

    const rightGrad = ctx.createLinearGradient(this.width, 0, this.width - edgeW, 0);
    rightGrad.addColorStop(0, `rgba(228, 177, 94, ${alpha})`);
    rightGrad.addColorStop(1, 'rgba(228, 177, 94, 0)');
    ctx.fillStyle = rightGrad;
    ctx.fillRect(this.width - edgeW, 0, edgeW, this.height);
    ctx.restore();
  }
}
