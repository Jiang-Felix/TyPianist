import type { CompiledChart, CompiledMeasure } from '../core/chart/types';

export interface MeasureFlowBox {
  measureIndex: number;
  xStart: number; // left barline X
  xContentStart: number; // X of tick 0 inside measure (after key/time sig & breathing room)
  xContentEnd: number; // X corresponding to measure endTick
  xEnd: number; // right barline X
  width: number;
}

export interface FlowLayout {
  headerWidth: number; // sticky left clef/brace/key-sig width
  totalWidth: number;
  measures: MeasureFlowBox[];
}

export interface SheetMeasureBox {
  measureIndex: number;
  systemIndex: number;
  xStart: number;
  xContentStart: number;
  xContentEnd: number;
  xEnd: number;
  width: number;
}

export interface SheetSystemLayout {
  systemIndex: number;
  measures: SheetMeasureBox[];
  xLeft: number;
  xRight: number;
  xHeaderEnd: number;
  startMs: number;
  endMs: number;
  startTick: number;
  endTick: number;
  keySignatureFifths: number;
}

export interface SheetLayout {
  systems: SheetSystemLayout[];
  measureBoxes: SheetMeasureBox[];
  systemHeight: number;
  systemGap: number;
}

function measureDensityFactor(measure: CompiledMeasure, ppq: number): number {
  const uniqueTicks = new Set<number>();
  for (const n of measure.leftNotes) uniqueTicks.add(n.note.tick);
  for (const n of measure.rightNotes) uniqueTicks.add(n.note.tick);

  const beats = (measure.endTick - measure.startTick) / ppq;
  const eventsPerBeat = uniqueTicks.size / Math.max(1, beats);

  // Give slightly more horizontal room to dense 8th/16th passages while preserving smooth rhythm flow
  if (eventsPerBeat >= 3.2) return 1.32;
  if (eventsPerBeat >= 1.8) return 1.15;
  return 1.0;
}

function measureLeadingOrnamentPad(measure: CompiledMeasure, s: number): number {
  let pad = 0;
  let maxBeat1Grace = 0;
  let rhGrace = 0;
  let lhGrace = 0;
  for (const n of measure.rightNotes) {
    if (n.note.grace && n.note.tick <= measure.startTick + 12) rhGrace++;
  }
  for (const n of measure.leftNotes) {
    if (n.note.grace && n.note.tick <= measure.startTick + 12) lhGrace++;
  }
  maxBeat1Grace = Math.max(rhGrace, lhGrace);
  if (maxBeat1Grace > 0) {
    pad += Math.min(3, maxBeat1Grace) * s * 0.95 + s * 0.55;
  }
  if (measure.inlineClefs.some((c) => c.tick <= measure.startTick + 12)) {
    pad += s * 1.45;
  }
  return pad;
}

/**
 * Builds horizontal continuous Flow Ribbon coordinates.
 */
export function buildFlowLayout(
  compiled: CompiledChart,
  staffSpace: number,
  pixelsPerQuarter?: number,
): FlowLayout {
  const s = staffSpace;
  const pxPerQ = pixelsPerQuarter ?? Math.max(66, s * 6.8);
  const maxFifths = compiled.chart.timing.keySignatures.reduce(
    (acc, ks) => Math.max(acc, Math.abs(ks.fifths)),
    0,
  );
  const keySigWidth = maxFifths * s * 1.05;
  // Space for brace + clef + widest key sig in piece + time sig
  const headerWidth = Math.round(s * 10.2 + keySigWidth);

  const boxes: MeasureFlowBox[] = [];
  let cursorX = 0;

  for (let i = 0; i < compiled.measures.length; i++) {
    const m = compiled.measures[i];
    const beats = (m.endTick - m.startTick) / compiled.ppq;
    const density = measureDensityFactor(m, compiled.ppq);

    // Extra inline signature width if key/time changes, beat-1 grace notes, or inline clef
    let prefixPad = s * 1.85 + measureLeadingOrnamentPad(m, s);
    if (i > 0 && m.showKeySignature) {
      prefixPad += Math.abs(m.keySignature.fifths) * s * 1.05 + s * 1.1;
    }
    if (i > 0 && m.showTimeSignature) {
      prefixPad += s * 2.4;
    }

    const contentWidth = Math.max(s * 12, beats * pxPerQ * density);
    const trailingPad = i === compiled.measures.length - 1 ? s * 2.2 : s * 1.05;
    const width = prefixPad + contentWidth + trailingPad;

    boxes.push({
      measureIndex: i,
      xStart: cursorX,
      xContentStart: cursorX + prefixPad,
      xContentEnd: cursorX + prefixPad + contentWidth,
      xEnd: cursorX + width,
      width,
    });
    cursorX += width;
  }

  return {
    headerWidth,
    totalWidth: cursorX,
    measures: boxes,
  };
}

/**
 * Maps an exact musical tick to Flow Ribbon X coordinate (piecewise linear inside each measure
 * so the playhead hits EVERY notehead dead center at its exact millisecond!).
 */
export function tickToFlowX(
  tick: number,
  compiled: CompiledChart,
  layout: FlowLayout,
): number {
  const measures = compiled.measures;
  if (measures.length === 0) return 0;

  if (tick < 0) {
    const first = measures[0];
    const firstBox = layout.measures[0];
    const pxPerTick =
      (firstBox.xContentEnd - firstBox.xContentStart) / Math.max(1, first.endTick - first.startTick);
    return firstBox.xContentStart + tick * pxPerTick;
  }

  // Binary search measure
  let lo = 0;
  let hi = measures.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >>> 1;
    if (measures[mid].startTick <= tick) lo = mid;
    else hi = mid - 1;
  }

  const m = measures[lo];
  const box = layout.measures[lo];
  const frac = (tick - m.startTick) / Math.max(1, m.endTick - m.startTick);
  return box.xContentStart + Math.max(0, Math.min(1.15, frac)) * (box.xContentEnd - box.xContentStart);
}

