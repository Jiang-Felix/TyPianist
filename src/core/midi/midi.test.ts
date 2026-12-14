import { describe, expect, it } from 'vitest';
import { BUILTIN_CHARTS } from '../../library';
import { TWINKLE_STAR_CHART } from '../../library/songs/twinkleStar';
import { convertMidiToChart, suggestMidiTrackAssignments } from './converter';
import { exportChartToMidi } from './exporter';
import { parseMidiFile } from './parser';

describe('Standard MIDI Roundtrip Codec', () => {
  it('exports Twinkle Star to SMF Format 1 and parses back accurately', () => {
    const midiBytes = exportChartToMidi(TWINKLE_STAR_CHART);
    expect(midiBytes.byteLength).toBeGreaterThan(500);
    expect(String.fromCharCode(...midiBytes.slice(0, 4))).toBe('MThd');

    const parsed = parseMidiFile(midiBytes);
    expect(parsed.format).toBe(1);
    expect(parsed.ppq).toBe(480);
    expect(parsed.tracks.length).toBe(3);
    expect(parsed.tempos[0].bpm).toBeCloseTo(102, 0);
    expect(parsed.timeSignatures[0]).toMatchObject({ numerator: 4, denominator: 4 });
    expect(parsed.keySignatures[0]).toMatchObject({ fifths: 0, mode: 'major' });

    const suggestions = suggestMidiTrackAssignments(parsed);
    const rhTrack = suggestions.find((s) => s.suggestedAssignment === 'right');
    const lhTrack = suggestions.find((s) => s.suggestedAssignment === 'left');
    expect(rhTrack).toBeDefined();
    expect(lhTrack).toBeDefined();

    const reconverted = convertMidiToChart(parsed, {
      title: 'Twinkle Roundtrip',
      composer: 'Test',
      quantizeSubdivision: 4,
      importPedals: true,
    });

    expect(reconverted.notes.length).toBe(TWINKLE_STAR_CHART.notes.length);
    const origLeft = TWINKLE_STAR_CHART.notes.filter((n) => n.hand === 'left').length;
    const origRight = TWINKLE_STAR_CHART.notes.filter((n) => n.hand === 'right').length;
    expect(reconverted.notes.filter((n) => n.hand === 'left').length).toBe(origLeft);
    expect(reconverted.notes.filter((n) => n.hand === 'right').length).toBe(origRight);
    expect((reconverted.pedals ?? []).length).toBeGreaterThan(0);
  });

  it('roundtrips all 5 built-in charts cleanly through SMF Format 1 MIDI', () => {
    for (const chart of BUILTIN_CHARTS) {
      const midiBytes = exportChartToMidi(chart);
      const parsed = parseMidiFile(midiBytes);
      const reconverted = convertMidiToChart(parsed, {
        title: `${chart.metadata.title} MIDI`,
        quantizeSubdivision: 0,
        importPedals: true,
      });
      expect(reconverted.notes.length, `MIDI roundtrip count mismatch for ${chart.id}`).toBe(
        chart.notes.length,
      );
      expect(reconverted.timing.keySignatures.length).toBe(chart.timing.keySignatures.length);
      expect(reconverted.timing.timeSignatures.length).toBe(chart.timing.timeSignatures.length);
    }
  });
});
