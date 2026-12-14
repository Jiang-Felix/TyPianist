import type { AccidentalType, Hand } from './types';

/**
 * Pitch & Diatonic Staff Geometry utilities.
 *
 * Diatonic Step convention:
 *   C0 = 0, D0 = 1, E0 = 2, F0 = 3, G0 = 4, A0 = 5, B0 = 6
 *   C4 (Middle C, MIDI 60) = 4 * 7 + 0 = 28
 *
 * Staff Position convention (half-spaces above the bottom line of the staff):
 *   0 = bottom line (Line 1)
 *   2 = Line 2, 4 = Line 3 (middle line), 6 = Line 4, 8 = top line (Line 5)
 *   Treble clef bottom line is E4 (diatonic step 30): staffPosition = diatonicStep - 30
 *     -> C4 (middle C) = -2 (first ledger line below treble staff)
 *     -> G4 (treble clef curl) = 2 (line 2)
 *     -> B4 (middle line) = 4
 *   Bass clef bottom line is G2 (diatonic step 18): staffPosition = diatonicStep - 18
 *     -> C4 (middle C) = +10 (first ledger line above bass staff)
 *     -> F3 (bass clef dots) = 6 (line 4)
 *     -> D3 (middle line) = 4
 */

export const TREBLE_BOTTOM_DIATONIC = 30; // E4
export const BASS_BOTTOM_DIATONIC = 18;   // G2

export const MIN_PIANO_MIDI = 21;  // A0
export const MAX_PIANO_MIDI = 108; // C8

const SHARP_SPELLING: ReadonlyArray<{ letterIdx: number; acc: AccidentalType | null }> = [
  { letterIdx: 0, acc: null },    // C
  { letterIdx: 0, acc: 'sharp' }, // C#
  { letterIdx: 1, acc: null },    // D
  { letterIdx: 1, acc: 'sharp' }, // D#
  { letterIdx: 2, acc: null },    // E
  { letterIdx: 3, acc: null },    // F
  { letterIdx: 3, acc: 'sharp' }, // F#
  { letterIdx: 4, acc: null },    // G
  { letterIdx: 4, acc: 'sharp' }, // G#
  { letterIdx: 5, acc: null },    // A
  { letterIdx: 5, acc: 'sharp' }, // A#
  { letterIdx: 6, acc: null },    // B
];

const FLAT_SPELLING: ReadonlyArray<{ letterIdx: number; acc: AccidentalType | null }> = [
  { letterIdx: 0, acc: null },   // C
  { letterIdx: 1, acc: 'flat' }, // Db
  { letterIdx: 1, acc: null },   // D
  { letterIdx: 2, acc: 'flat' }, // Eb
  { letterIdx: 2, acc: null },   // E
  { letterIdx: 3, acc: null },   // F
  { letterIdx: 4, acc: 'flat' }, // Gb
  { letterIdx: 4, acc: null },   // G
  { letterIdx: 5, acc: 'flat' }, // Ab
  { letterIdx: 5, acc: null },   // A
  { letterIdx: 6, acc: 'flat' }, // Bb
  { letterIdx: 6, acc: null },   // B
];

const LETTER_NAMES = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;
const LETTER_SEMITONES = [0, 2, 4, 5, 7, 9, 11] as const;

/** Order of sharps in letterIdx (F, C, G, D, A, E, B) */
export const SHARP_ORDER_LETTERS = [3, 0, 4, 1, 5, 2, 6] as const;
/** Order of flats in letterIdx (B, E, A, D, G, C, F) */
export const FLAT_ORDER_LETTERS = [6, 2, 5, 1, 4, 0, 3] as const;

/** Standard treble staff positions for key signature sharps (F5, C5, G5, D5, A4, E5, B4) */
export const TREBLE_SHARP_POSITIONS = [8, 5, 9, 6, 3, 7, 4] as const;
/** Standard treble staff positions for key signature flats (B4, E5, A4, D5, G4, C5, F4) */
export const TREBLE_FLAT_POSITIONS = [4, 7, 3, 6, 2, 5, 1] as const;

/** Standard bass staff positions for key signature sharps (F3, C3, G3, D3, A2, E3, B2) */
export const BASS_SHARP_POSITIONS = [6, 3, 7, 4, 1, 5, 2] as const;
/** Standard bass staff positions for key signature flats (B2, E3, A2, D3, G2, C3, F2) */
export const BASS_FLAT_POSITIONS = [2, 5, 1, 4, 0, 3, -1] as const;

export function getKeySignatureAlterations(fifths: number): Map<number, number> {
  const map = new Map<number, number>();
  if (fifths > 0) {
    for (let i = 0; i < Math.min(7, fifths); i++) {
      map.set(SHARP_ORDER_LETTERS[i], 1);
    }
  } else if (fifths < 0) {
    for (let i = 0; i < Math.min(7, -fifths); i++) {
      map.set(FLAT_ORDER_LETTERS[i], -1);
    }
  }
  return map;
}

export interface SpelledPitch {
  diatonicStep: number;
  letterIdx: number;
  octave: number;
  alteration: number; // -1 flat, 0 natural, +1 sharp
  accidental: AccidentalType | null;
}

/**
 * Spells a MIDI pitch into a diatonic letter + accidental respecting key signature and optional override.
 */
