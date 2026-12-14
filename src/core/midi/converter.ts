import { MAX_PIANO_MIDI, MIN_PIANO_MIDI } from '../chart/pitch';
import type { ChartNote, Hand, PedalEvent, TyPianistChart } from '../chart/types';
import type { ParsedMidiFile, ParsedMidiTrack } from './parser';

export type TrackHandAssignment = 'right' | 'left' | 'split' | 'ignore';

export interface MidiTrackSuggestion {
  trackIndex: number;
  name: string;
  noteCount: number;
  minMidi: number;
  maxMidi: number;
  avgMidi: number;
  suggestedAssignment: TrackHandAssignment;
}

export interface MidiConvertOptions {
  title: string;
  composer?: string;
  arranger?: string;
  difficulty?: 1 | 2 | 3 | 4 | 5;
  /** Per-track assignment keyed by track index */
  trackAssignments?: Record<number, TrackHandAssignment>;
  /** Pitch split threshold (MIDI >= splitMidi -> right hand, < splitMidi -> left hand) */
  splitMidi?: number;
  /** Quantize subdivision per quarter note: 0 = off, 4 = 1/16, 8 = 1/32, 12 = 1/16 + triplets */
  quantizeSubdivision?: 0 | 4 | 8 | 12;
  /** Whether to import CC64 sustain pedals */
  importPedals?: boolean;
  /** Normalize leading silence so music starts on measure 1 */
  trimLeadingSilence?: boolean;
}

const TARGET_PPQ = 480;

function inferAssignmentFromTrackName(name: string): TrackHandAssignment | null {
  const lower = name.toLowerCase();
  if (/(right|\brh\b|treble|melody|soprano|右手|高音)/.test(lower)) return 'right';
  if (/(left|\blh\b|bass|accomp|左手|低音)/.test(lower)) return 'left';
  return null;
}

/**
 * Inspects a parsed MIDI file and recommends sensible Left/Right/Split assignments per track.
 */
export function suggestMidiTrackAssignments(parsed: ParsedMidiFile): MidiTrackSuggestion[] {
  const nonEmpty = parsed.tracks.filter((t) => t.notes.length > 0);
  const suggestions: MidiTrackSuggestion[] = [];

  // Two-track piano standard (common in MuseScore / Piano MIDI files)
  const isClassicTwoTrackPiano = nonEmpty.length === 2;
  let higherAvgIdx = -1;
  if (isClassicTwoTrackPiano) {
    higherAvgIdx =
      nonEmpty[0].avgMidi >= nonEmpty[1].avgMidi ? nonEmpty[0].index : nonEmpty[1].index;
  }

  for (const track of parsed.tracks) {
    let suggested: TrackHandAssignment = 'ignore';
    if (track.notes.length > 0) {
      const byName = inferAssignmentFromTrackName(track.name);
      if (byName) {
        suggested = byName;
      } else if (nonEmpty.length === 1) {
        suggested = 'split';
      } else if (isClassicTwoTrackPiano) {
        suggested = track.index === higherAvgIdx ? 'right' : 'left';
      } else {
        // Multi-track: if wide range across C4 split, otherwise assign by average register
        if (track.minMidi < 55 && track.maxMidi > 66) {
          suggested = 'split';
        } else {
          suggested = track.avgMidi >= 60 ? 'right' : 'left';
        }
      }
    }

    suggestions.push({
      trackIndex: track.index,
      name: track.name,
      noteCount: track.notes.length,
      minMidi: track.minMidi,
      maxMidi: track.maxMidi,
      avgMidi: Math.round(track.avgMidi),
      suggestedAssignment: suggested,
    });
  }

  return suggestions;
}

function clampToPianoRange(midi: number): number {
  let m = midi;
  while (m < MIN_PIANO_MIDI) m += 12;
  while (m > MAX_PIANO_MIDI) m -= 12;
  return m;
}

