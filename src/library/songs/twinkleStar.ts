import { noteNameToMidi } from '../../core/chart/pitch';
import type {
  Articulation,
  ChartNote,
  DynamicMarking,
  Hand,
  PedalEvent,
  SectionMarker,
  TempoEvent,
  TyPianistChart,
} from '../../core/chart/types';

const PPQ = 480;
const BAR = PPQ * 4; // 1920 ticks per 4/4 measure
const Q = PPQ;       // 480 quarter
const H = PPQ * 2;   // 960 half
const W = PPQ * 4;   // 1920 whole
const E = PPQ / 2;   // 240 eighth
const DQ = PPQ * 1.5; // 720 dotted quarter

interface NoteOpts {
  vel?: number;
  art?: Articulation;
  rollStepMs?: number;
  sustainRatio?: number;
  slurStart?: boolean;
  slurEnd?: boolean;
}

function buildTwinkleStarChart(): TyPianistChart {
  const notes: ChartNote[] = [];
  const pedals: PedalEvent[] = [];
  const dynamics: DynamicMarking[] = [];
  let seq = 0;

  /** Adds a single note or vertical chord at exact (bar 1-based, beat 0-based in quarter beats). */
  const add = (
    hand: Hand,
    bar: number,
    beat: number,
    pitches: string | string[],
    durTicks: number,
    opts: NoteOpts = {},
  ) => {
    const tick = Math.round((bar - 1) * BAR + beat * PPQ);
    const list = Array.isArray(pitches) ? pitches : [pitches];
    const baseVel = opts.vel ?? (hand === 'right' ? 0.72 : 0.56);
    const rollStep = opts.rollStepMs ?? 0;

    list.forEach((pitchName, idx) => {
      // Natural piano voicing: top melody note of a chord sings slightly brighter
      const voicingBoost =
        list.length > 1 && hand === 'right'
          ? idx === list.length - 1
            ? 0.06
            : -0.08
          : list.length > 1 && hand === 'left'
            ? idx === 0
              ? 0.04
              : -0.05
            : 0;

      const velocity = Math.max(0.18, Math.min(0.98, Number((baseVel + voicingBoost).toFixed(3))));
      notes.push({
        id: `tw-${seq++}`,
        hand,
        midi: noteNameToMidi(pitchName),
        tick,
        durationTicks: Math.round(durTicks),
        velocity,
        articulation: opts.art ?? 'normal',
        rollOffsetMs: rollStep > 0 ? idx * rollStep : undefined,
        sustainRatio: opts.sustainRatio,
        slurStart: idx === 0 ? opts.slurStart : undefined,
        slurEnd: idx === 0 ? opts.slurEnd : undefined,
      });
    });
  };

  /** Helper for eighth-note melodic or Alberti lines within a bar */
  const line = (
    hand: Hand,
    bar: number,
    startBeat: number,
    pitches: string[],
    stepTicks: number,
    vels: number[] | number,
    art: Articulation = 'legato',
  ) => {
    pitches.forEach((p, idx) => {
      const v = Array.isArray(vels) ? vels[idx % vels.length] : vels;
      const beat = startBeat + (idx * stepTicks) / PPQ;
      add(hand, bar, beat, p, stepTicks, {
        vel: v,
        art,
        slurStart: idx === 0 ? true : undefined,
        slurEnd: idx === pitches.length - 1 ? true : undefined,
      });
    });
  };

  const ped = (barStart: number, beatStart: number, barEnd: number, beatEnd: number) => {
    pedals.push({
      tickStart: Math.round((barStart - 1) * BAR + beatStart * PPQ),
      tickEnd: Math.round((barEnd - 1) * BAR + beatEnd * PPQ - 30),
      showMarking: true,
    });
  };

  const dyn = (bar: number, beat: number, level: DynamicMarking['level']) => {
    dynamics.push({
      tick: Math.round((bar - 1) * BAR + beat * PPQ),
      level,
      hand: 'both',
    });
  };

  // =========================================================================
  // SECTION A: 主题 · 星空初现 (Bars 1 - 12, C Major, mp -> mf -> mp)
  // =========================================================================
  dyn(1, 0, 'mp');

  // Bar 1: C C G G | LH warm half-note fifths
  add('right', 1, 0, 'C5', Q, { vel: 0.62, art: 'legato', slurStart: true });
  add('right', 1, 1, 'C5', Q, { vel: 0.64, art: 'legato' });
  add('right', 1, 2, 'G5', Q, { vel: 0.70, art: 'legato' });
  add('right', 1, 3, 'G5', Q, { vel: 0.68, art: 'legato' });
  add('left', 1, 0, ['C3', 'G3'], H, { vel: 0.48, art: 'legato' });
  add('left', 1, 2, ['E3', 'G3'], H, { vel: 0.46, art: 'legato' });
  ped(1, 0, 1, 4);

  // Bar 2: A A G -
  add('right', 2, 0, 'A5', Q, { vel: 0.74, art: 'legato' });
  add('right', 2, 1, 'A5', Q, { vel: 0.71, art: 'legato' });
  add('right', 2, 2, 'G5', H, { vel: 0.68, art: 'tenuto', slurEnd: true });
  add('left', 2, 0, ['F3', 'A3'], H, { vel: 0.50, art: 'legato' });
  add('left', 2, 2, ['E3', 'G3'], H, { vel: 0.46, art: 'legato' });
  ped(2, 0, 2, 2);
  ped(2, 2, 2, 4);

  // Bar 3: F F E E
  add('right', 3, 0, 'F5', Q, { vel: 0.66, art: 'legato', slurStart: true });
  add('right', 3, 1, 'F5', Q, { vel: 0.64, art: 'legato' });
  add('right', 3, 2, 'E5', Q, { vel: 0.65, art: 'legato' });
  add('right', 3, 3, 'E5', Q, { vel: 0.62, art: 'legato' });
  add('left', 3, 0, ['D3', 'A3'], H, { vel: 0.48, art: 'legato' });
  add('left', 3, 2, ['C3', 'G3'], H, { vel: 0.46, art: 'legato' });
  ped(3, 0, 3, 2);
  ped(3, 2, 3, 4);

  // Bar 4: D D C -
  add('right', 4, 0, 'D5', Q, { vel: 0.62, art: 'legato' });
  add('right', 4, 1, 'D5', Q, { vel: 0.60, art: 'legato' });
  add('right', 4, 2, 'C5', H, { vel: 0.58, art: 'tenuto', slurEnd: true });
  add('left', 4, 0, ['G2', 'F3'], H, { vel: 0.48, art: 'legato' });
  add('left', 4, 2, ['C3', 'E3'], H, { vel: 0.45, art: 'tenuto' });
  ped(4, 0, 4, 2);
  ped(4, 2, 4, 4);

  // Bars 5 - 8 (Phrase B): LH introduces gentle quarter-note broken motion
  dyn(5, 0, 'mf');

  // Bar 5: G G F F
  add('right', 5, 0, 'G5', Q, { vel: 0.74, art: 'legato', slurStart: true });
  add('right', 5, 1, 'G5', Q, { vel: 0.72, art: 'legato' });
  add('right', 5, 2, 'F5', Q, { vel: 0.70, art: 'legato' });
  add('right', 5, 3, 'F5', Q, { vel: 0.68, art: 'legato' });
  line('left', 5, 0, ['E3', 'G3', 'D3', 'G3'], Q, [0.54, 0.46, 0.52, 0.46], 'legato');
  ped(5, 0, 5, 2);
  ped(5, 2, 5, 4);

  // Bar 6: E E D -
  add('right', 6, 0, 'E5', Q, { vel: 0.70, art: 'legato' });
  add('right', 6, 1, 'E5', Q, { vel: 0.68, art: 'legato' });
  add('right', 6, 2, 'D5', H, { vel: 0.66, art: 'tenuto', slurEnd: true });
  line('left', 6, 0, ['C3', 'G3', 'G2', 'B2'], Q, [0.52, 0.46, 0.54, 0.48], 'legato');
  ped(6, 0, 6, 2);
  ped(6, 2, 6, 4);

  // Bar 7: G G F F (slightly warmer)
  add('right', 7, 0, ['E5', 'G5'], Q, { vel: 0.76, art: 'legato', slurStart: true });
  add('right', 7, 1, 'G5', Q, { vel: 0.73, art: 'legato' });
  add('right', 7, 2, ['D5', 'F5'], Q, { vel: 0.72, art: 'legato' });
  add('right', 7, 3, 'F5', Q, { vel: 0.69, art: 'legato' });
  line('left', 7, 0, ['C3', 'G3', 'B2', 'G3'], Q, [0.54, 0.46, 0.52, 0.46], 'legato');
  ped(7, 0, 7, 2);
  ped(7, 2, 7, 4);

  // Bar 8: E E D - (lead back to A')
  add('right', 8, 0, ['C5', 'E5'], Q, { vel: 0.70, art: 'legato' });
  add('right', 8, 1, 'E5', Q, { vel: 0.66, art: 'legato' });
  add('right', 8, 2, ['B4', 'D5'], H, { vel: 0.64, art: 'tenuto', slurEnd: true });
  add('left', 8, 0, 'A2', Q, { vel: 0.52, art: 'legato' });
  add('left', 8, 1, 'E3', Q, { vel: 0.46, art: 'legato' });
  add('left', 8, 2, ['G2', 'F3'], H, { vel: 0.52, art: 'tenuto' });
  ped(8, 0, 8, 2);
  ped(8, 2, 8, 4);

  // Bars 9 - 12 (Phrase A'): Lush return of Theme with flowing LH quarters
  dyn(9, 0, 'mf');

  // Bar 9: C C G G
  add('right', 9, 0, 'C5', Q, { vel: 0.70, art: 'legato', slurStart: true });
  add('right', 9, 1, 'C5', Q, { vel: 0.72, art: 'legato' });
  add('right', 9, 2, ['E5', 'G5'], Q, { vel: 0.76, art: 'legato' });
  add('right', 9, 3, 'G5', Q, { vel: 0.73, art: 'legato' });
  line('left', 9, 0, ['C3', 'G3', 'E3', 'G3'], Q, [0.55, 0.46, 0.52, 0.46], 'legato');
  ped(9, 0, 9, 4);

  // Bar 10: A A G -
  add('right', 10, 0, ['F5', 'A5'], Q, { vel: 0.78, art: 'legato' });
  add('right', 10, 1, 'A5', Q, { vel: 0.74, art: 'legato' });
  add('right', 10, 2, ['E5', 'G5'], H, { vel: 0.72, art: 'tenuto', slurEnd: true });
  line('left', 10, 0, ['F3', 'C4', 'E3', 'G3'], Q, [0.56, 0.48, 0.52, 0.46], 'legato');
  ped(10, 0, 10, 2);
  ped(10, 2, 10, 4);

  // Bar 11: F F E E
  add('right', 11, 0, ['D5', 'F5'], Q, { vel: 0.70, art: 'legato', slurStart: true });
  add('right', 11, 1, 'F5', Q, { vel: 0.67, art: 'legato' });
  add('right', 11, 2, ['C5', 'E5'], Q, { vel: 0.68, art: 'legato' });
  add('right', 11, 3, 'E5', Q, { vel: 0.64, art: 'legato' });
  line('left', 11, 0, ['D3', 'A3', 'C3', 'G3'], Q, [0.52, 0.45, 0.52, 0.45], 'legato');
  ped(11, 0, 11, 2);
  ped(11, 2, 11, 4);

  // Bar 12: D D C -
  add('right', 12, 0, ['B4', 'D5'], Q, { vel: 0.66, art: 'legato' });
  add('right', 12, 1, 'D5', Q, { vel: 0.62, art: 'legato' });
  add('right', 12, 2, ['E4', 'C5'], H, { vel: 0.64, art: 'tenuto', slurEnd: true });
  add('left', 12, 0, 'G2', Q, { vel: 0.54, art: 'legato' });
  add('left', 12, 1, 'F3', Q, { vel: 0.48, art: 'legato' });
  add('left', 12, 2, ['C3', 'G3'], H, { vel: 0.52, art: 'tenuto' });
  ped(12, 0, 12, 2);
  ped(12, 2, 12, 4);

  // =========================================================================
  // SECTION B: 变奏 I · 流光八音盒 (Bars 13 - 24, Sparkling RH Eighth-Note Var)
  // =========================================================================
  dyn(13, 0, 'mf');

  // Bar 13: C -> G sparkling eighths in RH over crisp LH bass/chord bounce
  line('right', 13, 0, ['C5', 'D5', 'E5', 'C5', 'G5', 'F5', 'E5', 'G5'], E, [0.74, 0.62, 0.66, 0.62, 0.78, 0.64, 0.68, 0.66], 'normal');
  add('left', 13, 0, ['C3', 'G3'], Q, { vel: 0.58, art: 'tenuto' });
  add('left', 13, 1, ['E3', 'G3'], Q, { vel: 0.46, art: 'staccato' });
  add('left', 13, 2, ['C3', 'G3'], Q, { vel: 0.56, art: 'tenuto' });
  add('left', 13, 3, ['E3', 'G3'], Q, { vel: 0.46, art: 'staccato' });

  // Bar 14: A -> G
  line('right', 14, 0, ['A5', 'B5', 'C6', 'A5'], E, [0.80, 0.68, 0.76, 0.68], 'normal');
  add('right', 14, 2, ['E5', 'G5'], H, { vel: 0.76, art: 'accent' });
  add('left', 14, 0, ['F3', 'A3'], Q, { vel: 0.60, art: 'tenuto' });
  add('left', 14, 1, 'C4', Q, { vel: 0.48, art: 'staccato' });
  add('left', 14, 2, ['E3', 'G3'], Q, { vel: 0.58, art: 'tenuto' });
  add('left', 14, 3, 'C4', Q, { vel: 0.48, art: 'staccato' });

  // Bar 15: F -> E
  line('right', 15, 0, ['F5', 'G5', 'A5', 'F5', 'E5', 'F5', 'G5', 'E5'], E, [0.74, 0.62, 0.68, 0.62, 0.72, 0.62, 0.68, 0.62], 'normal');
  add('left', 15, 0, ['D3', 'A3'], Q, { vel: 0.56, art: 'tenuto' });
  add('left', 15, 1, 'F3', Q, { vel: 0.46, art: 'staccato' });
  add('left', 15, 2, ['C3', 'G3'], Q, { vel: 0.56, art: 'tenuto' });
  add('left', 15, 3, 'E3', Q, { vel: 0.46, art: 'staccato' });

  // Bar 16: D -> C
  line('right', 16, 0, ['D5', 'E5', 'F5', 'D5'], E, [0.72, 0.62, 0.68, 0.60], 'normal');
  add('right', 16, 2, 'C5', H, { vel: 0.70, art: 'tenuto' });
  add('left', 16, 0, ['G2', 'F3'], Q, { vel: 0.58, art: 'tenuto' });
  add('left', 16, 1, ['B2', 'D3'], Q, { vel: 0.48, art: 'staccato' });
  add('left', 16, 2, ['C3', 'E3', 'G3'], H, { vel: 0.56, art: 'tenuto' });

  // Bar 17: G -> F (bright playful Mozart run)
  dyn(17, 0, 'f');
  line('right', 17, 0, ['G5', 'A5', 'G5', 'E5', 'F5', 'G5', 'F5', 'D5'], E, [0.82, 0.70, 0.74, 0.68, 0.78, 0.68, 0.72, 0.66], 'normal');
  add('left', 17, 0, ['E3', 'G3'], H, { vel: 0.60, art: 'tenuto' });
  add('left', 17, 2, ['D3', 'G3'], H, { vel: 0.58, art: 'tenuto' });

  // Bar 18: E -> D
  line('right', 18, 0, ['E5', 'F5', 'E5', 'C5'], E, [0.78, 0.66, 0.72, 0.64], 'normal');
  add('right', 18, 2, ['B4', 'D5'], H, { vel: 0.76, art: 'accent' });
  add('left', 18, 0, ['C3', 'G3'], H, { vel: 0.58, art: 'tenuto' });
  add('left', 18, 2, ['G2', 'B2', 'D3'], H, { vel: 0.62, art: 'tenuto' });

  // Bar 19: G -> F (ascending flourish!)
  line('right', 19, 0, ['G5', 'A5', 'B5', 'G5', 'F5', 'G5', 'A5', 'F5'], E, [0.82, 0.70, 0.78, 0.70, 0.80, 0.68, 0.76, 0.68], 'normal');
  add('left', 19, 0, ['E3', 'G3'], Q, { vel: 0.60, art: 'tenuto' });
  add('left', 19, 1, 'C4', Q, { vel: 0.50, art: 'staccato' });
  add('left', 19, 2, ['D3', 'A3'], Q, { vel: 0.60, art: 'tenuto' });
  add('left', 19, 3, 'F3', Q, { vel: 0.50, art: 'staccato' });

  // Bar 20: E -> D (dominant tension)
  line('right', 20, 0, ['E5', 'F5', 'G5', 'E5'], E, [0.78, 0.68, 0.74, 0.66], 'normal');
  add('right', 20, 2, ['B4', 'D5'], H, { vel: 0.76, art: 'accent' });
  add('left', 20, 0, ['C3', 'G3'], H, { vel: 0.58, art: 'tenuto' });
  add('left', 20, 2, ['G2', 'D3', 'F3'], H, { vel: 0.62, art: 'accent' });

  // Bar 21: C -> G climax return
  line('right', 21, 0, ['C5', 'D5', 'E5', 'G5', 'G5', 'A5', 'G5', 'E5'], E, [0.80, 0.68, 0.74, 0.76, 0.82, 0.72, 0.76, 0.68], 'normal');
  add('left', 21, 0, ['C3', 'E3', 'G3'], Q, { vel: 0.62, art: 'tenuto' });
  add('left', 21, 1, 'G3', Q, { vel: 0.50, art: 'staccato' });
  add('left', 21, 2, ['E3', 'G3'], Q, { vel: 0.60, art: 'tenuto' });
  add('left', 21, 3, 'C4', Q, { vel: 0.50, art: 'staccato' });

  // Bar 22: A -> G
  line('right', 22, 0, ['A5', 'B5', 'C6', 'A5'], E, [0.84, 0.72, 0.80, 0.72], 'normal');
  add('right', 22, 2, ['E5', 'G5'], H, { vel: 0.78, art: 'accent' });
  add('left', 22, 0, ['F3', 'A3', 'C4'], H, { vel: 0.62, art: 'tenuto' });
  add('left', 22, 2, ['E3', 'G3', 'C4'], H, { vel: 0.60, art: 'tenuto' });
  ped(22, 0, 22, 2);
  ped(22, 2, 22, 4);

  // Bar 23: F -> E
  line('right', 23, 0, ['F5', 'G5', 'A5', 'F5', 'E5', 'F5', 'G5', 'E5'], E, [0.76, 0.64, 0.72, 0.64, 0.74, 0.64, 0.70, 0.62], 'normal');
  add('left', 23, 0, ['D3', 'F3', 'A3'], H, { vel: 0.58, art: 'tenuto' });
  add('left', 23, 2, ['C3', 'E3', 'G3'], H, { vel: 0.56, art: 'tenuto' });
  ped(23, 0, 23, 2);
  ped(23, 2, 23, 4);

  // Bar 24: D -> C resolving into Nocturne
  line('right', 24, 0, ['D5', 'E5', 'F5', 'D5'], E, [0.72, 0.62, 0.68, 0.60], 'legato');
  add('right', 24, 2, ['E4', 'G4', 'C5'], H, { vel: 0.72, art: 'arpeggio', rollStepMs: 18 });
  add('left', 24, 0, ['G2', 'D3', 'F3'], H, { vel: 0.58, art: 'tenuto' });
  add('left', 24, 2, ['C3', 'G3'], H, { vel: 0.56, art: 'tenuto' });
  ped(24, 0, 24, 2);
  ped(24, 2, 24, 4);

  // =========================================================================
  // SECTION C: 变奏 II · 璀璨星河与终章 (Bars 25 - 38, Flowing LH Arpeggios + Singing RH Chords)
  // =========================================================================
  dyn(25, 0, 'mp');

  // Bar 25: LH sweeping eighth-note arpeggios! RH sings warm chords
  add('right', 25, 0, ['E4', 'C5'], Q, { vel: 0.72, art: 'legato', slurStart: true });
  add('right', 25, 1, 'C5', Q, { vel: 0.70, art: 'legato' });
  add('right', 25, 2, ['B4', 'G5'], Q, { vel: 0.76, art: 'legato' });
  add('right', 25, 3, 'G5', Q, { vel: 0.73, art: 'legato' });
  line('left', 25, 0, ['C3', 'G3', 'C4', 'G3', 'E3', 'G3', 'C4', 'G3'], E, [0.54, 0.44, 0.48, 0.42, 0.52, 0.44, 0.48, 0.42], 'legato');
  ped(25, 0, 25, 4);

  // Bar 26: A A G -
  add('right', 26, 0, ['C5', 'A5'], Q, { vel: 0.80, art: 'legato' });
  add('right', 26, 1, 'A5', Q, { vel: 0.75, art: 'legato' });
  add('right', 26, 2, ['C5', 'E5', 'G5'], H, { vel: 0.78, art: 'arpeggio', rollStepMs: 16, slurEnd: true });
  line('left', 26, 0, ['F2', 'C3', 'F3', 'A3', 'C3', 'G3', 'C4', 'G3'], E, [0.58, 0.46, 0.50, 0.46, 0.54, 0.46, 0.50, 0.44], 'legato');
  ped(26, 0, 26, 2);
  ped(26, 2, 26, 4);

  // Bar 27: F F E E
  add('right', 27, 0, ['A4', 'F5'], Q, { vel: 0.74, art: 'legato', slurStart: true });
  add('right', 27, 1, 'F5', Q, { vel: 0.70, art: 'legato' });
  add('right', 27, 2, ['G4', 'E5'], Q, { vel: 0.72, art: 'legato' });
  add('right', 27, 3, 'E5', Q, { vel: 0.68, art: 'legato' });
  line('left', 27, 0, ['D3', 'A3', 'D4', 'A3', 'C3', 'G3', 'C4', 'G3'], E, [0.54, 0.44, 0.48, 0.42, 0.54, 0.44, 0.48, 0.42], 'legato');
  ped(27, 0, 27, 2);
  ped(27, 2, 27, 4);

  // Bar 28: D D C -
  add('right', 28, 0, ['F4', 'D5'], Q, { vel: 0.72, art: 'legato' });
  add('right', 28, 1, 'D5', Q, { vel: 0.68, art: 'legato' });
  add('right', 28, 2, ['E4', 'G4', 'C5'], H, { vel: 0.72, art: 'tenuto', slurEnd: true });
  line('left', 28, 0, ['G2', 'D3', 'G3', 'F3', 'C3', 'G3', 'E3', 'G3'], E, [0.56, 0.46, 0.50, 0.46, 0.54, 0.46, 0.48, 0.42], 'legato');
  ped(28, 0, 28, 2);
  ped(28, 2, 28, 4);

  // Bar 29: Grand Climax (f!) - G G F F
  dyn(29, 0, 'f');
  add('right', 29, 0, ['C5', 'E5', 'G5'], Q, { vel: 0.84, art: 'arpeggio', rollStepMs: 14, slurStart: true });
  add('right', 29, 1, ['E5', 'G5'], Q, { vel: 0.78, art: 'legato' });
  add('right', 29, 2, ['B4', 'D5', 'F5'], Q, { vel: 0.82, art: 'legato' });
  add('right', 29, 3, ['D5', 'F5'], Q, { vel: 0.76, art: 'legato' });
  line('left', 29, 0, ['C3', 'G3', 'E4', 'G3', 'G2', 'D3', 'B3', 'D3'], E, [0.62, 0.50, 0.54, 0.48, 0.62, 0.50, 0.54, 0.48], 'legato');
  ped(29, 0, 29, 2);
  ped(29, 2, 29, 4);

  // Bar 30: E E D -
  add('right', 30, 0, ['A4', 'C5', 'E5'], Q, { vel: 0.82, art: 'legato' });
  add('right', 30, 1, ['C5', 'E5'], Q, { vel: 0.76, art: 'legato' });
  add('right', 30, 2, ['G4', 'B4', 'D5'], H, { vel: 0.80, art: 'tenuto', slurEnd: true });
  line('left', 30, 0, ['A2', 'E3', 'C4', 'E3', 'G2', 'D3', 'B3', 'D3'], E, [0.60, 0.48, 0.52, 0.46, 0.60, 0.48, 0.52, 0.46], 'legato');
  ped(30, 0, 30, 2);
  ped(30, 2, 30, 4);

  // Bar 31: G G F F (radiant high register echo)
  add('right', 31, 0, ['B4', 'E5', 'G5'], Q, { vel: 0.84, art: 'arpeggio', rollStepMs: 14, slurStart: true });
  add('right', 31, 1, ['E5', 'G5'], Q, { vel: 0.78, art: 'legato' });
  add('right', 31, 2, ['A4', 'D5', 'F5'], Q, { vel: 0.82, art: 'legato' });
  add('right', 31, 3, ['D5', 'F5'], Q, { vel: 0.76, art: 'legato' });
  line('left', 31, 0, ['E2', 'B2', 'G3', 'B2', 'D2', 'A2', 'F3', 'A2'], E, [0.62, 0.50, 0.54, 0.48, 0.62, 0.50, 0.54, 0.48], 'legato');
  ped(31, 0, 31, 2);
  ped(31, 2, 31, 4);

  // Bar 32: E E D - (dominant swell into final A')
  add('right', 32, 0, ['G4', 'C5', 'E5'], Q, { vel: 0.80, art: 'legato' });
  add('right', 32, 1, ['C5', 'E5'], Q, { vel: 0.74, art: 'legato' });
  add('right', 32, 2, ['F4', 'B4', 'D5'], H, { vel: 0.78, art: 'tenuto', slurEnd: true });
  line('left', 32, 0, ['C2', 'G2', 'E3', 'G2', 'G2', 'D3', 'G3', 'B3'], E, [0.62, 0.50, 0.54, 0.48, 0.62, 0.52, 0.56, 0.54], 'legato');
  ped(32, 0, 32, 2);
  ped(32, 2, 32, 4);

  // Bar 33: Final A' — Grand Singing Chorus (mf -> mp)
  dyn(33, 0, 'mf');
  add('right', 33, 0, ['E4', 'G4', 'C5'], Q, { vel: 0.78, art: 'arpeggio', rollStepMs: 15, slurStart: true });
  add('right', 33, 1, 'C5', Q, { vel: 0.74, art: 'legato' });
  add('right', 33, 2, ['B4', 'E5', 'G5'], Q, { vel: 0.82, art: 'legato' });
  add('right', 33, 3, 'G5', Q, { vel: 0.76, art: 'legato' });
  line('left', 33, 0, ['C3', 'G3', 'E4', 'G3', 'C3', 'G3', 'E4', 'G3'], E, [0.58, 0.46, 0.50, 0.44, 0.56, 0.46, 0.50, 0.44], 'legato');
  ped(33, 0, 33, 4);

  // Bar 34: A A G -
  add('right', 34, 0, ['C5', 'F5', 'A5'], Q, { vel: 0.84, art: 'arpeggio', rollStepMs: 14 });
  add('right', 34, 1, 'A5', Q, { vel: 0.78, art: 'legato' });
  add('right', 34, 2, ['C5', 'E5', 'G5'], H, { vel: 0.78, art: 'tenuto', slurEnd: true });
  line('left', 34, 0, ['F2', 'C3', 'A3', 'C4', 'E2', 'C3', 'G3', 'C4'], E, [0.60, 0.48, 0.52, 0.46, 0.58, 0.46, 0.50, 0.44], 'legato');
  ped(34, 0, 34, 2);
  ped(34, 2, 34, 4);

  // Bar 35: F F E E (softening tenderly)
  dyn(35, 0, 'mp');
  add('right', 35, 0, ['A4', 'D5', 'F5'], Q, { vel: 0.72, art: 'legato', slurStart: true });
  add('right', 35, 1, 'F5', Q, { vel: 0.66, art: 'legato' });
  add('right', 35, 2, ['G4', 'C5', 'E5'], Q, { vel: 0.70, art: 'legato' });
  add('right', 35, 3, 'E5', Q, { vel: 0.64, art: 'legato' });
  line('left', 35, 0, ['D3', 'A3', 'F3', 'A3', 'C3', 'G3', 'E3', 'G3'], E, [0.52, 0.42, 0.46, 0.40, 0.50, 0.42, 0.46, 0.40], 'legato');
  ped(35, 0, 35, 2);
  ped(35, 2, 35, 4);

  // Bar 36: D D C - (ritardando begins!)
  add('right', 36, 0, ['F4', 'B4', 'D5'], Q, { vel: 0.66, art: 'legato' });
  add('right', 36, 1, 'D5', Q, { vel: 0.60, art: 'legato' });
  add('right', 36, 2, ['E4', 'G4', 'C5'], H, { vel: 0.62, art: 'tenuto', slurEnd: true });
  add('left', 36, 0, ['G2', 'F3'], H, { vel: 0.50, art: 'legato' });
  add('left', 36, 2, ['C3', 'G3'], H, { vel: 0.48, art: 'legato' });
  ped(36, 0, 36, 2);
  ped(36, 2, 36, 4);

  // Bar 37: Coda — Starlight Echo (p, shimmering upper register)
  dyn(37, 0, 'p');
  add('right', 37, 0, 'C6', Q, { vel: 0.56, art: 'legato', slurStart: true });
  add('right', 37, 1, 'G5', Q, { vel: 0.52, art: 'legato' });
  add('right', 37, 2, 'E5', Q, { vel: 0.48, art: 'legato' });
  add('right', 37, 3, 'D5', Q, { vel: 0.46, art: 'legato', slurEnd: true });
  add('left', 37, 0, ['F2', 'C3', 'A3'], H, { vel: 0.44, art: 'arpeggio', rollStepMs: 24 });
  add('left', 37, 2, ['G2', 'D3', 'B3'], H, { vel: 0.42, art: 'arpeggio', rollStepMs: 24 });
  ped(37, 0, 37, 2);
  ped(37, 2, 37, 4);

  // Bar 38: Final Concert Fermata Chord (pp -> luminous rolled Cmaj9/C)
  dyn(38, 0, 'pp');
  add('right', 38, 0, ['E4', 'G4', 'D5', 'C6'], W, {
    vel: 0.54,
    art: 'arpeggio',
    rollStepMs: 36,
    sustainRatio: 1.35,
  });
  add('left', 38, 0, ['C2', 'G2', 'C3'], W, {
    vel: 0.50,
    art: 'arpeggio',
    rollStepMs: 32,
    sustainRatio: 1.35,
  });
  // Extra lyrical bell echo on beat 3 (optional? No, let the final whole chord ring majestically!)
  ped(38, 0, 39, 0);

  // Expressive tempo map with subtle concert phrasing & ending ritardando
  const tempoMap: TempoEvent[] = [
    { tick: 0, bpm: 102, curve: 'step' },
    { tick: 12 * BAR, bpm: 108, curve: 'step' }, // Section B brightens slightly
    { tick: 24 * BAR, bpm: 102, curve: 'step' }, // Section C warm lyrical tempo
    { tick: 35 * BAR, bpm: 102, curve: 'step' }, // Anchor before ritardando
    { tick: 37 * BAR, bpm: 84, curve: 'linear' }, // Gentle rit. into Coda
    { tick: 38 * BAR, bpm: 74, curve: 'linear' }, // Warm final cadence breath
  ];

  const sections: SectionMarker[] = [
    { tick: 0, label: 'A', name: '主题 · 星空初现' },
    { tick: 12 * BAR, label: 'B', name: '变奏 I · 流光八音盒' },
    { tick: 24 * BAR, label: 'C', name: '变奏 II · 璀璨星河' },
    { tick: 36 * BAR, label: 'Coda', name: '尾声 · 余韵' },
  ];

  // Unused DQ reference check silenced by using only needed constants
  void DQ;

  return {
    schemaVersion: '1.0',
    id: 'builtin-twinkle-star-concert',
    metadata: {
      title: '小星星 · 星空变奏',
      subtitle: 'Twinkle, Twinkle, Little Star — Concert Arrangement',
      composer: 'French Folk Melody / W. A. Mozart (K.265)',
      arranger: 'TyPianist Studio',
      difficulty: 2,
      difficultyLabel: 'Concert · 进阶入门',
      tags: ['古典', '双手完整编配', '变奏曲', 'C大调'],
      description:
        '专为左右分区键盘演奏设计的完整双手音乐会编配：包含经典抒情主题、莫扎特风格流光八分音符变奏、浪漫左手分解和弦夜曲段及柔美尾声，所有力度、连断奏、琶音滚奏与延音踏板均已精细预写。',
      createdAt: '2026-01-01T00:00:00.000Z',
      source: 'builtin',
    },
    timing: {
      ppq: PPQ,
      tempoMap,
      timeSignatures: [{ tick: 0, numerator: 4, denominator: 4 }],
      keySignatures: [{ tick: 0, fifths: 0, mode: 'major' }],
      countInBeats: 4,
    },
    sections,
    dynamics,
    pedals,
    notes,
  };
}

export const TWINKLE_STAR_CHART: TyPianistChart = buildTwinkleStarChart();
