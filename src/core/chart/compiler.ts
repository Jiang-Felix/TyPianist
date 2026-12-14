import {
  BASS_BOTTOM_DIATONIC,
  diatonicStepToStaffPosition,
  getKeySignatureAlterations,
  spellMidiPitch,
  TREBLE_BOTTOM_DIATONIC,
} from './pitch';
import { TimingMap } from './timingMap';
import type {
  AccidentalType,
  Articulation,
  BeamGroup,
  ChartNote,
  CompiledChart,
  CompiledMeasure,
  CompiledNote,
  Hand,
  InlineClefMarker,
  KeySignatureEvent,
  NoteDurationType,
  OctaveShiftSpan,
  OctaveShiftType,
  PedalEvent,
  PlayableHitEvent,
  RestSymbol,
  TimeSignatureEvent,
  TyPianistChart,
} from './types';

/**
 * Refined acoustic gate ratios calibrated to Steinway Model D damper physics:
 * - staccato: crisp yet resonant (never dry or plucky)
 * - normal: full natural tone without micro-gaps
 * - legato: overlaps smoothly into consecutive melody notes (finger legato)
 */
const ARTICULATION_SUSTAIN_RATIOS: Record<Articulation, number> = {
  staccato: 0.64,
  normal: 0.98,
  tenuto: 1.04,
  legato: 1.12,
  accent: 0.98,
  arpeggio: 1.1,
};

interface DurationCandidate {
  type: NoteDurationType;
  dots: 0 | 1 | 2;
  quarters: number;
}

const DURATION_CANDIDATES: DurationCandidate[] = [
  { type: 'whole', dots: 0, quarters: 4 },
  { type: 'half', dots: 2, quarters: 3.5 },
  { type: 'half', dots: 1, quarters: 3 },
  { type: 'half', dots: 0, quarters: 2 },
  { type: 'quarter', dots: 2, quarters: 1.75 },
  { type: 'quarter', dots: 1, quarters: 1.5 },
  { type: 'quarter', dots: 0, quarters: 1 },
  { type: 'eighth', dots: 1, quarters: 0.75 },
  { type: 'eighth', dots: 0, quarters: 0.5 },
  { type: 'sixteenth', dots: 1, quarters: 0.375 },
  { type: 'sixteenth', dots: 0, quarters: 0.25 },
  { type: 'thirtysecond', dots: 0, quarters: 0.125 },
];

export function classifyDuration(
  durationTicks: number,
  ppq: number,
): { durationType: NoteDurationType; dots: 0 | 1 | 2 } {
  const quarters = Math.max(0.0625, durationTicks / ppq);
  let best = DURATION_CANDIDATES[6];
  let bestDiff = Infinity;
  for (const c of DURATION_CANDIDATES) {
    const diff = Math.abs(quarters - c.quarters);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = c;
    }
  }
  return { durationType: best.type, dots: best.dots };
}

function durationToBeamCount(type: NoteDurationType): 0 | 1 | 2 | 3 {
  if (type === 'eighth') return 1;
  if (type === 'sixteenth') return 2;
  if (type === 'thirtysecond') return 3;
  return 0;
}

function measureLengthTicks(ts: TimeSignatureEvent, ppq: number): number {
  return Math.round(ts.numerator * ((4 / ts.denominator) * ppq));
}

function getEffectiveEventAtTick<T extends { tick: number }>(
  list: T[],
  tick: number,
  fallback: T,
): T {
  let result = fallback;
  for (const item of list) {
    if (item.tick <= tick) {
      result = item;
    } else {
      break;
    }
  }
  return result;
}

