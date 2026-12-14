import { isBlackKey, MAX_PIANO_MIDI, MIN_PIANO_MIDI } from '../core/chart/pitch';

/** Total number of white keys on an 88-key concert grand piano (A0 .. C8) */
export const PIANO_WHITE_KEY_COUNT = 52;

/** Black key width ratio relative to a white key */
export const BLACK_KEY_WIDTH_RATIO = 0.61;

/** Authentic acoustic grand piano black-key offset fractions relative to the white-key seam */
export const BLACK_KEY_OFFSETS: Readonly<Record<number, number>> = {
  1: -0.09, // C# slightly left
  3: 0.09,  // D# slightly right
  6: -0.11, // F# slightly left
  8: 0.0,   // G# centered
  10: 0.11, // A# slightly right
};

export interface PianoKeyGeometry {
  midi: number;
  isBlack: boolean;
  /** Pitch class 0..11 (C=0, C#=1, ..., B=11) */
  pitchClass: number;
  /** Scientific octave (-1..8; Middle C4 -> 4) */
  octave: number;
  /** White-key slot index (0..51 for white keys; adjacent right white key index for black keys) */
  whiteIndex: number;
  /** Exact horizontal left edge in CSS pixels */
  x: number;
  /** Exact horizontal width in CSS pixels */
  w: number;
  /** Exact horizontal center in CSS pixels */
  centerX: number;
  /** Waterfall note-bar left edge in CSS pixels (with crisp optical side breathing room) */
  laneX: number;
  /** Waterfall note-bar width in CSS pixels */
  laneW: number;
}

export interface PianoGeometryLayout {
  width: number;
  whiteWidth: number;
  blackWidth: number;
  keys: PianoKeyGeometry[];
  byMidi: Map<number, PianoKeyGeometry>;
  /** Exact X positions of C-octave left borders (C1 .. C8) */
  octaveSeamXs: Array<{ midi: number; octave: number; x: number }>;
  /** Exact X positions of F-key left borders (F1 .. F7) for subtle 3-black-key group guides */
  fSeamXs: number[];
}

/**
 * Single source of truth for 88-key (A0..C8, MIDI 21..108) horizontal geometry.
 * Shared by PianoKeyboardRenderer and WaterfallRenderer to guarantee 0.00px alignment
 * across all viewport widths and HiDPI scaling factors.
 */
export function computePianoGeometry(width: number): PianoGeometryLayout {
  const safeWidth = Math.max(1, width);
  const whiteWidth = safeWidth / PIANO_WHITE_KEY_COUNT;
  const blackWidth = whiteWidth * BLACK_KEY_WIDTH_RATIO;

  const whiteGap = Math.max(0.8, Math.min(1.4, whiteWidth * 0.06));
  const whiteLaneInset = Math.max(1.0, Math.min(2.1, whiteWidth * 0.075));
  const blackLaneInset = Math.max(0.55, Math.min(1.15, blackWidth * 0.05));

  const keys: PianoKeyGeometry[] = [];
  const byMidi = new Map<number, PianoKeyGeometry>();
  const octaveSeamXs: Array<{ midi: number; octave: number; x: number }> = [];
  const fSeamXs: number[] = [];

  let whiteIdx = 0;
  for (let midi = MIN_PIANO_MIDI; midi <= MAX_PIANO_MIDI; midi++) {
    const black = isBlackKey(midi);
    const pitchClass = midi % 12;
    const octave = Math.floor(midi / 12) - 1;

    let x: number;
    let w: number;
    let laneX: number;
    let laneW: number;

    if (!black) {
      x = whiteIdx * whiteWidth;
      w = whiteWidth;
      laneX = x + Math.max(whiteGap * 0.5, whiteLaneInset);
      laneW = Math.max(3, w - Math.max(whiteGap, whiteLaneInset * 2));

      if (pitchClass === 0) {
        octaveSeamXs.push({ midi, octave, x });
      } else if (pitchClass === 5) {
        fSeamXs.push(x);
      }

      const geom: PianoKeyGeometry = {
        midi,
        isBlack: false,
        pitchClass,
        octave,
        whiteIndex: whiteIdx,
        x,
        w,
        centerX: x + w * 0.5,
        laneX,
        laneW,
      };
      keys.push(geom);
      byMidi.set(midi, geom);
      whiteIdx++;
    } else {
      const offset = (BLACK_KEY_OFFSETS[pitchClass] ?? 0) * blackWidth;
      x = whiteIdx * whiteWidth - blackWidth * 0.5 + offset;
      w = blackWidth;
      laneX = x + blackLaneInset;
      laneW = Math.max(2.5, w - blackLaneInset * 2);

      const geom: PianoKeyGeometry = {
        midi,
        isBlack: true,
        pitchClass,
        octave,
        whiteIndex: whiteIdx,
        x,
        w,
        centerX: x + w * 0.5,
        laneX,
        laneW,
      };
      keys.push(geom);
      byMidi.set(midi, geom);
    }
  }

  return {
    width: safeWidth,
    whiteWidth,
    blackWidth,
    keys,
    byMidi,
    octaveSeamXs,
    fSeamXs,
  };
}
