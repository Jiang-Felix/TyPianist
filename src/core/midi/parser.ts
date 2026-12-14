export interface ParsedMidiNote {
  midi: number;
  tick: number;
  durationTicks: number;
  velocity: number; // 1..127
  channel: number;
}

export interface ParsedMidiPedal {
  tickStart: number;
  tickEnd: number;
  channel: number;
}

export interface ParsedMidiTrack {
  index: number;
  name: string;
  notes: ParsedMidiNote[];
  pedals: ParsedMidiPedal[];
  minMidi: number;
  maxMidi: number;
  avgMidi: number;
  channels: number[];
}

export interface ParsedMidiFile {
  format: number;
  ppq: number;
  tracks: ParsedMidiTrack[];
  tempos: Array<{ tick: number; bpm: number }>;
  timeSignatures: Array<{ tick: number; numerator: number; denominator: number }>;
  keySignatures: Array<{ tick: number; fifths: number; mode: 'major' | 'minor' }>;
  totalTicks: number;
}

class BinaryReader {
  private offset = 0;
  private readonly view: DataView;
  private readonly bytes: Uint8Array;

  constructor(buffer: ArrayBuffer | Uint8Array) {
    if (buffer instanceof Uint8Array) {
      this.bytes = buffer;
      this.view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
    } else {
      this.bytes = new Uint8Array(buffer);
      this.view = new DataView(buffer);
    }
  }

  public get pos(): number {
    return this.offset;
  }

  public set pos(value: number) {
    this.offset = value;
  }

  public get length(): number {
    return this.bytes.length;
  }

  public readUint8(): number {
    if (this.offset >= this.bytes.length) throw new Error('Unexpected EOF in MIDI file');
    return this.bytes[this.offset++];
  }

  public readInt8(): number {
    const val = this.view.getInt8(this.offset);
    this.offset += 1;
    return val;
  }

  public readUint16(): number {
    const val = this.view.getUint16(this.offset, false);
    this.offset += 2;
    return val;
  }

  public readUint32(): number {
    const val = this.view.getUint32(this.offset, false);
    this.offset += 4;
    return val;
  }

  public readString(len: number): string {
    const slice = this.bytes.subarray(this.offset, this.offset + len);
    this.offset += len;
    try {
      return new TextDecoder('utf-8', { fatal: false }).decode(slice);
    } catch {
      let s = '';
      for (let i = 0; i < slice.length; i++) s += String.fromCharCode(slice[i]);
      return s;
    }
  }

  public readBytes(len: number): Uint8Array {
    const slice = this.bytes.subarray(this.offset, this.offset + len);
    this.offset += len;
    return slice;
  }

  public skip(len: number): void {
    this.offset = Math.min(this.bytes.length, this.offset + len);
  }

  public readVarLen(): number {
    let value = 0;
    for (let i = 0; i < 4; i++) {
      const b = this.readUint8();
      value = (value << 7) | (b & 0x7f);
      if ((b & 0x80) === 0) break;
    }
    return value;
  }
}

/**
 * Full Standard MIDI File (SMF Format 0 & 1) binary parser.
 */