function decomposeRestSpan(
  hand: Hand,
  measureIndex: number,
  measureStartTick: number,
  measureTicks: number,
  startOffset: number,
  endOffset: number,
  ppq: number,
  ts: TimeSignatureEvent,
): RestSymbol[] {
  const span = endOffset - startOffset;
  if (span < ppq / 8) return [];

  if (startOffset === 0 && Math.abs(span - measureTicks) <= ppq / 16) {
    return [
      {
        hand,
        measureIndex,
        tick: measureStartTick,
        tickInMeasure: 0,
        durationTicks: measureTicks,
        durationType: 'whole',
        dots: 0,
        isWholeMeasure: true,
      },
    ];
  }

  const rests: RestSymbol[] = [];
  const beatTicks = Math.round((4 / ts.denominator) * ppq);
  let cursor = startOffset;

  const restUnitValues: Array<{ type: NoteDurationType; dots: 0 | 1 | 2; ticks: number }> = [
    { type: 'half', dots: 1, ticks: Math.round(ppq * 3) },
    { type: 'half', dots: 0, ticks: Math.round(ppq * 2) },
    { type: 'quarter', dots: 1, ticks: Math.round(ppq * 1.5) },
    { type: 'quarter', dots: 0, ticks: ppq },
    { type: 'eighth', dots: 0, ticks: Math.round(ppq * 0.5) },
    { type: 'sixteenth', dots: 0, ticks: Math.round(ppq * 0.25) },
  ];

  let safety = 0;
  while (cursor < endOffset - ppq / 16 && safety < 32) {
    safety++;
    const remaining = endOffset - cursor;
    const halfBar = ts.numerator === 4 && ts.denominator === 4 ? ppq * 2 : measureTicks;
    const nextBoundary =
      cursor < halfBar && cursor + remaining > halfBar ? halfBar : endOffset;
    const maxAllowed = nextBoundary - cursor;

    let chosen: (typeof restUnitValues)[number] | null = null;
    for (const unit of restUnitValues) {
      if (unit.ticks <= maxAllowed + 2) {
        if (
          unit.type === 'half' &&
          ts.numerator === 4 &&
          ts.denominator === 4 &&
          cursor % (ppq * 2) !== 0
        ) {
          continue;
        }
        if (unit.dots > 0 && cursor % beatTicks !== 0) {
          continue;
        }
        chosen = unit;
        break;
      }
    }

    if (!chosen) break;
    rests.push({
      hand,
      measureIndex,
      tick: measureStartTick + cursor,
      tickInMeasure: cursor,
      durationTicks: chosen.ticks,
      durationType: chosen.type,
      dots: chosen.dots,
    });
    cursor += chosen.ticks;
  }

  return rests;
}

function buildMeasureRests(
  hand: Hand,
  measureIndex: number,
  measureStartTick: number,
  measureTicks: number,
  notes: CompiledNote[],
  ppq: number,
  ts: TimeSignatureEvent,
): RestSymbol[] {
  const realNotes = notes.filter((n) => !n.note.grace);
  if (realNotes.length === 0) {
    return decomposeRestSpan(
      hand,
      measureIndex,
      measureStartTick,
      measureTicks,
      0,
      measureTicks,
      ppq,
      ts,
    );
  }

  const intervals = realNotes
    .map((n) => ({
      start: Math.max(0, n.note.tick - measureStartTick),
      end: Math.min(measureTicks, n.note.tick - measureStartTick + n.note.durationTicks),
    }))
    .sort((a, b) => a.start - b.start);

  const merged: Array<{ start: number; end: number }> = [];
  for (const iv of intervals) {
    if (merged.length === 0 || iv.start > merged[merged.length - 1].end + ppq / 16) {
      merged.push({ ...iv });
    } else {
      merged[merged.length - 1].end = Math.max(merged[merged.length - 1].end, iv.end);
    }
  }

  const rests: RestSymbol[] = [];
  let cursor = 0;
  for (const iv of merged) {
    if (iv.start - cursor >= ppq / 4 - 4) {
      rests.push(
        ...decomposeRestSpan(
          hand,
          measureIndex,
          measureStartTick,
          measureTicks,
          cursor,
          iv.start,
          ppq,
          ts,
        ),
      );
    }
    cursor = Math.max(cursor, iv.end);
  }

  if (measureTicks - cursor >= ppq / 4 - 4) {
    rests.push(
      ...decomposeRestSpan(
        hand,
        measureIndex,
        measureStartTick,
        measureTicks,
        cursor,
        measureTicks,
        ppq,
        ts,
      ),
    );
  }

  return rests;
}

