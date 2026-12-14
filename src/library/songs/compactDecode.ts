import type { Articulation, ChartNote, PedalEvent, TempoEvent } from '../../core/chart/types';

/**
 * Compact tuple representation for large authentic Urtext scores so full 5,000+ note
 * masterworks stay lightweight in bundles while expanding cleanly into TyPianistChart v1.0.
 *
 * Tuple format:
 *   [hand(0=left, 1=right), midi, tick, durationTicks, velocityPct(5..100), artCode?, flags?, rollOffsetMs?, sustainPct?]
 *   artCode: 0=normal, 1=staccato, 2=legato, 3=accent, 4=tenuto, 5=arpeggio
 *   flags bitmask:
 *     1 = tieToNext
 *     2 = tieFromPrev
 *     4 = grace (acciaccatura / appoggiatura ornament folded into host beat)
 *     upper bits (flags >> 3) = graceOrder (0..7)
 */
export type CompactNoteTuple = readonly [
  hand: 0 | 1,
  midi: number,
  tick: number,
  durationTicks: number,
  velocityPct: number,
  artCode?: 0 | 1 | 2 | 3 | 4 | 5,
  flags?: number,
  rollOffsetMs?: number,
  sustainPct?: number,
];

export type CompactTempoTuple = readonly [
  tick: number,
  bpm: number,
  linear?: 0 | 1,
  label?: string,
];

export type CompactPedalTuple = readonly [tickStart: number, tickEnd: number];

const ART_BY_CODE: readonly Articulation[] = [
  'normal',
  'staccato',
  'legato',
  'accent',
  'tenuto',
  'arpeggio',
];

export function decodeCompactNotes(
  prefix: string,
  tuples: readonly CompactNoteTuple[],
): ChartNote[] {
  const notes: ChartNote[] = new Array(tuples.length);
  for (let i = 0; i < tuples.length; i++) {
    const t = tuples[i];
    const artCode = t[5] ?? 0;
    const flags = t[6] ?? 0;
    const rollMs = t[7];
    const sustainPct = t[8];

    const note: ChartNote = {
      id: `${prefix}-${i}`,
      hand: t[0] === 0 ? 'left' : 'right',
      midi: t[1],
      tick: t[2],
      durationTicks: Math.max(30, t[3]),
      velocity: Math.max(0.08, Math.min(1, t[4] / 100)),
    };
    if (artCode > 0 && artCode < ART_BY_CODE.length) {
      note.articulation = ART_BY_CODE[artCode];
    }
    if ((flags & 1) !== 0) note.tieToNext = true;
    if ((flags & 2) !== 0) note.tieFromPrev = true;
    if ((flags & 4) !== 0) {
      note.grace = true;
      note.graceOrder = flags >> 3;
    }
    if (rollMs && rollMs > 0) note.rollOffsetMs = rollMs;
    if (sustainPct && sustainPct > 0) note.sustainRatio = sustainPct / 100;
    notes[i] = note;
  }
  return notes;
}

export function decodeCompactTempos(tuples: readonly CompactTempoTuple[]): TempoEvent[] {
  return tuples.map(([tick, bpm, linear, label]) => ({
    tick,
    bpm,
    curve: linear === 1 ? 'linear' : 'step',
    label,
  }));
}

export function decodeCompactPedals(tuples: readonly CompactPedalTuple[]): PedalEvent[] {
  return tuples.map(([tickStart, tickEnd]) => ({
    tickStart,
    tickEnd,
    showMarking: true,
  }));
}
