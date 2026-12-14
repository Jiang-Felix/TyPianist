import type { AccidentalType, DynamicLevel, NoteDurationType } from '../core/chart/types';

/**
 * Standard Music Font Layout (SMuFL) Unicode codepoints for Bravura.
 */
export const SMUFL = {
  // Clefs
  gClef: '\uE050',
  fClef: '\uE062',

  // Time signature digits 0..9
  timeSigDigits: [
    '\uE080',
    '\uE081',
    '\uE082',
    '\uE083',
    '\uE084',
    '\uE085',
    '\uE086',
    '\uE087',
    '\uE088',
    '\uE089',
  ],

  // Noteheads
  noteheadWhole: '\uE0A2',
  noteheadHalf: '\uE0A3',
  noteheadBlack: '\uE0A4',

  // Flags
  flag8thUp: '\uE240',
  flag8thDown: '\uE241',
  flag16thUp: '\uE242',
  flag16thDown: '\uE243',
  flag32ndUp: '\uE244',
  flag32ndDown: '\uE245',

  // Accidentals
  accidentalFlat: '\uE260',
  accidentalNatural: '\uE261',
  accidentalSharp: '\uE262',

  // Rests
  restWhole: '\uE4E3',
  restHalf: '\uE4E4',
  restQuarter: '\uE4E5',
  rest8th: '\uE4E6',
  rest16th: '\uE4E7',
  rest32nd: '\uE4E8',

  // Articulations
  accentAbove: '\uE4A0',
  accentBelow: '\uE4A1',
  staccatoAbove: '\uE4A2',
  staccatoBelow: '\uE4A3',
  tenutoAbove: '\uE4A4',
  tenutoBelow: '\uE4A5',

  // Dynamics
  dynamicP: '\uE520',
  dynamicM: '\uE521',
  dynamicF: '\uE522',
  dynamicPP: '\uE52B',
  dynamicMP: '\uE52C',
  dynamicMF: '\uE52D',
  dynamicFF: '\uE52F',
  dynamicSFZ: '\uE539',

  // Piano pedal
  pedalMark: '\uE650',
  pedalUp: '\uE655',
} as const;

/** Exact Bravura engraving proportions in units of 1 staff space (from Bravura metadata.json) */
export const BRAVURA_METRICS = {
  noteheadWidth: 1.18,
  wholeNoteheadWidth: 1.688,
  stemUpX: 1.18,
  stemUpY: -0.168, // Canvas Y grows downward (inverted from SMuFL Y-up)
  stemDownX: 0,
  stemDownY: 0.168,
  staffLineThickness: 0.125,
  stemThickness: 0.12,
  beamThickness: 0.48,
  beamSpacing: 0.25,
  ledgerLineThickness: 0.155,
  ledgerLineExtension: 0.42,
  thinBarlineThickness: 0.15,
  thickBarlineThickness: 0.48,
  barlineSeparation: 0.38,
} as const;

export function getNoteheadGlyph(type: NoteDurationType): string {
  if (type === 'whole') return SMUFL.noteheadWhole;
  if (type === 'half') return SMUFL.noteheadHalf;
  return SMUFL.noteheadBlack;
}

export function getFlagGlyph(type: NoteDurationType, dir: 'up' | 'down'): string | null {
  if (type === 'eighth') return dir === 'up' ? SMUFL.flag8thUp : SMUFL.flag8thDown;
  if (type === 'sixteenth') return dir === 'up' ? SMUFL.flag16thUp : SMUFL.flag16thDown;
  if (type === 'thirtysecond') return dir === 'up' ? SMUFL.flag32ndUp : SMUFL.flag32ndDown;
  return null;
}

export function getAccidentalGlyph(acc: AccidentalType): string {
  if (acc === 'sharp') return SMUFL.accidentalSharp;
  if (acc === 'flat') return SMUFL.accidentalFlat;
  return SMUFL.accidentalNatural;
}

export function getRestGlyph(type: NoteDurationType): string {
  switch (type) {
    case 'whole':
      return SMUFL.restWhole;
    case 'half':
      return SMUFL.restHalf;
    case 'quarter':
      return SMUFL.restQuarter;
    case 'eighth':
      return SMUFL.rest8th;
    case 'sixteenth':
      return SMUFL.rest16th;
    case 'thirtysecond':
      return SMUFL.rest32nd;
  }
}

export function getDynamicGlyph(level: DynamicLevel): string {
  switch (level) {
    case 'pp':
      return SMUFL.dynamicPP;
    case 'p':
      return SMUFL.dynamicP;
    case 'mp':
      return SMUFL.dynamicMP;
    case 'mf':
      return SMUFL.dynamicMF;
    case 'f':
      return SMUFL.dynamicF;
    case 'ff':
      return SMUFL.dynamicFF;
    case 'sfz':
      return SMUFL.dynamicSFZ;
  }
}

export function getTimeSigGlyphs(num: number): string {
  return String(Math.max(0, Math.round(num)))
    .split('')
    .map((ch) => SMUFL.timeSigDigits[Number(ch)] ?? ch)
    .join('');
}

let fontReady = false;
let fontLoadPromise: Promise<boolean> | null = null;

export function isBravuraLoaded(): boolean {
  if (fontReady) return true;
  if (typeof document !== 'undefined' && 'fonts' in document) {
    if (document.fonts.check('40px "Bravura"')) {
      fontReady = true;
      return true;
    }
  }
  return false;
}

export function ensureBravuraLoaded(): Promise<boolean> {
  if (isBravuraLoaded()) return Promise.resolve(true);
  if (fontLoadPromise) return fontLoadPromise;
  if (typeof document === 'undefined' || !('fonts' in document)) {
    return Promise.resolve(false);
  }
  fontLoadPromise = Promise.all([
    document.fonts.load('44px "Bravura"').catch(() => []),
    document.fonts.ready.catch(() => undefined),
  ]).then(([faces]) => {
    fontReady =
      (Array.isArray(faces) && faces.length > 0) || document.fonts.check('40px "Bravura"');
    if (!fontReady) {
      // Allow subsequent retry if stylesheet arrived late
      fontLoadPromise = null;
    }
    return fontReady;
  });
  return fontLoadPromise;
}

/**
 * Draws a sculpted concert grand-staff curly brace spanning [topY, bottomY] anchored at right edge `x`.
 */
export function drawGrandStaffBrace(
  ctx: CanvasRenderingContext2D,
  x: number,
  topY: number,
  bottomY: number,
  color: string,
): void {
  const h = bottomY - topY;
  const midY = (topY + bottomY) * 0.5;
  const w = Math.max(10, h * 0.085);

  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();

  // Outer left contour (top tip -> mid cusp -> bottom tip)
  ctx.moveTo(x, topY);
  ctx.bezierCurveTo(
    x - w * 1.18,
    topY + h * 0.08,
    x - w * 0.16,
    midY - h * 0.11,
    x - w * 1.05,
    midY,
  );
  ctx.bezierCurveTo(
    x - w * 0.16,
    midY + h * 0.11,
    x - w * 1.18,
    bottomY - h * 0.08,
    x,
    bottomY,
  );

  // Inner right contour (bottom tip -> mid cusp -> top tip) giving calligraphic thick-thin taper
  ctx.bezierCurveTo(
    x - w * 0.78,
    bottomY - h * 0.09,
    x + w * 0.06,
    midY + h * 0.095,
    x - w * 0.76,
    midY,
  );
  ctx.bezierCurveTo(
    x + w * 0.06,
    midY - h * 0.095,
    x - w * 0.78,
    topY + h * 0.09,
    x,
    topY,
  );

  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