function buildMeasureBeams(
  hand: Hand,
  measureIndex: number,
  measureStartTick: number,
  notes: CompiledNote[],
  ppq: number,
  ts: TimeSignatureEvent,
): BeamGroup[] {
  const mainNotes = notes.filter((n) => !n.note.grace);
  if (mainNotes.length === 0) return [];

  const columnMap = new Map<number, CompiledNote[]>();
  for (const cn of mainNotes) {
    const arr = columnMap.get(cn.note.tick);
    if (arr) arr.push(cn);
    else columnMap.set(cn.note.tick, [cn]);
  }

  const sortedTicks = [...columnMap.keys()].sort((a, b) => a - b);
  const columns = sortedTicks.map((tick) => {
    const colNotes = columnMap.get(tick)!;
    let maxBeam: 0 | 1 | 2 | 3 = 0;
    let hasNonBeamable = false;
    let minDurTicks = Infinity;
    for (const cn of colNotes) {
      const bc = durationToBeamCount(cn.durationType);
      if (bc === 0) hasNonBeamable = true;
      if (bc > maxBeam) maxBeam = bc;
      if (cn.note.durationTicks < minDurTicks) minDurTicks = cn.note.durationTicks;
    }
    return {
      tick,
      tickInMeasure: tick - measureStartTick,
      timeMs: colNotes[0].startMs,
      notes: colNotes,
      beamCount: hasNonBeamable ? (0 as const) : maxBeam,
      minDurTicks,
    };
  });

  const isCompound = ts.denominator === 8 && ts.numerator % 3 === 0;
  const beatGroupTicks = isCompound ? Math.round(ppq * 1.5) : ppq;
  const halfBarGroupTicks =
    ts.numerator === 4 && ts.denominator === 4 ? ppq * 2 : beatGroupTicks;

  const beams: BeamGroup[] = [];
  let currentCols: typeof columns = [];

  const flush = () => {
    if (currentCols.length >= 2) {
      let maxAbove = -Infinity;
      let maxBelow = -Infinity;
      for (const col of currentCols) {
        for (const n of col.notes) {
          maxAbove = Math.max(maxAbove, n.engravedStaffPosition - 4);
          maxBelow = Math.max(maxBelow, 4 - n.engravedStaffPosition);
        }
      }
      const stemDirection: 'up' | 'down' = maxAbove >= maxBelow ? 'down' : 'up';
      for (const col of currentCols) {
        for (const n of col.notes) {
          n.stemDirection = stemDirection;
        }
      }
      beams.push({
        id: `beam-${measureIndex}-${hand}-${beams.length}`,
        hand,
        measureIndex,
        stemDirection,
        columns: currentCols.map((c) => ({
          tick: c.tick,
          timeMs: c.timeMs,
          notes: c.notes,
          beamCount: c.beamCount as 1 | 2 | 3,
        })),
      });
    }
    currentCols = [];
  };

  for (let i = 0; i < columns.length; i++) {
    const col = columns[i];
    if (col.beamCount === 0) {
      flush();
      continue;
    }
    if (currentCols.length === 0) {
      currentCols.push(col);
      continue;
    }
    const prev = currentCols[currentCols.length - 1];
    const gap = col.tick - (prev.tick + prev.minDurTicks);
    const hasSubEighth = col.beamCount >= 2 || currentCols.some((c) => c.beamCount >= 2);
    const bucketSize = hasSubEighth ? beatGroupTicks : halfBarGroupTicks;

    const prevBucket = Math.floor(prev.tickInMeasure / bucketSize);
    const currBucket = Math.floor(col.tickInMeasure / bucketSize);

    if (gap <= ppq / 12 && prevBucket === currBucket && currentCols.length < 4) {
      currentCols.push(col);
    } else {
      flush();
      currentCols.push(col);
    }
  }
  flush();

  return beams;
}

function resolveChordGeometry(notes: CompiledNote[]): void {
  const mainNotes = notes.filter((n) => !n.note.grace);
  const byTick = new Map<number, CompiledNote[]>();
  for (const n of mainNotes) {
    const arr = byTick.get(n.note.tick);
    if (arr) arr.push(n);
    else byTick.set(n.note.tick, [n]);
  }

  for (const chord of byTick.values()) {
    chord.sort((a, b) => a.engravedStaffPosition - b.engravedStaffPosition);
    const minPos = chord[0].engravedStaffPosition;
    const maxPos = chord[chord.length - 1].engravedStaffPosition;
    const distAbove = maxPos - 4;
    const distBelow = 4 - minPos;
    const dir: 'up' | 'down' = distAbove >= distBelow ? 'down' : 'up';
    for (const n of chord) {
      n.stemDirection = dir;
      n.headOffsetSide = 0;
    }

    if (chord.length >= 2) {
      if (dir === 'up') {
        for (let i = 1; i < chord.length; i++) {
          if (
            chord[i].engravedStaffPosition - chord[i - 1].engravedStaffPosition <= 1 &&
            chord[i - 1].headOffsetSide === 0
          ) {
            chord[i].headOffsetSide = 1;
          }
        }
      } else {
        for (let i = chord.length - 2; i >= 0; i--) {
          if (
            chord[i + 1].engravedStaffPosition - chord[i].engravedStaffPosition <= 1 &&
            chord[i + 1].headOffsetSide === 0
          ) {
            chord[i].headOffsetSide = -1;
          }
        }
      }
    }
  }
}

/**
 * Computes concert-standard 8va / 15ma / 8vb octave-shift brackets with smooth hysteresis
 * AND right-hand inline bass-clef regions (e.g., Beethoven Moonlight 3rd Bar 1 low register!)
 * so extreme pitches NEVER drown in 8+ ledger lines or clip off the canvas.
 */
