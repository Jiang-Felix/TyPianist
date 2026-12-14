import { noteNameToMidi } from '../../core/chart/pitch';
import type {
  AccidentalType,
  Articulation,
  ChartNote,
  DynamicLevel,
  DynamicMarking,
  Hand,
  KeyMode,
  KeySignatureEvent,
  PedalEvent,
  SectionMarker,
  TempoEvent,
  TimeSignatureEvent,
} from '../../core/chart/types';

export const PPQ = 480;
export const W = PPQ * 4;     // 1920 whole
export const DH = PPQ * 3;    // 1440 dotted half
export const H = PPQ * 2;     // 960 half
export const DQ = PPQ * 1.5;  // 720 dotted quarter
export const Q = PPQ;         // 480 quarter
export const DE = PPQ * 0.75; // 360 dotted eighth
export const E = PPQ / 2;     // 240 eighth
export const S = PPQ / 4;     // 120 sixteenth
export const T8 = PPQ / 3;    // 160 eighth triplet

export interface NoteBuildOpts {
  vel?: number;
  art?: Articulation;
  rollStepMs?: number;
  sustainRatio?: number;
  slurStart?: boolean;
  slurEnd?: boolean;
  accidental?: AccidentalType;
}

/**
 * Clean musical measure-cursor builder supporting arbitrary mid-piece time signature,
 * key signature, and tempo changes without manual tick offset arithmetic errors.
 */
export class ScoreBuilder {
  public readonly notes: ChartNote[] = [];
  public readonly pedals: PedalEvent[] = [];
  public readonly dynamics: DynamicMarking[] = [];
  public readonly sections: SectionMarker[] = [];
  public readonly tempoMap: TempoEvent[] = [];
  public readonly timeSignatures: TimeSignatureEvent[] = [];
  public readonly keySignatures: KeySignatureEvent[] = [];

  private readonly prefix: string;
  private seq = 0;
  private barStartTicks: number[] = [0]; // 0-indexed: barStartTicks[bar-1]
  private barLengthTicks: number[] = [];
  private currentNum = 4;
  private currentDen = 4;

  constructor(
    prefix: string,
    initialBpm: number,
    initialFifths: number,
    initialMode: KeyMode = 'major',
    initialTimeNum = 4,
    initialTimeDen = 4,
  ) {
    this.prefix = prefix;
    this.currentNum = initialTimeNum;
    this.currentDen = initialTimeDen;
    this.tempoMap.push({ tick: 0, bpm: initialBpm, curve: 'step' });
    this.timeSignatures.push({ tick: 0, numerator: initialTimeNum, denominator: initialTimeDen });
    this.keySignatures.push({ tick: 0, fifths: initialFifths, mode: initialMode });
  }

  /**
   * Advances internal measure registry up to 1-based `bar` using current meter.
   */
  private ensureBar(bar: number): number {
    while (this.barStartTicks.length < bar) {
      const prevStart = this.barStartTicks[this.barStartTicks.length - 1];
      const len = Math.round(this.currentNum * ((4 / this.currentDen) * PPQ));
      this.barLengthTicks.push(len);
      this.barStartTicks.push(prevStart + len);
    }
    return this.barStartTicks[bar - 1];
  }

  public barTick(bar: number, beatOffsetQuarter = 0): number {
    const start = this.ensureBar(bar);
    return Math.round(start + beatOffsetQuarter * PPQ);
  }

  public setTimeSignature(bar: number, numerator: number, denominator: number): void {
    const tick = this.ensureBar(bar);
    this.currentNum = numerator;
    this.currentDen = denominator;
    this.timeSignatures.push({ tick, numerator, denominator });
  }

  public setKeySignature(bar: number, fifths: number, mode: KeyMode = 'major'): void {
    const tick = this.ensureBar(bar);
    this.keySignatures.push({ tick, fifths, mode });
  }

  public setTempo(
    bar: number,
    bpm: number,
    curve: 'step' | 'linear' = 'step',
    beatOffsetQuarter = 0,
  ): void {
    const tick = this.barTick(bar, beatOffsetQuarter);
    this.tempoMap.push({ tick, bpm, curve });
  }

  public section(bar: number, label: string, name: string): void {
    this.sections.push({ tick: this.ensureBar(bar), label, name });
  }

  public dyn(bar: number, beat: number, level: DynamicLevel): void {
    this.dynamics.push({ tick: this.barTick(bar, beat), level, hand: 'both' });
  }

  public ped(barStart: number, beatStart: number, barEnd: number, beatEnd: number): void {
    const tickStart = this.barTick(barStart, beatStart);
    const tickEnd = Math.max(tickStart + 60, this.barTick(barEnd, beatEnd) - 24);
    this.pedals.push({ tickStart, tickEnd, showMarking: true });
  }

  /**
   * Adds a single note or vertical chord on (1-based bar, 0-based quarter-note beat).
   */
  public add(
    hand: Hand,
    bar: number,
    beat: number,
    pitches: string | string[],
    durTicks: number,
    opts: NoteBuildOpts = {},
  ): void {
    const tick = this.barTick(bar, beat);
    const list = Array.isArray(pitches) ? pitches : [pitches];
    const baseVel = opts.vel ?? (hand === 'right' ? 0.72 : 0.56);
    const rollStep = opts.rollStepMs ?? 0;

    list.forEach((pitchName, idx) => {
      const voicingBoost =
        list.length > 1 && hand === 'right'
          ? idx === list.length - 1
            ? 0.06
            : -0.07
          : list.length > 1 && hand === 'left'
            ? idx === 0
              ? 0.04
              : -0.05
            : 0;

      const velocity = Math.max(0.14, Math.min(0.99, Number((baseVel + voicingBoost).toFixed(3))));
      this.notes.push({
        id: `${this.prefix}-${this.seq++}`,
        hand,
        midi: noteNameToMidi(pitchName),
        tick,
        durationTicks: Math.max(60, Math.round(durTicks)),
        velocity,
        articulation: opts.art ?? 'normal',
        rollOffsetMs: rollStep > 0 ? idx * rollStep : undefined,
        sustainRatio: opts.sustainRatio,
        accidental: opts.accidental,
        slurStart: idx === 0 ? opts.slurStart : undefined,
        slurEnd: idx === 0 ? opts.slurEnd : undefined,
      });
    });
  }

  /**
   * Adds a melodic or arpeggiated sequence of uniform rhythmic steps.
   */
  public run(
    hand: Hand,
    bar: number,
    startBeat: number,
    pitches: Array<string | string[] | null>,
    stepTicks: number,
    vels: number[] | number,
    art: Articulation = 'legato',
    addSlur = false,
  ): void {
    const nonNullIndices: number[] = [];
    pitches.forEach((p, idx) => {
      if (p !== null) nonNullIndices.push(idx);
    });
    const firstNonNull = nonNullIndices[0] ?? -1;
    const lastNonNull = nonNullIndices[nonNullIndices.length - 1] ?? -1;

    pitches.forEach((p, idx) => {
      if (p === null) return;
      const v = Array.isArray(vels) ? vels[idx % vels.length] : vels;
      const beat = startBeat + (idx * stepTicks) / PPQ;
      this.add(hand, bar, beat, p, stepTicks, {
        vel: v,
        art,
        slurStart: addSlur && idx === firstNonNull ? true : undefined,
        slurEnd: addSlur && idx === lastNonNull ? true : undefined,
      });
    });
  }
}
