import { describe, expect, it } from 'vitest';
import { BUILTIN_CHARTS } from '../../library';
import { HUNGARIAN_RHAPSODY_2_CHART } from '../../library/songs/hungarianRhapsody2';
import { MELODY_OF_THE_NIGHT_5_CHART } from '../../library/songs/melodyOfTheNight5';
import { MOONLIGHT_SONATA_3_CHART } from '../../library/songs/moonlightSonata3';
import { SUMMER_HISAISHI_CHART } from '../../library/songs/summerHisaishi';
import { TWINKLE_STAR_CHART } from '../../library/songs/twinkleStar';
import { compileChart } from './compiler';
import { diatonicStepToStaffPosition, noteNameToMidi, spellMidiPitch } from './pitch';
import { TimingMap } from './timingMap';
import { validateChartJson } from './validator';

describe('TimingMap', () => {
  it('handles step and linear ritardando ramps with exact inverse msToTick', () => {
    const tm = new TimingMap(480, [
      { tick: 0, bpm: 120, curve: 'step' },
      { tick: 1920, bpm: 120, curve: 'step' },
      { tick: 3840, bpm: 60, curve: 'linear' },
    ]);

    expect(tm.tickToMs(1920)).toBeCloseTo(2000, 3);
    expect(tm.msToTick(2000)).toBeCloseTo(1920, 3);

    const midTick = 2880;
    const midMs = tm.tickToMs(midTick);
    expect(midMs).toBeGreaterThan(2000);
    expect(tm.msToTick(midMs)).toBeCloseTo(midTick, 2);

    const endRampMs = tm.tickToMs(3840);
    expect(tm.tickToMs(3840 + 480)).toBeCloseTo(endRampMs + 1000, 2);
    expect(tm.msToTick(endRampMs + 1000)).toBeCloseTo(3840 + 480, 2);
  });
});

describe('Pitch & Staff Geometry', () => {
  it('places Middle C (C4) on first ledger line below treble and above bass', () => {
    const c4 = spellMidiPitch(noteNameToMidi('C4'), 0);
    expect(diatonicStepToStaffPosition(c4.diatonicStep, 'right')).toBe(-2);
    expect(diatonicStepToStaffPosition(c4.diatonicStep, 'left')).toBe(10);
  });

  it('respects key signatures for accidentals', () => {
    const fSharp = spellMidiPitch(noteNameToMidi('F#4'), 1);
    expect(fSharp.letterIdx).toBe(3);
    expect(fSharp.alteration).toBe(1);
    const bFlat = spellMidiPitch(noteNameToMidi('Bb4'), -1);
    expect(bFlat.letterIdx).toBe(6);
    expect(bFlat.alteration).toBe(-1);
  });
});

describe('Twinkle Star Built-in Chart Compilation & Validation', () => {
  it('passes strict schema validation with zero errors', () => {
    const res = validateChartJson(TWINKLE_STAR_CHART);
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
  });

  it('compiles 38 measures with balanced two-hand hit events, beams, and pedals', () => {
    const compiled = compileChart(TWINKLE_STAR_CHART);
    expect(compiled.measures.length).toBe(38);
    expect(compiled.leftHitEvents.length).toBeGreaterThan(70);
    expect(compiled.rightHitEvents.length).toBeGreaterThan(130);

    const bar13 = compiled.measures[12];
    expect(bar13.beams.some((b) => b.hand === 'right')).toBe(true);
    const bar25 = compiled.measures[24];
    expect(bar25.beams.some((b) => b.hand === 'left')).toBe(true);
  });

  it('rejects malformed UGC JSON cleanly', () => {
    const bad = validateChartJson({ schemaVersion: '1.0', metadata: { title: '' }, notes: [] });
    expect(bad.valid).toBe(false);
    expect(bad.errors.length).toBeGreaterThan(0);
  });
});