function applyOctaveAndClefEngraving(
  allNotes: CompiledNote[],
  ppq: number,
): { octaveShiftSpans: OctaveShiftSpan[]; inlineClefs: InlineClefMarker[] } {
  const octaveShiftSpans: OctaveShiftSpan[] = [];
  const inlineClefs: InlineClefMarker[] = [];
  let spanSeq = 0;

  const groupColumns = (hand: Hand) => {
    const map = new Map<number, CompiledNote[]>();
    for (const cn of allNotes) {
      if (cn.note.hand !== hand) continue;
      const arr = map.get(cn.note.tick);
      if (arr) arr.push(cn);
      else map.set(cn.note.tick, [cn]);
    }
    return [...map.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([tick, notes]) => {
        let minPos = Infinity;
        let maxPos = -Infinity;
        let maxEndTick = tick;
        for (const n of notes) {
          if (n.staffPosition < minPos) minPos = n.staffPosition;
          if (n.staffPosition > maxPos) maxPos = n.staffPosition;
          if (n.note.tick + n.note.durationTicks > maxEndTick) {
            maxEndTick = n.note.tick + n.note.durationTicks;
          }
        }
        return { tick, notes, minPos, maxPos, maxEndTick };
      });
  };

  // 1. Right Hand: 8va (trigger >= E6, staffPos >= 14), 15ma (trigger >= E7, staffPos >= 21),
  //    AND temporary inline Bass Clef for deep low RH passages (e.g. Moonlight 3rd Bar 1 G#2-C#3-E3!)
  const rhCols = groupColumns('right');
  let activeRhOct: { type: OctaveShiftType; delta: number; startTick: number; endTick: number } | null = null;
  let rhInBassClef = false;

  const flushRhOct = () => {
    if (activeRhOct) {
      octaveShiftSpans.push({
        id: `oct-${spanSeq++}`,
        hand: 'right',
        type: activeRhOct.type,
        diatonicDelta: activeRhOct.delta,
        startTick: activeRhOct.startTick,
        endTick: activeRhOct.endTick,
      });
      activeRhOct = null;
    }
  };

  for (let i = 0; i < rhCols.length; i++) {
    const col = rhCols[i];
    const prevCol = i > 0 ? rhCols[i - 1] : null;
    const gapTicks = prevCol ? col.tick - prevCol.maxEndTick : 0;

    // Inline bass clef check for very low RH passages (<= F3, staffPos <= -6)
    if (!rhInBassClef && col.maxPos <= -5) {
      // Only switch to inline bass clef if at least 2 consecutive columns stay below Middle C
      const nextCol = rhCols[i + 1];
      if (nextCol && nextCol.maxPos <= -1 && nextCol.tick - col.tick <= ppq * 2) {
        flushRhOct();
        rhInBassClef = true;
        inlineClefs.push({ hand: 'right', tick: col.tick, clef: 'bass' });
      }
    } else if (rhInBassClef && (col.maxPos >= 0 || gapTicks > ppq * 3)) {
      // Return cleanly to treble clef once notes reach E4 or above
      rhInBassClef = false;
      inlineClefs.push({ hand: 'right', tick: col.tick, clef: 'treble' });
    }

    if (rhInBassClef) {
      for (const cn of col.notes) {
        cn.clef = 'bass';
        cn.engravedStaffPosition = cn.diatonicStep - BASS_BOTTOM_DIATONIC;
        cn.octaveShift = null;
      }
      continue;
    }

    // Octave alta (8va / 15ma) hysteresis state machine
    if (activeRhOct && gapTicks > ppq * 2) {
      flushRhOct();
    }

    if (col.maxPos >= 21) {
      // Needs 15ma (>= E7)
      if (!activeRhOct || activeRhOct.type !== '15ma') {
        flushRhOct();
        activeRhOct = {
          type: '15ma',
          delta: -14,
          startTick: col.tick,
          endTick: col.maxEndTick,
        };
      } else {
        activeRhOct.endTick = Math.max(activeRhOct.endTick, col.maxEndTick);
      }
    } else if (col.maxPos >= 14) {
      // Needs 8va (>= E6 -> 3+ ledger lines above treble staff)
      if (!activeRhOct) {
        activeRhOct = {
          type: '8va',
          delta: -7,
          startTick: col.tick,
          endTick: col.maxEndTick,
        };
      } else if (activeRhOct.type === '15ma' && col.minPos < 15) {
        // Step smoothly down from 15ma to 8va
        flushRhOct();
        activeRhOct = {
          type: '8va',
          delta: -7,
          startTick: col.tick,
          endTick: col.maxEndTick,
        };
      } else {
        activeRhOct.endTick = Math.max(activeRhOct.endTick, col.maxEndTick);
      }
    } else if (activeRhOct) {
      // Hysteresis: keep 8va active while notes remain comfortably in upper treble (minPos >= 5 -> C5+)
      // and avoid forcing bottom chord notes far below the staff
      const keep15 = activeRhOct.type === '15ma' && col.minPos >= 14;
      const keep8 = activeRhOct.type === '8va' && col.minPos >= 5 && col.maxPos >= 9;
      if (keep15 || keep8) {
        activeRhOct.endTick = Math.max(activeRhOct.endTick, col.maxEndTick);
      } else {
        flushRhOct();
      }
    }

    for (const cn of col.notes) {
      cn.clef = 'treble';
      if (activeRhOct) {
        cn.octaveShift = activeRhOct.type;
        cn.engravedStaffPosition = cn.staffPosition + activeRhOct.delta;
      } else {
        cn.octaveShift = null;
        cn.engravedStaffPosition = cn.staffPosition;
      }
    }
  }
  flushRhOct();

  // 2. Left Hand: 8vb (trigger <= B1, staffPos <= -5 -> 3+ ledger lines below bass staff!)
  const lhCols = groupColumns('left');
  let activeLhOct: { startTick: number; endTick: number } | null = null;

  const flushLhOct = () => {
    if (activeLhOct) {
      octaveShiftSpans.push({
        id: `oct-${spanSeq++}`,
        hand: 'left',
        type: '8vb',
        diatonicDelta: 7,
        startTick: activeLhOct.startTick,
        endTick: activeLhOct.endTick,
      });
      activeLhOct = null;
    }
  };

  for (let i = 0; i < lhCols.length; i++) {
    const col = lhCols[i];
    const prevCol = i > 0 ? lhCols[i - 1] : null;
    const gapTicks = prevCol ? col.tick - prevCol.maxEndTick : 0;

    if (activeLhOct && gapTicks > ppq * 2) {
      flushLhOct();
    }

    // Trigger 8vb if bottom bass note drops to <= A1 (staffPos <= -6 -> 4+ ledger lines below bass staff)
    // and bridge smoothly across alternating bass figures so single-note 8vb stubs never flicker!
    if (col.minPos <= -6 && col.maxPos <= 5) {
      if (!activeLhOct) {
        activeLhOct = { startTick: col.tick, endTick: col.maxEndTick };
      } else {
        activeLhOct.endTick = Math.max(activeLhOct.endTick, col.maxEndTick);
      }
    } else if (activeLhOct) {
      const nextCol = lhCols[i + 1];
      const bridgesLow =
        nextCol !== undefined &&
        nextCol.tick - col.tick <= ppq &&
        nextCol.minPos <= -6 &&
        col.maxPos <= 3;
      if ((col.minPos <= -3 && col.maxPos <= 4) || bridgesLow) {
        activeLhOct.endTick = Math.max(activeLhOct.endTick, col.maxEndTick);
      } else {
        flushLhOct();
      }
    }

    for (const cn of col.notes) {
      cn.clef = 'bass';
      if (activeLhOct) {
        cn.octaveShift = '8vb';
        cn.engravedStaffPosition = cn.staffPosition + 7;
      } else {
        cn.octaveShift = null;
        cn.engravedStaffPosition = cn.staffPosition;
      }
    }
  }
  flushLhOct();

  void TREBLE_BOTTOM_DIATONIC;
  return { octaveShiftSpans, inlineClefs };
}