/**
 * Builds multi-system Sheet Page layout (concert edition: typically 4 bars per system,
 * responsive to canvas width, with 2 full grand-staff systems visible simultaneously).
 */
export function buildSheetLayout(
  compiled: CompiledChart,
  canvasWidth: number,
  staffSpace: number,
): SheetLayout {
  const s = staffSpace;
  const marginX = Math.max(28, Math.min(54, canvasWidth * 0.045));
  const usableWidth = Math.max(360, canvasWidth - marginX * 2);

  // Choose measures per system based on viewport width
  const targetMeasuresPerSystem =
    usableWidth >= 1120 ? 4 : usableWidth >= 780 ? 3 : 2;

  const systems: SheetSystemLayout[] = [];
  const measureBoxes: SheetMeasureBox[] = new Array(compiled.measures.length);

  let idx = 0;
  let sysIdx = 0;

  while (idx < compiled.measures.length) {
    const remaining = compiled.measures.length - idx;
    // Prefer balanced phrase groupings (e.g. avoid lonely 1-bar trailing system when possible)
    let count = Math.min(targetMeasuresPerSystem, remaining);
    if (remaining === targetMeasuresPerSystem + 1 && targetMeasuresPerSystem >= 3) {
      count = targetMeasuresPerSystem - 1;
    }

    const slice = compiled.measures.slice(idx, idx + count);
    const firstKs = slice[0].keySignature.fifths;
    const headerW = s * 6.4 + Math.abs(firstKs) * s * 1.0 + (slice[0].showTimeSignature ? s * 2.2 : 0);
    const xLeft = marginX;
    const xHeaderEnd = xLeft + headerW;
    const xRight = marginX + usableWidth;
    const bodyWidth = Math.max(200, xRight - xHeaderEnd);

    // Weight each measure in this system by beats * density
    const weights = slice.map((m) => {
      const beats = (m.endTick - m.startTick) / compiled.ppq;
      return beats * measureDensityFactor(m, compiled.ppq);
    });
    const sumW = weights.reduce((a, b) => a + b, 0);

    const sysBoxes: SheetMeasureBox[] = [];
    let cursorX = xHeaderEnd;

    slice.forEach((m, localIdx) => {
      const mW = (weights[localIdx] / sumW) * bodyWidth;
      const isLastInPiece = m.index === compiled.measures.length - 1;
      let prefixPad = (localIdx === 0 ? s * 1.65 : s * 1.5) + measureLeadingOrnamentPad(m, s) * 0.85;
      if (localIdx > 0 && m.showKeySignature) {
        prefixPad += Math.abs(m.keySignature.fifths) * s * 0.95 + s * 0.9;
      }
      if (localIdx > 0 && m.showTimeSignature) {
        prefixPad += s * 2.1;
      }
      const trailingPad = isLastInPiece ? s * 2.0 : s * 0.95;

      const box: SheetMeasureBox = {
        measureIndex: m.index,
        systemIndex: sysIdx,
        xStart: cursorX,
        xContentStart: Math.min(cursorX + mW - s * 4.5, cursorX + prefixPad),
        xContentEnd: Math.max(cursorX + prefixPad + s * 4, cursorX + mW - trailingPad),
        xEnd: cursorX + mW,
        width: mW,
      };
      sysBoxes.push(box);
      measureBoxes[m.index] = box;
      cursorX += mW;
    });

    systems.push({
      systemIndex: sysIdx,
      measures: sysBoxes,
      xLeft,
      xRight,
      xHeaderEnd,
      startMs: slice[0].startMs,
      endMs: slice[slice.length - 1].endMs,
      startTick: slice[0].startTick,
      endTick: slice[slice.length - 1].endTick,
      keySignatureFifths: firstKs,
    });

    idx += count;
    sysIdx++;
  }

  // Grand staff body: treble (4s) + central gutter (6.8s) + bass (4s) = 14.8s; generous gap (7.6s) clears pedals & badges
  const systemHeight = s * 14.8;
  const systemGap = s * 7.6;

  return {
    systems,
    measureBoxes,
    systemHeight,
    systemGap,
  };
}

export function tickToSheetPos(
  tick: number,
  compiled: CompiledChart,
  layout: SheetLayout,
): { systemIndex: number; measureIndex: number; x: number } {
  const measures = compiled.measures;
  if (measures.length === 0 || layout.systems.length === 0) {
    return { systemIndex: 0, measureIndex: 0, x: 0 };
  }

  if (tick < 0) {
    const firstBox = layout.measureBoxes[0];
    return { systemIndex: 0, measureIndex: 0, x: firstBox.xContentStart };
  }

  let lo = 0;
  let hi = measures.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >>> 1;
    if (measures[mid].startTick <= tick) lo = mid;
    else hi = mid - 1;
  }

  const m = measures[lo];
  const box = layout.measureBoxes[lo];
  const frac = Math.max(0, Math.min(1, (tick - m.startTick) / Math.max(1, m.endTick - m.startTick)));
  const x = box.xContentStart + frac * (box.xContentEnd - box.xContentStart);
  return {
    systemIndex: box.systemIndex,
    measureIndex: lo,
    x,
  };
}