describe('Full 5-Song Authentic Original Concert Library', () => {
  it('validates and compiles all 5 built-in two-hand charts within 88-key range', () => {
    expect(BUILTIN_CHARTS.length).toBe(5);
    for (const chart of BUILTIN_CHARTS) {
      const check = validateChartJson(chart);
      expect(check.valid, `Chart ${chart.id} errors: ${check.errors.join(', ')}`).toBe(true);

      const compiled = compileChart(chart);
      expect(compiled.measures.length).toBeGreaterThanOrEqual(38);
      expect(compiled.leftHitEvents.length).toBeGreaterThan(60);
      expect(compiled.rightHitEvents.length).toBeGreaterThan(100);
      for (const cn of compiled.allNotes) {
        expect(cn.note.midi).toBeGreaterThanOrEqual(21);
        expect(cn.note.midi).toBeLessThanOrEqual(108);
        expect(cn.soundEndMs).toBeGreaterThan(cn.startMs);
      }
    }
  });

  it('verifies authentic original Melody of the Night 5 opening motif in Eb Major', () => {
    const compiled = compileChart(MELODY_OF_THE_NIGHT_5_CHART);
    expect(compiled.measures[0].keySignature).toMatchObject({ fifths: -3, mode: 'major' });
    // Iconic pickup: C5 -> D5 -> Eb5 -> G5 -> C6
    const openingRhMidis = compiled.rightHitEvents.slice(0, 5).map((e) => e.midis[0]);
    expect(openingRhMidis).toEqual([
      noteNameToMidi('C5'),
      noteNameToMidi('D5'),
      noteNameToMidi('Eb5'),
      noteNameToMidi('G5'),
      noteNameToMidi('C6'),
    ]);
    // Iconic opening Abmaj9 left-hand arpeggio: Ab2 -> Eb3 -> Bb3 -> C4
    const openingLhMidis = compiled.leftHitEvents.slice(0, 4).map((e) => e.midis[0]);
    expect(openingLhMidis).toEqual([
      noteNameToMidi('Ab2'),
      noteNameToMidi('Eb3'),
      noteNameToMidi('Bb3'),
      noteNameToMidi('C4'),
    ]);
  });

  it('verifies authentic original Joe Hisaishi Summer intro and theme in D Major -> G Major -> D Major', () => {
    const compiled = compileChart(SUMMER_HISAISHI_CHART);
    expect(SUMMER_HISAISHI_CHART.timing.keySignatures.map((k) => k.fifths)).toEqual([2, 1, 2]);
    // Iconic Bm - G bass intro: B2 F#3 B3 F#3 | G2 D3 G3 D3
    const openingLh = compiled.leftHitEvents.slice(0, 8).map((e) => e.midis[0]);
    expect(openingLh).toEqual([
      noteNameToMidi('B2'),
      noteNameToMidi('F#3'),
      noteNameToMidi('B3'),
      noteNameToMidi('F#3'),
      noteNameToMidi('G2'),
      noteNameToMidi('D3'),
      noteNameToMidi('G3'),
      noteNameToMidi('D3'),
    ]);
    // Iconic Summer melody entry: A4 D5 E5 F#5 E5 D5 D5
    const openingRh = compiled.rightHitEvents.slice(0, 7).map((e) => e.midis[0]);
    expect(openingRh).toEqual([
      noteNameToMidi('A4'),
      noteNameToMidi('D5'),
      noteNameToMidi('E5'),
      noteNameToMidi('F#5'),
      noteNameToMidi('E5'),
      noteNameToMidi('D5'),
      noteNameToMidi('D5'),
    ]);
  });

  it('verifies complete 201-measure Urtext Beethoven Moonlight Sonata 3rd Movement', () => {
    const compiled = compileChart(MOONLIGHT_SONATA_3_CHART);
    expect(compiled.measures.length).toBeGreaterThanOrEqual(201);
    expect(compiled.allNotes.length).toBeGreaterThan(4800);
    expect(compiled.measures[0].keySignature).toMatchObject({ fifths: 4, mode: 'minor' });
    // Authentic Urtext Bar 1 RH ascending arpeggio: G#2 C#3 E3 G#3 C#3 E3 G#3 C#4
    const bar1Rh = compiled.rightHitEvents.slice(0, 8).map((e) => e.midis[0]);
    expect(bar1Rh).toEqual([
      noteNameToMidi('G#2'),
      noteNameToMidi('C#3'),
      noteNameToMidi('E3'),
      noteNameToMidi('G#3'),
      noteNameToMidi('C#3'),
      noteNameToMidi('E3'),
      noteNameToMidi('G#3'),
      noteNameToMidi('C#4'),
    ]);
    // Authentic Urtext Bar 1 LH pulsing C#2 - G#2 - C#2 - G#2
    const bar1Lh = compiled.leftHitEvents.slice(0, 4).map((e) => e.midis[0]);
    expect(bar1Lh).toEqual([
      noteNameToMidi('C#2'),
      noteNameToMidi('G#2'),
      noteNameToMidi('C#2'),
      noteNameToMidi('G#2'),
    ]);
  });

  it('verifies complete authentic Liszt Hungarian Rhapsody No. 2 with C#m -> F#m -> F#M shifts', () => {
    const compiled = compileChart(HUNGARIAN_RHAPSODY_2_CHART);
    expect(compiled.measures.length).toBeGreaterThan(400);
    expect(compiled.allNotes.length).toBeGreaterThan(6500);
    expect(HUNGARIAN_RHAPSODY_2_CHART.timing.keySignatures.map((k) => k.fifths)).toEqual([4, 3, 6]);
    expect(compiled.measures[0].timeSignature).toMatchObject({ numerator: 2, denominator: 4 });
    expect((HUNGARIAN_RHAPSODY_2_CHART.pedals ?? []).length).toBeGreaterThan(400);
  });

  it('engraves 8va/15ma/8vb octave shifts and temporary RH bass clefs while preserving concert pitch', () => {
    const liszt = compileChart(HUNGARIAN_RHAPSODY_2_CHART);
    const octaveSpans = liszt.measures.flatMap((m) => m.octaveShifts.map((o) => o.span));
    const types = new Set(octaveSpans.map((s) => s.type));
    expect(types.has('8va')).toBe(true);
    expect(types.has('15ma')).toBe(true);
    expect(types.has('8vb')).toBe(true);

    // Every note shifted under 8va / 15ma / 8vb keeps its true concert MIDI pitch while pulling engravedStaffPosition cleanly inside readable ledger bounds
    const shifted15ma = liszt.allNotes.filter((cn) => cn.octaveShift === '15ma');
    expect(shifted15ma.length).toBeGreaterThan(0);
    expect(Math.max(...shifted15ma.map((cn) => cn.note.midi))).toBeGreaterThanOrEqual(
      noteNameToMidi('E7'),
    );
    for (const cn of shifted15ma) {
      expect(cn.engravedStaffPosition).toBeGreaterThanOrEqual(-2);
      expect(cn.engravedStaffPosition).toBeLessThanOrEqual(16);
      expect(cn.engravedStaffPosition).toBe(cn.staffPosition - 14);
    }

    const shifted8va = liszt.allNotes.filter((cn) => cn.octaveShift === '8va');
    expect(shifted8va.length).toBeGreaterThan(20);
    for (const cn of shifted8va) {
      expect(cn.engravedStaffPosition).toBe(cn.staffPosition - 7);
    }

    const shifted8vb = liszt.allNotes.filter((cn) => cn.octaveShift === '8vb');
    expect(shifted8vb.length).toBeGreaterThan(20);
    for (const cn of shifted8vb) {
      expect(cn.engravedStaffPosition).toBe(cn.staffPosition + 7);
    }

    // Beethoven Moonlight Sonata 3rd Bar 1 RH (G#2 - C#3 - E3, entering on the 2nd 16th) switches temporarily to inline Bass Clef and returns to Treble
    const moonlight = compileChart(MOONLIGHT_SONATA_3_CHART);
    const bar1FirstRh = moonlight.measures[0].rightNotes[0];
    const rhInlineClefs = moonlight.measures.flatMap((m) =>
      m.inlineClefs.filter((c) => c.hand === 'right'),
    );
    expect(rhInlineClefs.some((c) => c.clef === 'bass' && c.tick === bar1FirstRh.note.tick)).toBe(
      true,
    );
    expect(rhInlineClefs.some((c) => c.clef === 'treble' && c.tick > bar1FirstRh.note.tick)).toBe(
      true,
    );
    expect(bar1FirstRh.note.midi).toBe(noteNameToMidi('G#2'));
    expect(bar1FirstRh.clef).toBe('bass');
    expect(bar1FirstRh.engravedStaffPosition).toBeGreaterThanOrEqual(0);
  });

  it('folds Urtext and Liszt grace notes cleanly into host PlayableHitEvent.graceNotes without standalone rhythm hits', () => {
    const moonlight = compileChart(MOONLIGHT_SONATA_3_CHART);
    const moonlightGraceTotal = moonlight.allNotes.filter((n) => n.note.grace).length;
    const moonlightAttachedGrace = moonlight.hitEvents.reduce(
      (acc, ev) => acc + ev.graceNotes.length,
      0,
    );
    expect(moonlightGraceTotal).toBe(59);
    expect(moonlightAttachedGrace).toBe(59);
    // Bar 22 iconic 3-note turn attached cleanly to a single host hit event
    expect(moonlight.hitEvents.some((ev) => ev.graceNotes.length >= 3)).toBe(true);
    // Ensure NO grace note is mistakenly placed inside event.notes (standalone hit target)
    for (const ev of moonlight.hitEvents) {
      expect(ev.notes.every((n) => !n.note.grace)).toBe(true);
    }

    const liszt = compileChart(HUNGARIAN_RHAPSODY_2_CHART);
    const lisztGraceCount = liszt.hitEvents.reduce((acc, ev) => acc + ev.graceNotes.length, 0);
    const lisztRolledNotes = liszt.allNotes.filter((n) => (n.note.rollOffsetMs ?? 0) > 0).length;
    expect(lisztGraceCount).toBeGreaterThan(100);
    expect(lisztRolledNotes).toBeGreaterThan(50);
  });

  it('enforces rich acoustic staccato bloom floors and finger-legato sustain overlaps across all 5 pieces', () => {
    for (const chart of BUILTIN_CHARTS) {
      const compiled = compileChart(chart);
      const staccatos = compiled.allNotes.filter(
        (cn) => !cn.note.grace && cn.note.articulation === 'staccato',
      );
      for (const cn of staccatos) {
        // Acoustic bloom floor prevents clipped dry chirps even at fast tempos
        expect(cn.soundEndMs - cn.startMs).toBeGreaterThanOrEqual(134);
      }

      const legatos = compiled.allNotes.filter(
        (cn) => !cn.note.grace && cn.note.articulation === 'legato',
      );
      for (const cn of legatos) {
        // True finger-legato carries smoothly past notated duration
        expect(cn.soundEndMs).toBeGreaterThanOrEqual(cn.notatedEndMs + 75);
      }
    }
  });

  it('uses smooth conductor-grade rubato tempo maps instead of jagged raw-MIDI step teleports', () => {
    const tempoMap = HUNGARIAN_RHAPSODY_2_CHART.timing.tempoMap;
    expect(tempoMap.length).toBeLessThanOrEqual(30);
    expect(tempoMap.some((t) => t.curve === 'linear')).toBe(true);
    expect(tempoMap.some((t) => (t.label ?? '').includes('Lento'))).toBe(true);
    expect(tempoMap.some((t) => (t.label ?? '').includes('Vivace'))).toBe(true);
    expect(tempoMap.some((t) => (t.label ?? '').includes('Prestissimo'))).toBe(true);

    // Also verify Moonlight 3rd Adagio cadenza and Melody of the Night 5 espressivo rubato ramps
    expect(
      MOONLIGHT_SONATA_3_CHART.timing.tempoMap.some(
        (t) => t.curve === 'linear' && (t.label ?? '').includes('Adagio'),
      ),
    ).toBe(true);
    expect(
      MELODY_OF_THE_NIGHT_5_CHART.timing.tempoMap.some((t) => t.curve === 'linear'),
    ).toBe(true);
  });
});