function findPedalEndTick(tick: number, pedals: PedalEvent[]): number | null {
  for (const p of pedals) {
    if (tick >= p.tickStart && tick < p.tickEnd) {
      return p.tickEnd;
    }
  }
  return null;
}

/**
 * Compiles a standardized TyPianistChart into an engraving-ready, gameplay-ready CompiledChart.
 */
export function compileChart(chart: TyPianistChart): CompiledChart {
  const ppq = chart.timing.ppq || 480;
  const timingMap = new TimingMap(ppq, chart.timing.tempoMap);
  const timeSigs = [...chart.timing.timeSignatures].sort((a, b) => a.tick - b.tick);
  const keySigs = [...chart.timing.keySignatures].sort((a, b) => a.tick - b.tick);
  const pedals = [...(chart.pedals ?? [])].sort((a, b) => a.tickStart - b.tickStart);

  const defaultTs: TimeSignatureEvent = timeSigs[0] ?? { tick: 0, numerator: 4, denominator: 4 };
  const defaultKs: KeySignatureEvent = keySigs[0] ?? { tick: 0, fifths: 0, mode: 'major' };

  const sortedNotes = [...chart.notes].sort(
    (a, b) =>
      a.tick - b.tick ||
      (a.hand === b.hand
        ? Number(Boolean(b.grace)) - Number(Boolean(a.grace)) ||
          (a.graceOrder ?? 0) - (b.graceOrder ?? 0) ||
          a.midi - b.midi
        : a.hand === 'left'
          ? -1
          : 1),
  );

  let maxEndTick = measureLengthTicks(defaultTs, ppq);
  for (const n of sortedNotes) {
    const end = n.tick + Math.max(1, n.durationTicks);
    if (end > maxEndTick) maxEndTick = end;
  }

  const measures: CompiledMeasure[] = [];
  let cursorTick = 0;
  let measureIdx = 0;
  let prevTs: TimeSignatureEvent | null = null;
  let prevKs: KeySignatureEvent | null = null;

  const sectionsByTick = new Map<
    number,
    typeof chart.sections extends Array<infer U> | undefined ? U : never
  >();
  for (const s of chart.sections ?? []) {
    sectionsByTick.set(s.tick, s);
  }
  const tempoByTick = new Map<number, (typeof chart.timing.tempoMap)[number]>();
  for (const t of chart.timing.tempoMap) {
    tempoByTick.set(t.tick, t);
  }

  while (cursorTick < maxEndTick || measures.length === 0) {
    const ts = getEffectiveEventAtTick(timeSigs, cursorTick, defaultTs);
    const ks = getEffectiveEventAtTick(keySigs, cursorTick, defaultKs);
    const lenTicks = measureLengthTicks(ts, ppq);
    const endTick = cursorTick + lenTicks;

    const showTimeSignature =
      prevTs === null || prevTs.numerator !== ts.numerator || prevTs.denominator !== ts.denominator;
    const showKeySignature =
      prevKs === null || prevKs.fifths !== ks.fifths || prevKs.mode !== ks.mode;

    const measureDynamics = (chart.dynamics ?? []).filter(
      (d) => d.tick >= cursorTick && d.tick < endTick,
    );
    const measurePedals = pedals
      .filter((p) => p.tickEnd > cursorTick && p.tickStart < endTick)
      .map((p) => ({
        startTick: Math.max(cursorTick, p.tickStart),
        endTick: Math.min(endTick, p.tickEnd),
        isStart: p.tickStart >= cursorTick && p.tickStart < endTick && p.showMarking !== false,
        isEnd: p.tickEnd > cursorTick && p.tickEnd <= endTick && p.showMarking !== false,
      }));

    // Pick any tempo change occurring inside this measure (preferring start of measure or explicit label)
    let measureTempo = tempoByTick.get(cursorTick);
    if (!measureTempo) {
      for (const tm of chart.timing.tempoMap) {
        if (tm.tick > cursorTick && tm.tick < endTick && tm.label) {
          measureTempo = tm;
          break;
        }
      }
    }

    measures.push({
      index: measureIdx,
      number: measureIdx + 1,
      startTick: cursorTick,
      endTick,
      startMs: timingMap.tickToMs(cursorTick),
      endMs: timingMap.tickToMs(endTick),
      timeSignature: ts,
      keySignature: ks,
      showTimeSignature,
      showKeySignature,
      tempoChange: measureTempo,
      section: sectionsByTick.get(cursorTick),
      dynamics: measureDynamics,
      leftNotes: [],
      rightNotes: [],
      leftRests: [],
      rightRests: [],
      beams: [],
      octaveShifts: [],
      inlineClefs: [],
      pedals: measurePedals,
    });

    prevTs = ts;
    prevKs = ks;
    cursorTick = endTick;
    measureIdx++;
    if (measureIdx > 2000) break;
  }

  const findMeasureIndex = (tick: number): number => {
    let lo = 0;
    let hi = measures.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >>> 1;
      if (measures[mid].startTick <= tick) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };

  // Detect tie continuations automatically if tieToNext is set on an earlier note
  const autoTieContinuationIds = new Set<string>();
  const tieEndTickOverride = new Map<string, number>();

  for (let i = 0; i < sortedNotes.length; i++) {
    const n = sortedNotes[i];
    if (!n.tieToNext || autoTieContinuationIds.has(n.id)) continue;
    let chainEnd = n.tick + n.durationTicks;
    let current = n;
    for (let j = i + 1; j < sortedNotes.length; j++) {
      const candidate = sortedNotes[j];
      if (candidate.tick > chainEnd + 4) break;
      if (
        candidate.hand === current.hand &&
        candidate.midi === current.midi &&
        Math.abs(candidate.tick - chainEnd) <= 4
      ) {
        autoTieContinuationIds.add(candidate.id);
        chainEnd = candidate.tick + candidate.durationTicks;
        current = candidate;
        if (!candidate.tieToNext) break;
      }
    }
    tieEndTickOverride.set(n.id, chainEnd);
  }

  const allNotes: CompiledNote[] = [];
  const noteById = new Map<string, CompiledNote>();
  let minMidi = 108;
  let maxMidi = 21;

  const notesByMeasure = new Map<number, ChartNote[]>();
  for (const n of sortedNotes) {
    const mIdx = findMeasureIndex(n.tick);
    const list = notesByMeasure.get(mIdx);
    if (list) list.push(n);
    else notesByMeasure.set(mIdx, [n]);
  }

  for (const measure of measures) {
    const rawInMeasure = notesByMeasure.get(measure.index) ?? [];
    const keyAlts = getKeySignatureAlterations(measure.keySignature.fifths);
    const activeAltsLeft = new Map<number, number>();
    const activeAltsRight = new Map<number, number>();

    for (const raw of rawInMeasure) {
      if (raw.midi < minMidi) minMidi = raw.midi;
      if (raw.midi > maxMidi) maxMidi = raw.midi;

      const spelled = spellMidiPitch(raw.midi, measure.keySignature.fifths, raw.accidental);
      const handAlts = raw.hand === 'left' ? activeAltsLeft : activeAltsRight;
      const defaultKeyAlt = keyAlts.get(spelled.letterIdx) ?? 0;
      const currentEffectiveAlt = handAlts.get(spelled.diatonicStep) ?? defaultKeyAlt;

      let displayAccidental: AccidentalType | null = null;
      if (spelled.alteration !== currentEffectiveAlt) {
        displayAccidental =
          spelled.alteration === 1
            ? 'sharp'
            : spelled.alteration === -1
              ? 'flat'
              : 'natural';
        handAlts.set(spelled.diatonicStep, spelled.alteration);
      }

      const startMs = timingMap.tickToMs(raw.tick);
      const effectiveEndTick = tieEndTickOverride.get(raw.id) ?? raw.tick + raw.durationTicks;
      const notatedEndMs = timingMap.tickToMs(raw.tick + raw.durationTicks);
      const chainedEndMs = timingMap.tickToMs(effectiveEndTick);
      const art: Articulation = raw.articulation ?? 'normal';
      const sustainRatio = raw.sustainRatio ?? ARTICULATION_SUSTAIN_RATIOS[art];

      const baseDurationMs = chainedEndMs - startMs;
      let soundEndMs = startMs + baseDurationMs * sustainRatio;

      // Authentic finger-legato overlap (+85ms) so consecutive singing melody notes melt seamlessly!
      if (art === 'legato' || art === 'tenuto') {
        soundEndMs = Math.max(soundEndMs, chainedEndMs + (art === 'legato' ? 88 : 45));
      }

      // Syncopated legato catch-pedal: hold right across the barline pedal change (+45ms overlap)
      const pedalEndTick = findPedalEndTick(raw.tick, pedals);
      const isPedaled = pedalEndTick !== null;
      if (pedalEndTick !== null) {
        soundEndMs = Math.max(soundEndMs, timingMap.tickToMs(pedalEndTick) + 45);
      }

      // Acoustic minimum bloom floor (resonant staccato >= 135ms, legato >= 180ms, grace >= 95ms)
      const minBloomMs = raw.grace
        ? 95
        : art === 'staccato'
          ? 135
          : art === 'legato'
            ? 185
            : 145;
      soundEndMs = Math.max(soundEndMs, startMs + minBloomMs);

      const { durationType, dots } = classifyDuration(raw.durationTicks, ppq);
      const staffPosition = diatonicStepToStaffPosition(spelled.diatonicStep, raw.hand);

      const compiled: CompiledNote = {
        note: raw,
        hitEventId: null,
        startMs,
        notatedEndMs,
        soundEndMs,
        isPedaled,
        measureIndex: measure.index,
        tickInMeasure: raw.tick - measure.startTick,
        durationType,
        dots,
        diatonicStep: spelled.diatonicStep,
        staffPosition,
        engravedStaffPosition: staffPosition,
        octaveShift: null,
        clef: raw.hand === 'right' ? 'treble' : 'bass',
        displayAccidental,
        stemDirection: staffPosition >= 4 ? 'down' : 'up',
        headOffsetSide: 0,
      };

      allNotes.push(compiled);
      noteById.set(raw.id, compiled);

      if (raw.hand === 'left') measure.leftNotes.push(compiled);
      else measure.rightNotes.push(compiled);
    }
  }

  // Apply 8va / 15ma / 8vb octave brackets & RH inline bass-clef adjustments BEFORE chord/beam geometry!
  const { octaveShiftSpans, inlineClefs } = applyOctaveAndClefEngraving(allNotes, ppq);

  for (const measure of measures) {
    measure.octaveShifts = octaveShiftSpans
      .filter((sp) => sp.endTick >= measure.startTick && sp.startTick < measure.endTick)
      .map((sp) => ({
        span: sp,
        startTick: Math.max(measure.startTick, sp.startTick),
        endTick: Math.min(measure.endTick, Math.max(sp.startTick + 60, sp.endTick)),
        isStart: sp.startTick >= measure.startTick && sp.startTick < measure.endTick,
        isEnd: sp.endTick >= measure.startTick && sp.endTick <= measure.endTick,
      }));

    measure.inlineClefs = inlineClefs.filter(
      (c) => c.tick >= measure.startTick && c.tick < measure.endTick,
    );

    resolveChordGeometry(measure.leftNotes);
    resolveChordGeometry(measure.rightNotes);

    measure.leftRests = buildMeasureRests(
      'left',
      measure.index,
      measure.startTick,
      measure.endTick - measure.startTick,
      measure.leftNotes,
      ppq,
      measure.timeSignature,
    );
    measure.rightRests = buildMeasureRests(
      'right',
      measure.index,
      measure.startTick,
      measure.endTick - measure.startTick,
      measure.rightNotes,
      ppq,
      measure.timeSignature,
    );

    measure.beams = [
      ...buildMeasureBeams(
        'right',
        measure.index,
        measure.startTick,
        measure.rightNotes,
        ppq,
        measure.timeSignature,
      ),
      ...buildMeasureBeams(
        'left',
        measure.index,
        measure.startTick,
        measure.leftNotes,
        ppq,
        measure.timeSignature,
      ),
    ];
  }

  // Group non-tie-continuation, non-grace notes into PlayableHitEvents and fold grace ornaments onto their host beat!
  const CHORD_TOLERANCE_MS = 14;
  const hitEvents: PlayableHitEvent[] = [];
  const leftHitEvents: PlayableHitEvent[] = [];
  const rightHitEvents: PlayableHitEvent[] = [];
  const hitEventById = new Map<string, PlayableHitEvent>();

  const buildHandEvents = (hand: Hand): PlayableHitEvent[] => {
    const mainNotes = allNotes
      .filter(
        (cn) =>
          cn.note.hand === hand &&
          !cn.note.grace &&
          !cn.note.tieFromPrev &&
          !autoTieContinuationIds.has(cn.note.id),
      )
      .sort((a, b) => a.startMs - b.startMs || a.note.midi - b.note.midi);

    const events: PlayableHitEvent[] = [];
    for (const cn of mainNotes) {
      const prev = events[events.length - 1];
      if (prev && Math.abs(cn.startMs - prev.timeMs) <= CHORD_TOLERANCE_MS) {
        prev.notes.push(cn);
        prev.midis.push(cn.note.midi);
        prev.midis.sort((a, b) => a - b);
        prev.maxVelocity = Math.max(prev.maxVelocity, cn.note.velocity);
        if (cn.note.articulation === 'arpeggio' || (cn.note.rollOffsetMs ?? 0) > 0) {
          prev.isArpeggio = true;
        }
        cn.hitEventId = prev.id;
      } else {
        const id = `hit-${hand}-${events.length}`;
        const ev: PlayableHitEvent = {
          id,
          index: 0,
          hand,
          tick: cn.note.tick,
          timeMs: cn.startMs,
          measureIndex: cn.measureIndex,
          notes: [cn],
          graceNotes: [],
          midis: [cn.note.midi],
          maxVelocity: cn.note.velocity,
          isArpeggio: cn.note.articulation === 'arpeggio' || (cn.note.rollOffsetMs ?? 0) > 0,
        };
        cn.hitEventId = id;
        events.push(ev);
      }
    }

    // Attach grace notes to the nearest host PlayableHitEvent at or immediately following their tick
    const graceNotes = allNotes
      .filter((cn) => cn.note.hand === hand && Boolean(cn.note.grace))
      .sort(
        (a, b) =>
          a.note.tick - b.note.tick ||
          (a.note.graceOrder ?? 0) - (b.note.graceOrder ?? 0) ||
          a.note.midi - b.note.midi,
      );

    let hostIdx = 0;
    for (const gn of graceNotes) {
      while (hostIdx < events.length - 1 && events[hostIdx].tick < gn.note.tick - 12) {
        hostIdx++;
      }
      const host = events[hostIdx];
      if (host) {
        host.graceNotes.push(gn);
        gn.hitEventId = host.id;
      }
    }

    return events;
  };

  leftHitEvents.push(...buildHandEvents('left'));
  rightHitEvents.push(...buildHandEvents('right'));

  hitEvents.push(...leftHitEvents, ...rightHitEvents);
  hitEvents.sort(
    (a, b) => a.timeMs - b.timeMs || (a.hand === b.hand ? 0 : a.hand === 'left' ? -1 : 1),
  );
  hitEvents.forEach((ev, idx) => {
    ev.index = idx;
    hitEventById.set(ev.id, ev);
  });

  const lastMeasure = measures[measures.length - 1];
  const totalTicks = lastMeasure ? lastMeasure.endTick : measureLengthTicks(defaultTs, ppq);
  const lastSoundEndMs = allNotes.reduce((acc, n) => Math.max(acc, n.soundEndMs), 0);
  const totalDurationMs = Math.max(timingMap.tickToMs(totalTicks), lastSoundEndMs + 450);

  const initialBpm = timingMap.getBpmAtTick(0);
  const countInBeats = chart.timing.countInBeats ?? defaultTs.numerator;
  const countInDurationMs = (countInBeats * 60_000) / initialBpm;

  if (allNotes.length === 0) {
    minMidi = 48;
    maxMidi = 72;
  }

  return {
    chart,
    ppq,
    totalTicks,
    totalDurationMs,
    countInDurationMs,
    initialBpm,
    measures,
    octaveShiftSpans,
    inlineClefs,
    hitEvents,
    leftHitEvents,
    rightHitEvents,
    allNotes,
    noteById,
    hitEventById,
    minMidi,
    maxMidi,
    tickToMs: (t: number) => timingMap.tickToMs(t),
    msToTick: (ms: number) => timingMap.msToTick(ms),
  };
}