export function spellMidiPitch(
  midi: number,
  fifths: number,
  overrideAccidental?: AccidentalType | null,
): SpelledPitch {
  const clamped = Math.max(0, Math.min(127, Math.round(midi)));
  const pc = clamped % 12;
  const baseOctave = Math.floor(clamped / 12) - 1;

  if (overrideAccidental === 'sharp') {
    // Prefer letter below pc
    const prevPc = (pc + 11) % 12;
    const idx = LETTER_SEMITONES.indexOf(prevPc as (typeof LETTER_SEMITONES)[number]);
    if (idx >= 0) {
      const oct = pc === 0 ? baseOctave - 1 : baseOctave;
      return {
        diatonicStep: oct * 7 + idx,
        letterIdx: idx,
        octave: oct,
        alteration: 1,
        accidental: 'sharp',
      };
    }
  } else if (overrideAccidental === 'flat') {
    const nextPc = (pc + 1) % 12;
    const idx = LETTER_SEMITONES.indexOf(nextPc as (typeof LETTER_SEMITONES)[number]);
    if (idx >= 0) {
      const oct = pc === 11 ? baseOctave + 1 : baseOctave;
      return {
        diatonicStep: oct * 7 + idx,
        letterIdx: idx,
        octave: oct,
        alteration: -1,
        accidental: 'flat',
      };
    }
  }

  // Check if pitch matches an altered tone in the current key signature directly
  const keyAlts = getKeySignatureAlterations(fifths);
  for (let letterIdx = 0; letterIdx < 7; letterIdx++) {
    const alt = keyAlts.get(letterIdx) ?? 0;
    const expectedPc = (LETTER_SEMITONES[letterIdx] + alt + 12) % 12;
    if (expectedPc === pc) {
      let oct = baseOctave;
      if (letterIdx === 0 && alt === -1 && pc === 11) oct += 1; // Cb
      if (letterIdx === 6 && alt === 1 && pc === 0) oct -= 1; // B#
      return {
        diatonicStep: oct * 7 + letterIdx,
        letterIdx,
        octave: oct,
        alteration: alt,
        accidental: alt === 1 ? 'sharp' : alt === -1 ? 'flat' : null,
      };
    }
  }

  // Fallback to sharp/flat preference based on circle of fifths
  const table = fifths < 0 ? FLAT_SPELLING : SHARP_SPELLING;
  const entry = table[pc];
  return {
    diatonicStep: baseOctave * 7 + entry.letterIdx,
    letterIdx: entry.letterIdx,
    octave: baseOctave,
    alteration: entry.acc === 'sharp' ? 1 : entry.acc === 'flat' ? -1 : 0,
    accidental: entry.acc,
  };
}

export function diatonicStepToStaffPosition(diatonicStep: number, hand: Hand): number {
  return hand === 'right'
    ? diatonicStep - TREBLE_BOTTOM_DIATONIC
    : diatonicStep - BASS_BOTTOM_DIATONIC;
}

export function midiToNoteName(midi: number, preferFlats = false): string {
  const pc = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  const entry = (preferFlats ? FLAT_SPELLING : SHARP_SPELLING)[pc];
  const suffix = entry.acc === 'sharp' ? '#' : entry.acc === 'flat' ? 'b' : '';
  return `${LETTER_NAMES[entry.letterIdx]}${suffix}${octave}`;
}

export function isBlackKey(midi: number): boolean {
  const pc = ((midi % 12) + 12) % 12;
  return pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10;
}

export function midiToFrequency(midi: number, a4Hz = 440): number {
  return a4Hz * Math.pow(2, (midi - 69) / 12);
}

/**
 * Helper to convert readable pitch string like "C4", "F#3", "Bb5" into MIDI number.
 */
export function noteNameToMidi(name: string): number {
  const match = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(name.trim());
  if (!match) {
    throw new Error(`Invalid note name: "${name}"`);
  }
  const letter = match[1].toUpperCase();
  const acc = match[2];
  const octave = parseInt(match[3], 10);
  const letterIdx = LETTER_NAMES.indexOf(letter as (typeof LETTER_NAMES)[number]);
  let semitone = LETTER_SEMITONES[letterIdx];
  if (acc === '#') semitone += 1;
  if (acc === 'b') semitone -= 1;
  return (octave + 1) * 12 + semitone;
}

export function getKeySignatureName(fifths: number, mode: 'major' | 'minor' = 'major'): string {
  const majorNames: Record<number, string> = {
    [-7]: 'C♭ Major', [-6]: 'G♭ Major', [-5]: 'D♭ Major', [-4]: 'A♭ Major',
    [-3]: 'E♭ Major', [-2]: 'B♭ Major', [-1]: 'F Major', [0]: 'C Major',
    [1]: 'G Major', [2]: 'D Major', [3]: 'A Major', [4]: 'E Major',
    [5]: 'B Major', [6]: 'F♯ Major', [7]: 'C♯ Major',
  };
  const minorNames: Record<number, string> = {
    [-7]: 'A♭ Minor', [-6]: 'E♭ Minor', [-5]: 'B♭ Minor', [-4]: 'F Minor',
    [-3]: 'C Minor', [-2]: 'G Minor', [-1]: 'D Minor', [0]: 'A Minor',
    [1]: 'E Minor', [2]: 'B Minor', [3]: 'F♯ Minor', [4]: 'C♯ Minor',
    [5]: 'G♯ Minor', [6]: 'D♯ Minor', [7]: 'A♯ Minor',
  };
  const clamped = Math.max(-7, Math.min(7, Math.round(fifths)));
  return mode === 'minor' ? minorNames[clamped] : majorNames[clamped];
}
