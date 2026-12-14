export type Hand = 'left' | 'right';

export type Articulation =
  | 'normal'
  | 'staccato'
  | 'legato'
  | 'accent'
  | 'tenuto'
  | 'arpeggio';

export type AccidentalType = 'sharp' | 'flat' | 'natural';

export type DynamicLevel = 'pp' | 'p' | 'mp' | 'mf' | 'f' | 'ff' | 'sfz';

export type KeyMode = 'major' | 'minor';

export interface TempoEvent {
  /** Musical tick position where this tempo takes effect */
  tick: number;
  /** Beats per minute (quarter notes per minute) */
  bpm: number;
  /** Optional gradual transition from previous tempo (e.g. ritardando / accelerando) */
  curve?: 'step' | 'linear';
  /** Optional musical expression label displayed on the score (e.g. "rit.", "accel.", "Adagio") */
  label?: string;
}

export interface TimeSignatureEvent {
  tick: number;
  numerator: number;
  denominator: number; // power of 2: 2, 4, 8, 16
}

export interface KeySignatureEvent {
  tick: number;
  /** Circle of fifths: -7 (Cb) .. 0 (C) .. +7 (C#) */
  fifths: number;
  mode: KeyMode;
}

export interface SectionMarker {
  tick: number;
  label: string;
  name: string;
}

export interface DynamicMarking {
  tick: number;
  level: DynamicLevel;
  hand?: Hand | 'both';
}

export interface PedalEvent {
  tickStart: number;
  tickEnd: number;
  /** Optional visual display hint under bass staff */
  showMarking?: boolean;
}

export interface ChartNote {
  id: string;
  hand: Hand;
  midi: number; // 21 (A0) .. 108 (C8)
  tick: number;
  durationTicks: number;
  /** Authored performance velocity (0.05 .. 1.0) */
  velocity: number;
  /** Authored articulation & performance effect */
  articulation?: Articulation;
  /** Optional micro-delay in ms for arpeggiated/rolled chords */
  rollOffsetMs?: number;
  /** Optional acoustic sustain multiplier overriding articulation default */
  sustainRatio?: number;
  /** Explicit accidental spelling override for sheet music engraving */
  accidental?: AccidentalType | null;
  /** Voice index within a hand (0 = primary, 1 = secondary) */
  voice?: number;
  /** Marks a tie to a following note of the same pitch & hand */
  tieToNext?: boolean;
  /** Marks this note as the continuation of a tie (not re-struck) */
  tieFromPrev?: boolean;
  /** Phrase slur start/end markers */
  slurStart?: boolean;
  slurEnd?: boolean;
  /** Marks this note as a grace note (acciaccatura / appoggiatura) folded into its host beat */
  grace?: boolean;
  /** Order index among consecutive grace notes attached to the same beat (0, 1, 2...) */
  graceOrder?: number;
}

export interface ChartMetadata {
  title: string;
  subtitle?: string;
  composer: string;
  arranger?: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  difficultyLabel?: string;
  tags?: string[];
  description?: string;
  createdAt?: string;
  source?: 'builtin' | 'ugc' | 'midi-import';
}

export interface TyPianistChart {
  schemaVersion: '1.0';
  id: string;
  metadata: ChartMetadata;
  timing: {
    ppq: number;
    tempoMap: TempoEvent[];
    timeSignatures: TimeSignatureEvent[];
    keySignatures: KeySignatureEvent[];
    countInBeats?: number;
  };
  sections?: SectionMarker[];
  dynamics?: DynamicMarking[];
  pedals?: PedalEvent[];
  notes: ChartNote[];
}

export type NoteDurationType =
  | 'whole'
  | 'half'
  | 'quarter'
  | 'eighth'
  | 'sixteenth'
  | 'thirtysecond';

export type OctaveShiftType = '8va' | '15ma' | '8vb';

export interface OctaveShiftSpan {
  id: string;
  hand: Hand;
  type: OctaveShiftType;
  /** Diatonic step offset applied to engraved staff position (-7 for 8va, -14 for 15ma, +7 for 8vb) */
  diatonicDelta: number;
  startTick: number;
  endTick: number;
}

export interface InlineClefMarker {
  hand: Hand;
  tick: number;
  clef: 'treble' | 'bass';
}

