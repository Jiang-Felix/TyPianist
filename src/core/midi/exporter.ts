import type { TyPianistChart } from '../chart/types';

function encodeVarLen(value: number): number[] {
  let v = Math.max(0, Math.round(value));
  const bytes: number[] = [v & 0x7f];
  v >>>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  return bytes;
}

function encodeUint16(v: number): number[] {
  return [(v >>> 8) & 0xff, v & 0xff];
}

function encodeUint32(v: number): number[] {
  return [(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff];
}

function encodeAscii(str: string): number[] {
  const encoder = new TextEncoder();
  return [...encoder.encode(str)];
}

interface RawMidiEvent {
  tick: number;
  order: number;
  data: number[];
}

function buildTrackChunk(events: RawMidiEvent[]): number[] {
  events.sort((a, b) => a.tick - b.tick || a.order - b.order);
  const body: number[] = [];
  let lastTick = 0;
  for (const ev of events) {
    const delta = Math.max(0, ev.tick - lastTick);
    lastTick = ev.tick;
    body.push(...encodeVarLen(delta), ...ev.data);
  }
  // End of Track meta event
  body.push(0x00, 0xff, 0x2f, 0x00);

  return [...encodeAscii('MTrk'), ...encodeUint32(body.length), ...body];
}

/**
 * Exports any TyPianistChart v1.0 into a standard playable SMF Format 1 MIDI binary.
 * Track 0: Conductor (Title, Tempo Map, Time Signatures, Key Signatures)
 * Track 1: Right Hand (Channel 0, Acoustic Grand Piano + CC64 Pedal)
 * Track 2: Left Hand (Channel 1, Acoustic Grand Piano + CC64 Pedal)
 */
export function exportChartToMidi(chart: TyPianistChart): Uint8Array {
  const ppq = Math.max(24, Math.min(32767, Math.round(chart.timing.ppq || 480)));

  // Track 0: Conductor track
  const conductorEvents: RawMidiEvent[] = [];
  const titleBytes = encodeAscii(chart.metadata.title);
  conductorEvents.push({
    tick: 0,
    order: 0,
    data: [0xff, 0x03, ...encodeVarLen(titleBytes.length), ...titleBytes],
  });

  for (const ts of chart.timing.timeSignatures) {
    const dd = Math.round(Math.log2(ts.denominator));
    conductorEvents.push({
      tick: Math.max(0, Math.round(ts.tick)),
      order: 1,
      data: [0xff, 0x58, 0x04, ts.numerator & 0xff, dd & 0xff, 24, 8],
    });
  }

  for (const ks of chart.timing.keySignatures) {
    const sf = ks.fifths < 0 ? 256 + ks.fifths : ks.fifths;
    const mi = ks.mode === 'minor' ? 1 : 0;
    conductorEvents.push({
      tick: Math.max(0, Math.round(ks.tick)),
      order: 2,
      data: [0xff, 0x59, 0x02, sf & 0xff, mi],
    });
  }

  for (const tm of chart.timing.tempoMap) {
    const usPerQuarter = Math.max(100_000, Math.round(60_000_000 / tm.bpm));
    conductorEvents.push({
      tick: Math.max(0, Math.round(tm.tick)),
      order: 3,
      data: [
        0xff,
        0x51,
        0x03,
        (usPerQuarter >>> 16) & 0xff,
        (usPerQuarter >>> 8) & 0xff,
        usPerQuarter & 0xff,
      ],
    });
  }

  const buildHandTrack = (hand: 'right' | 'left', channel: number, trackLabel: string): number[] => {
    const evs: RawMidiEvent[] = [];
    const nameBytes = encodeAscii(trackLabel);
    evs.push({
      tick: 0,
      order: 0,
      data: [0xff, 0x03, ...encodeVarLen(nameBytes.length), ...nameBytes],
    });
    // Program Change 0 (Acoustic Grand Piano)
    evs.push({
      tick: 0,
      order: 1,
      data: [0xc0 | channel, 0x00],
    });

    const handNotes = chart.notes.filter((n) => n.hand === hand);
    const regularNotes = handNotes.filter((n) => !n.grace);
    const graceNotes = handNotes.filter((n) => n.grace);

    // Track occupied (midi:tick) slots so cascading grace notes never collide with host or neighboring notes
    const occupied = new Set<string>();
    for (const n of regularNotes) {
      const start = Math.max(0, Math.round(n.tick));
      const end = start + Math.max(1, Math.round(n.durationTicks));
      const vel = Math.max(1, Math.min(127, Math.round(n.velocity * 127)));
      occupied.add(`${n.midi}:${start}`);
      evs.push({
        tick: start,
        order: 20,
        data: [0x90 | channel, n.midi & 0x7f, vel],
      });
      evs.push({
        tick: end,
        order: 10, // Note off before simultaneous Note on of same pitch
        data: [0x80 | channel, n.midi & 0x7f, 0x40],
      });
    }

    // Export grace notes as authentic rapid pre-beat cascades (17-tick off-grid spacing at PPQ 480)
    const graceByTick = new Map<number, typeof graceNotes>();
    for (const gn of graceNotes) {
      const t = Math.max(0, Math.round(gn.tick));
      const list = graceByTick.get(t);
      if (list) list.push(gn);
      else graceByTick.set(t, [gn]);
    }
    const graceStep = Math.max(8, Math.round((ppq / 480) * 17));
    const graceDur = Math.max(6, graceStep - 2);
    for (const [hostTick, group] of graceByTick.entries()) {
      group.sort((a, b) => (a.graceOrder ?? 0) - (b.graceOrder ?? 0) || a.midi - b.midi);
      const count = group.length;
      for (let i = 0; i < count; i++) {
        const gn = group[i];
        let start =
          hostTick >= (count - i) * graceStep
            ? hostTick - (count - i) * graceStep
            : hostTick + i * graceStep;
        while (occupied.has(`${gn.midi}:${start}`)) {
          start = start > 0 ? start - 1 : start + 1;
        }
        occupied.add(`${gn.midi}:${start}`);
        const vel = Math.max(1, Math.min(127, Math.round(gn.velocity * 127)));
        evs.push({
          tick: start,
          order: 18,
          data: [0x90 | channel, gn.midi & 0x7f, vel],
        });
        evs.push({
          tick: start + graceDur,
          order: 9,
          data: [0x80 | channel, gn.midi & 0x7f, 0x40],
        });
      }
    }

    // Include authored sustain pedal on both piano channels
    for (const p of chart.pedals ?? []) {
      evs.push({
        tick: Math.max(0, Math.round(p.tickStart)),
        order: 15,
        data: [0xb0 | channel, 64, 127],
      });
      evs.push({
        tick: Math.max(0, Math.round(p.tickEnd)),
        order: 12,
        data: [0xb0 | channel, 64, 0],
      });
    }

    return buildTrackChunk(evs);
  };

  const track0 = buildTrackChunk(conductorEvents);
  const track1 = buildHandTrack('right', 0, 'Right Hand (Treble)');
  const track2 = buildHandTrack('left', 1, 'Left Hand (Bass)');

  const header = [
    ...encodeAscii('MThd'),
    ...encodeUint32(6),
    ...encodeUint16(1), // SMF Format 1
    ...encodeUint16(3), // 3 tracks
    ...encodeUint16(ppq),
  ];

  return new Uint8Array([...header, ...track0, ...track1, ...track2]);
}