function quantizeTick(tick: number, ppq: number, subdivision: 0 | 4 | 8 | 12): number {
  if (subdivision === 0) return Math.round(tick);
  if (subdivision === 12) {
    // Snap to nearest of 1/16 grid (ppq/4) or triplet-8th grid (ppq/3)
    const step16 = ppq / 4;
    const stepTriplet = ppq / 3;
    const q16 = Math.round(tick / step16) * step16;
    const qTrip = Math.round(tick / stepTriplet) * stepTriplet;
    return Math.round(Math.abs(tick - q16) <= Math.abs(tick - qTrip) ? q16 : qTrip);
  }
  const step = ppq / subdivision;
  return Math.round(Math.round(tick / step) * step);
}

/**
 * Converts a ParsedMidiFile into a standardized TyPianistChart v1.0.
 */
export function convertMidiToChart(
  parsed: ParsedMidiFile,
  options: MidiConvertOptions,
): TyPianistChart {
  const splitMidi = options.splitMidi ?? 60;
  const quantize = options.quantizeSubdivision ?? 4;
  const importPedals = options.importPedals ?? true;
  const scale = TARGET_PPQ / parsed.ppq;

  const defaultSuggestions = suggestMidiTrackAssignments(parsed);
  const assignMap = new Map<number, TrackHandAssignment>();
  for (const s of defaultSuggestions) {
    assignMap.set(s.trackIndex, options.trackAssignments?.[s.trackIndex] ?? s.suggestedAssignment);
  }

  // Optional trim of empty leading bars
  let leadingOffsetTicks = 0;
  if (options.trimLeadingSilence !== false) {
    let firstRawTick = Infinity;
    for (const track of parsed.tracks) {
      if (assignMap.get(track.index) === 'ignore') continue;
      if (track.notes.length > 0 && track.notes[0].tick < firstRawTick) {
        firstRawTick = track.notes[0].tick;
      }
    }
    if (Number.isFinite(firstRawTick) && firstRawTick > 0) {
      const ts0 = parsed.timeSignatures[0] ?? { numerator: 4, denominator: 4 };
      const rawMeasureTicks = Math.round(ts0.numerator * (4 / ts0.denominator) * parsed.ppq);
      if (rawMeasureTicks > 0) {
        const emptyFullMeasures = Math.floor(firstRawTick / rawMeasureTicks);
        leadingOffsetTicks = emptyFullMeasures * rawMeasureTicks;
      }
    }
  }

  const rescale = (rawTick: number): number => Math.max(0, Math.round((rawTick - leadingOffsetTicks) * scale));

  const notes: ChartNote[] = [];
  const rawPedals: PedalEvent[] = [];
  let noteSeq = 0;

  const processTrack = (track: ParsedMidiTrack, assignment: TrackHandAssignment) => {
    if (assignment === 'ignore') return;

    for (const n of track.notes) {
      const hand: Hand =
        assignment === 'left'
          ? 'left'
          : assignment === 'right'
            ? 'right'
            : n.midi >= splitMidi
              ? 'right'
              : 'left';

      const scaledStart = rescale(n.tick);
      const qStart = quantizeTick(scaledStart, TARGET_PPQ, quantize);
      const scaledDur = Math.max(TARGET_PPQ / 8, Math.round(n.durationTicks * scale));
      const qDur = Math.max(
        TARGET_PPQ / 8,
        quantize === 0 ? scaledDur : quantizeTick(scaledDur, TARGET_PPQ, quantize),
      );

      notes.push({
        id: `midi-${noteSeq++}`,
        hand,
        midi: clampToPianoRange(n.midi),
        tick: Math.max(0, qStart),
        durationTicks: Math.max(60, qDur),
        velocity: Math.max(0.12, Math.min(1, Number((n.velocity / 127).toFixed(3)))),
        articulation: qDur <= TARGET_PPQ / 4 ? 'staccato' : 'normal',
      });
    }

    if (importPedals) {
      for (const p of track.pedals) {
        const s = rescale(p.tickStart);
        const e = rescale(p.tickEnd);
        if (e > s + 60) {
          rawPedals.push({ tickStart: s, tickEnd: e, showMarking: true });
        }
      }
    }
  };

  for (const track of parsed.tracks) {
    processTrack(track, assignMap.get(track.index) ?? 'ignore');
  }

  // Deduplicate identical (hand, midi, tick) collisions that can appear in multi-track MIDI merges
  notes.sort((a, b) => a.tick - b.tick || (a.hand === b.hand ? a.midi - b.midi : a.hand === 'left' ? -1 : 1));
  const dedupedNotes: ChartNote[] = [];
  for (const n of notes) {
    const prev = dedupedNotes[dedupedNotes.length - 1];
    if (prev && prev.tick === n.tick && prev.hand === n.hand && prev.midi === n.midi) {
      prev.velocity = Math.max(prev.velocity, n.velocity);
      prev.durationTicks = Math.max(prev.durationTicks, n.durationTicks);
    } else {
      dedupedNotes.push(n);
    }
  }

  // Merge overlapping pedals
  rawPedals.sort((a, b) => a.tickStart - b.tickStart);
  const mergedPedals: PedalEvent[] = [];
  for (const p of rawPedals) {
    const last = mergedPedals[mergedPedals.length - 1];
    if (last && p.tickStart <= last.tickEnd + 30) {
      last.tickEnd = Math.max(last.tickEnd, p.tickEnd);
    } else {
      mergedPedals.push({ ...p });
    }
  }

  // Estimate difficulty based on hit density (hits per second)
  const initialBpm = parsed.tempos[0]?.bpm ?? 120;
  const maxTick = dedupedNotes.reduce((acc, n) => Math.max(acc, n.tick + n.durationTicks), TARGET_PPQ * 4);
  const approxSec = Math.max(1, ((maxTick / TARGET_PPQ) * 60) / initialBpm);
  const uniqueHits = new Set(dedupedNotes.map((n) => `${n.hand}:${n.tick}`)).size;
  const hps = uniqueHits / approxSec;
  const estimatedDifficulty = (
    hps < 1.6 ? 1 : hps < 2.8 ? 2 : hps < 4.2 ? 3 : hps < 6.0 ? 4 : 5
  ) as 1 | 2 | 3 | 4 | 5;

  const tempoMap = parsed.tempos.map((t) => ({
    tick: rescale(t.tick),
    bpm: Math.max(30, Math.min(320, t.bpm)),
    curve: 'step' as const,
  }));
  if (tempoMap.length === 0 || tempoMap[0].tick > 0) {
    tempoMap.unshift({ tick: 0, bpm: tempoMap[0]?.bpm ?? 120, curve: 'step' });
  }

  const timeSignatures = parsed.timeSignatures.map((ts) => ({
    tick: rescale(ts.tick),
    numerator: ts.numerator,
    denominator: ts.denominator,
  }));
  if (timeSignatures.length === 0 || timeSignatures[0].tick > 0) {
    timeSignatures.unshift({
      tick: 0,
      numerator: timeSignatures[0]?.numerator ?? 4,
      denominator: timeSignatures[0]?.denominator ?? 4,
    });
  }

  const keySignatures = parsed.keySignatures.map((ks) => ({
    tick: rescale(ks.tick),
    fifths: ks.fifths,
    mode: ks.mode,
  }));
  if (keySignatures.length === 0 || keySignatures[0].tick > 0) {
    keySignatures.unshift({
      tick: 0,
      fifths: keySignatures[0]?.fifths ?? 0,
      mode: keySignatures[0]?.mode ?? 'major',
    });
  }

  return {
    schemaVersion: '1.0',
    id: `midi-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    metadata: {
      title: options.title.trim() || 'Imported MIDI Piece',
      composer: options.composer?.trim() || 'MIDI Import',
      arranger: options.arranger?.trim() || 'TyPianist MIDI Converter',
      difficulty: options.difficulty ?? estimatedDifficulty,
      tags: ['MIDI', 'UGC'],
      createdAt: new Date().toISOString(),
      source: 'midi-import',
    },
    timing: {
      ppq: TARGET_PPQ,
      tempoMap,
      timeSignatures,
      keySignatures,
      countInBeats: timeSignatures[0].numerator,
    },
    pedals: mergedPedals.length > 0 ? mergedPedals : undefined,
    notes: dedupedNotes,
  };
}