export interface CompiledNote {
  note: ChartNote;
  hitEventId: string | null; // null if tieFromPrev continuation
  startMs: number;
  /** Musical notated end time */
  notatedEndMs: number;
  /** Actual acoustic release time incorporating articulation & authored sustain pedal */
  soundEndMs: number;
  /** Whether this note falls inside an authored sustain pedal region */
  isPedaled: boolean;
  /** Measure index (0-based) */
  measureIndex: number;
  /** Offset tick within the measure */
  tickInMeasure: number;
  /** Engraving duration decomposition */
  durationType: NoteDurationType;
  dots: 0 | 1 | 2;
  /** True concert diatonic staff step relative to C4 = 28 */
  diatonicStep: number;
  /** Raw staff position before octave-line / inline-clef visual adjustments */
  staffPosition: number;
  /** Engraved staff position after 8va/15ma/8vb or inline clef shift (used for visual rendering) */
  engravedStaffPosition: number;
  /** Active visual octave shift applied to this note, if any */
  octaveShift: OctaveShiftType | null;
  /** Effective clef used to engrave this note on its staff */
  clef: 'treble' | 'bass';
  /** Whether an accidental glyph should be drawn on the score */
  displayAccidental: AccidentalType | null;
  /** Visual stem direction */
  stemDirection: 'up' | 'down';
  /** Horizontal chord-second offset (+1 = shifted right of stem, -1 = left) */
  headOffsetSide: 0 | 1 | -1;
}

export interface PlayableHitEvent {
  id: string;
  index: number;
  hand: Hand;
  tick: number;
  timeMs: number;
  measureIndex: number;
  notes: CompiledNote[];
  /** Grace notes (ornaments) performed automatically leading into this beat */
  graceNotes: CompiledNote[];
  /** Representative midi pitches sorted low -> high */
  midis: number[];
  /** Highest authored velocity among notes in this chord */
  maxVelocity: number;
  /** Whether this chord has arpeggio marking */
  isArpeggio: boolean;
}

export interface RestSymbol {
  hand: Hand;
  measureIndex: number;
  tick: number;
  tickInMeasure: number;
  durationTicks: number;
  durationType: NoteDurationType;
  dots: 0 | 1 | 2;
  isWholeMeasure?: boolean;
}

export interface BeamGroup {
  id: string;
  hand: Hand;
  measureIndex: number;
  stemDirection: 'up' | 'down';
  /** HitEvent or chord columns participating in this beam (ordered by tick) */
  columns: Array<{
    tick: number;
    timeMs: number;
    notes: CompiledNote[];
    beamCount: 1 | 2 | 3; // 1 = eighth, 2 = 16th, 3 = 32nd
  }>;
}

export interface CompiledMeasure {
  index: number;
  number: number; // 1-based display bar number
  startTick: number;
  endTick: number;
  startMs: number;
  endMs: number;
  timeSignature: TimeSignatureEvent;
  keySignature: KeySignatureEvent;
  showTimeSignature: boolean;
  showKeySignature: boolean;
  tempoChange?: TempoEvent;
  section?: SectionMarker;
  dynamics: DynamicMarking[];
  leftNotes: CompiledNote[];
  rightNotes: CompiledNote[];
  leftRests: RestSymbol[];
  rightRests: RestSymbol[];
  beams: BeamGroup[];
  octaveShifts: Array<{
    span: OctaveShiftSpan;
    startTick: number;
    endTick: number;
    isStart: boolean;
    isEnd: boolean;
  }>;
  inlineClefs: InlineClefMarker[];
  pedals: Array<{
    startTick: number;
    endTick: number;
    isStart: boolean;
    isEnd: boolean;
  }>;
}

export interface CompiledChart {
  chart: TyPianistChart;
  ppq: number;
  totalTicks: number;
  totalDurationMs: number;
  countInDurationMs: number;
  initialBpm: number;
  measures: CompiledMeasure[];
  octaveShiftSpans: OctaveShiftSpan[];
  inlineClefs: InlineClefMarker[];
  hitEvents: PlayableHitEvent[];
  leftHitEvents: PlayableHitEvent[];
  rightHitEvents: PlayableHitEvent[];
  allNotes: CompiledNote[];
  noteById: Map<string, CompiledNote>;
  hitEventById: Map<string, PlayableHitEvent>;
  minMidi: number;
  maxMidi: number;
  tickToMs: (tick: number) => number;
  msToTick: (ms: number) => number;
}
