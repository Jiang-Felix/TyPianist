import type { CompiledChart, PlayableHitEvent } from '../core/chart/types';
import type { HitJudgmentRecord, NotationMode } from '../core/game/types';
import { GrandStaffRenderer, type ScoreRenderState } from './scoreRenderer';
import { WaterfallRenderer } from './waterfallRenderer';

/**
 * Unified Dual-Mode Stage Renderer owning both the Grand Staff engraving engine
 * and the 88-Key Falling Notes (Waterfall) engine on a single HiDPI Canvas.
 * Enables 0ms, zero-remount switching between Staff and Waterfall even mid-song.
 */
export class StageViewportRenderer {
  public readonly staff: GrandStaffRenderer;
  public readonly waterfall: WaterfallRenderer;
  private activeMode: NotationMode = 'staff';

  constructor(canvas: HTMLCanvasElement) {
    this.staff = new GrandStaffRenderer(canvas);
    this.waterfall = new WaterfallRenderer(canvas);
  }

  public setChart(compiled: CompiledChart): void {
    this.staff.setChart(compiled);
    this.waterfall.setChart(compiled);
  }

  public resize(width: number, height: number): void {
    this.staff.resize(width, height);
    this.waterfall.resize(width, height);
  }

  public resetCamera(): void {
    this.staff.resetCamera();
    this.waterfall.resetCamera();
  }

  public triggerHitEffect(record: HitJudgmentRecord): void {
    if (this.activeMode === 'waterfall') {
      this.waterfall.triggerHitEffect(record);
    } else {
      this.staff.triggerHitEffect(record);
    }
  }

  public triggerFreeHitEffect(event: PlayableHitEvent): void {
    if (this.activeMode === 'waterfall') {
      this.waterfall.triggerFreeHitEffect(event);
    } else {
      this.staff.triggerFreeHitEffect(event);
    }
  }

  public render(state: ScoreRenderState): void {
    if (state.notationMode !== this.activeMode) {
      this.activeMode = state.notationMode;
      // Snap newly revealed renderer cleanly to current playback/free-cursor position
      if (this.activeMode === 'waterfall') {
        this.waterfall.resetCamera();
      } else {
        this.staff.resetCamera();
      }
    }

    if (this.activeMode === 'waterfall') {
      this.waterfall.render(state);
    } else {
      this.staff.render(state);
    }
  }
}