export function parseMidiFile(input: ArrayBuffer | Uint8Array): ParsedMidiFile {
  const reader = new BinaryReader(input);
  const headerChunk = reader.readString(4);
  if (headerChunk !== 'MThd') {
    throw new Error('无效的 MIDI 文件：缺少 MThd 文件头。');
  }
  const headerLen = reader.readUint32();
  const format = reader.readUint16();
  const trackCount = reader.readUint16();
  const division = reader.readUint16();
  if (headerLen > 6) reader.skip(headerLen - 6);

  if ((division & 0x8000) !== 0) {
    throw new Error('暂不支持 SMPTE 时间码制式的 MIDI 文件，请使用标准节拍 PPQ MIDI。');
  }
  const ppq = Math.max(1, division);

  const tempos: Array<{ tick: number; bpm: number }> = [];
  const timeSignatures: Array<{ tick: number; numerator: number; denominator: number }> = [];
  const keySignatures: Array<{ tick: number; fifths: number; mode: 'major' | 'minor' }> = [];
  const tracks: ParsedMidiTrack[] = [];
  let totalTicks = 0;

  for (let t = 0; t < trackCount; t++) {
    if (reader.pos + 8 > reader.length) break;
    const chunkId = reader.readString(4);
    const chunkLen = reader.readUint32();
    const chunkEnd = Math.min(reader.length, reader.pos + chunkLen);

    if (chunkId !== 'MTrk') {
      reader.pos = chunkEnd;
      continue;
    }

    let tick = 0;
    let runningStatus = 0;
    let trackName = '';
    const notes: ParsedMidiNote[] = [];
    const pedals: ParsedMidiPedal[] = [];
    const channelsSet = new Set<number>();

    // Active note queues keyed by (channel * 128 + midi)
    const activeNotes = new Map<number, Array<{ tick: number; velocity: number }>>();
    // Active sustain pedals per channel
    const activePedalStart = new Map<number, number>();

    while (reader.pos < chunkEnd) {
      const delta = reader.readVarLen();
      tick += delta;
      if (tick > totalTicks) totalTicks = tick;
      if (reader.pos >= chunkEnd) break;

      let status = reader.readUint8();
      if (status < 0x80) {
        // Running status: put byte back and reuse previous status
        reader.pos -= 1;
        status = runningStatus;
      } else if (status < 0xf0) {
        runningStatus = status;
      }

      if (status === 0xff) {
        // Meta event
        const metaType = reader.readUint8();
        const metaLen = reader.readVarLen();
        const metaEnd = Math.min(chunkEnd, reader.pos + metaLen);

        if (metaType === 0x03) {
          // Track name
          const name = reader.readString(metaLen).replace(/\0/g, '').trim();
          if (name && !trackName) trackName = name;
        } else if (metaType === 0x51 && metaLen === 3) {
          // Tempo
          const b0 = reader.readUint8();
          const b1 = reader.readUint8();
          const b2 = reader.readUint8();
          const microsPerQuarter = (b0 << 16) | (b1 << 8) | b2;
          if (microsPerQuarter > 0) {
            const bpm = Math.round((60_000_000 / microsPerQuarter) * 100) / 100;
            tempos.push({ tick, bpm });
          }
        } else if (metaType === 0x58 && metaLen >= 2) {
          // Time signature
          const num = reader.readUint8();
          const denPow = reader.readUint8();
          const den = Math.pow(2, denPow);
          if (num > 0 && den > 0) {
            timeSignatures.push({ tick, numerator: num, denominator: den });
          }
        } else if (metaType === 0x59 && metaLen >= 2) {
          // Key signature
          const sf = reader.readInt8();
          const mi = reader.readUint8();
          keySignatures.push({
            tick,
            fifths: Math.max(-7, Math.min(7, sf)),
            mode: mi === 1 ? 'minor' : 'major',
          });
        } else if (metaType === 0x2f) {
          reader.pos = chunkEnd;
          break;
        }
        reader.pos = metaEnd;
      } else if (status === 0xf0 || status === 0xf7) {
        // SysEx
        const len = reader.readVarLen();
        reader.skip(len);
      } else {
        const eventType = status & 0xf0;
        const channel = status & 0x0f;

        if (eventType === 0x90) {
          const midi = reader.readUint8();
          const velocity = reader.readUint8();
          // Skip drum channel 9 (MIDI channel 10)
          if (channel !== 9) {
            channelsSet.add(channel);
            const key = channel * 128 + midi;
            if (velocity > 0) {
              const queue = activeNotes.get(key);
              if (queue) queue.push({ tick, velocity });
              else activeNotes.set(key, [{ tick, velocity }]);
            } else {
              // Velocity 0 Note On == Note Off
              const queue = activeNotes.get(key);
              const started = queue?.shift();
              if (started) {
                notes.push({
                  midi,
                  tick: started.tick,
                  durationTicks: Math.max(1, tick - started.tick),
                  velocity: started.velocity,
                  channel,
                });
              }
            }
          }
        } else if (eventType === 0x80) {
          const midi = reader.readUint8();
          reader.readUint8(); // release velocity
          if (channel !== 9) {
            const key = channel * 128 + midi;
            const queue = activeNotes.get(key);
            const started = queue?.shift();
            if (started) {
              notes.push({
                midi,
                tick: started.tick,
                durationTicks: Math.max(1, tick - started.tick),
                velocity: started.velocity,
                channel,
              });
            }
          }
        } else if (eventType === 0xb0) {
          // Control Change
          const controller = reader.readUint8();
          const value = reader.readUint8();
          if (controller === 64 && channel !== 9) {
            const isDown = value >= 64;
            const existingStart = activePedalStart.get(channel);
            if (isDown && existingStart === undefined) {
              activePedalStart.set(channel, tick);
            } else if (!isDown && existingStart !== undefined) {
              if (tick > existingStart) {
                pedals.push({ tickStart: existingStart, tickEnd: tick, channel });
              }
              activePedalStart.delete(channel);
            }
          }
        } else if (eventType === 0xa0 || eventType === 0xe0) {
          reader.skip(2);
        } else if (eventType === 0xc0 || eventType === 0xd0) {
          reader.skip(1);
        } else {
          // Unknown status - stop track safely
          reader.pos = chunkEnd;
          break;
        }
      }
    }

    // Close any unterminated notes or pedals cleanly
    for (const [key, queue] of activeNotes.entries()) {
      const channel = Math.floor(key / 128);
      const midi = key % 128;
      for (const started of queue) {
        notes.push({
          midi,
          tick: started.tick,
          durationTicks: Math.max(ppq / 2, tick - started.tick),
          velocity: started.velocity,
          channel,
        });
      }
    }
    for (const [channel, startTick] of activePedalStart.entries()) {
      if (tick > startTick) {
        pedals.push({ tickStart: startTick, tickEnd: tick, channel });
      }
    }

    notes.sort((a, b) => a.tick - b.tick || a.midi - b.midi);

    let minMidi = 127;
    let maxMidi = 0;
    let sumMidi = 0;
    for (const n of notes) {
      if (n.midi < minMidi) minMidi = n.midi;
      if (n.midi > maxMidi) maxMidi = n.midi;
      sumMidi += n.midi;
    }

    tracks.push({
      index: t,
      name: trackName || `Track ${t + 1}`,
      notes,
      pedals,
      minMidi: notes.length > 0 ? minMidi : 60,
      maxMidi: notes.length > 0 ? maxMidi : 60,
      avgMidi: notes.length > 0 ? sumMidi / notes.length : 60,
      channels: [...channelsSet].sort((a, b) => a - b),
    });

    reader.pos = chunkEnd;
  }

  tempos.sort((a, b) => a.tick - b.tick);
  timeSignatures.sort((a, b) => a.tick - b.tick);
  keySignatures.sort((a, b) => a.tick - b.tick);

  if (tempos.length === 0) tempos.push({ tick: 0, bpm: 120 });
  if (timeSignatures.length === 0) {
    timeSignatures.push({ tick: 0, numerator: 4, denominator: 4 });
  }
  if (keySignatures.length === 0) {
    keySignatures.push({ tick: 0, fifths: 0, mode: 'major' });
  }

  return {
    format,
    ppq,
    tracks,
    tempos,
    timeSignatures,
    keySignatures,
    totalTicks,
  };
}
