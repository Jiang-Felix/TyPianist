import type { Articulation, ChartNote, TyPianistChart } from './types';

export interface ChartValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  chart?: TyPianistChart;
}

const VALID_ARTICULATIONS = new Set<Articulation>([
  'normal',
  'staccato',
  'legato',
  'accent',
  'tenuto',
  'arpeggio',
]);

/**
 * Validates and normalizes an unknown JSON object into a safe TyPianistChart v1.0.
 */
export function validateChartJson(input: unknown): ChartValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { valid: false, errors: ['谱面根节点必须是一个 JSON 对象。'], warnings };
  }

  const obj = input as Record<string, unknown>;

  if (obj.schemaVersion !== '1.0') {
    if (obj.schemaVersion === undefined) {
      warnings.push('缺少 schemaVersion，已默认按 "1.0" 处理。');
    } else {
      errors.push(`不支持的 schemaVersion: "${String(obj.schemaVersion)}"（当前支持 "1.0"）。`);
    }
  }

  // Metadata
  const rawMeta = obj.metadata as Record<string, unknown> | undefined;
  if (!rawMeta || typeof rawMeta !== 'object') {
    errors.push('缺少 metadata 字段。');
  } else {
    if (typeof rawMeta.title !== 'string' || rawMeta.title.trim().length === 0) {
      errors.push('metadata.title 必须为非空字符串。');
    }
    if (typeof rawMeta.composer !== 'string' || rawMeta.composer.trim().length === 0) {
      warnings.push('缺少 metadata.composer，已默认填充 "Unknown"。');
    }
  }

  // Timing
  const rawTiming = obj.timing as Record<string, unknown> | undefined;
  if (!rawTiming || typeof rawTiming !== 'object') {
    errors.push('缺少 timing 字段。');
  } else {
    const ppq = Number(rawTiming.ppq);
    if (!Number.isFinite(ppq) || ppq < 24 || ppq > 9600) {
      errors.push('timing.ppq 必须在 24 ~ 9600 之间（推荐 480）。');
    }
    if (!Array.isArray(rawTiming.tempoMap) || rawTiming.tempoMap.length === 0) {
      errors.push('timing.tempoMap 至少包含一个速度事件。');
    } else {
      rawTiming.tempoMap.forEach((t, idx) => {
        const te = t as Record<string, unknown>;
        if (!Number.isFinite(Number(te?.tick)) || Number(te?.tick) < 0) {
          errors.push(`timing.tempoMap[${idx}].tick 无效。`);
        }
        if (!Number.isFinite(Number(te?.bpm)) || Number(te?.bpm) < 20 || Number(te?.bpm) > 400) {
          errors.push(`timing.tempoMap[${idx}].bpm 必须在 20 ~ 400 之间。`);
        }
      });
    }
    if (!Array.isArray(rawTiming.timeSignatures) || rawTiming.timeSignatures.length === 0) {
      warnings.push('缺少 timing.timeSignatures，已默认设为 4/4。');
    }
    if (!Array.isArray(rawTiming.keySignatures) || rawTiming.keySignatures.length === 0) {
      warnings.push('缺少 timing.keySignatures，已默认设为 C Major。');
    }
  }

  // Notes
  if (!Array.isArray(obj.notes) || obj.notes.length === 0) {
    errors.push('notes 必须为非空音符数组。');
  }

  if (errors.length > 0) {
    return { valid: false, errors, warnings };
  }

  const rawNotes = obj.notes as Array<Record<string, unknown>>;
  const normalizedNotes: ChartNote[] = [];

  for (let i = 0; i < rawNotes.length; i++) {
    const rn = rawNotes[i];
    if (!rn || typeof rn !== 'object') {
      errors.push(`notes[${i}] 不是有效对象。`);
      continue;
    }
    const hand = rn.hand;
    if (hand !== 'left' && hand !== 'right') {
      errors.push(`notes[${i}].hand 必须为 "left" 或 "right"。`);
      continue;
    }
    const midi = Math.round(Number(rn.midi));
    if (!Number.isFinite(midi) || midi < 21 || midi > 108) {
      errors.push(`notes[${i}].midi (${String(rn.midi)}) 超出 88 键范围 (21..108)。`);
      continue;
    }
    const tick = Math.round(Number(rn.tick));
    if (!Number.isFinite(tick) || tick < 0) {
      errors.push(`notes[${i}].tick 无效。`);
      continue;
    }
    const durationTicks = Math.round(Number(rn.durationTicks));
    if (!Number.isFinite(durationTicks) || durationTicks <= 0) {
      errors.push(`notes[${i}].durationTicks 必须大于 0。`);
      continue;
    }

    const rawVel = Number(rn.velocity ?? 0.72);
    const velocity = Number.isFinite(rawVel)
      ? Math.max(0.05, Math.min(1, rawVel > 1 ? rawVel / 127 : rawVel))
      : 0.72;

    const articulation =
      typeof rn.articulation === 'string' && VALID_ARTICULATIONS.has(rn.articulation as Articulation)
        ? (rn.articulation as Articulation)
        : undefined;

    normalizedNotes.push({
      id: typeof rn.id === 'string' && rn.id.length > 0 ? rn.id : `n-${i}`,
      hand,
      midi,
      tick,
      durationTicks,
      velocity,
      articulation,
      rollOffsetMs:
        rn.rollOffsetMs !== undefined && Number.isFinite(Number(rn.rollOffsetMs))
          ? Math.max(0, Math.min(200, Number(rn.rollOffsetMs)))
          : undefined,
      sustainRatio:
        rn.sustainRatio !== undefined && Number.isFinite(Number(rn.sustainRatio))
          ? Math.max(0.15, Math.min(2.5, Number(rn.sustainRatio)))
          : undefined,
      accidental:
        rn.accidental === 'sharp' || rn.accidental === 'flat' || rn.accidental === 'natural'
          ? rn.accidental
          : undefined,
      voice: rn.voice !== undefined ? Number(rn.voice) : undefined,
      tieToNext: Boolean(rn.tieToNext) || undefined,
      tieFromPrev: Boolean(rn.tieFromPrev) || undefined,
      slurStart: Boolean(rn.slurStart) || undefined,
      slurEnd: Boolean(rn.slurEnd) || undefined,
      grace: Boolean(rn.grace) || undefined,
      graceOrder:
        rn.graceOrder !== undefined && Number.isFinite(Number(rn.graceOrder))
          ? Math.max(0, Math.round(Number(rn.graceOrder)))
          : undefined,
    });

    if (errors.length >= 20) {
      errors.push('错误过多，已中止后续音符检查。');
      break;
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors, warnings };
  }

  const meta = rawMeta as Record<string, unknown>;
  const timing = rawTiming as Record<string, unknown>;
  const rawDiff = Number(meta.difficulty ?? 2);
  const difficulty = (Math.max(1, Math.min(5, Math.round(rawDiff))) || 2) as 1 | 2 | 3 | 4 | 5;

  const chart: TyPianistChart = {
    schemaVersion: '1.0',
    id:
      typeof obj.id === 'string' && obj.id.trim().length > 0
        ? obj.id.trim()
        : `ugc-${Date.now().toString(36)}`,
    metadata: {
      title: String(meta.title).trim(),
      subtitle: typeof meta.subtitle === 'string' ? meta.subtitle.trim() : undefined,
      composer:
        typeof meta.composer === 'string' && meta.composer.trim().length > 0
          ? meta.composer.trim()
          : 'Unknown',
      arranger: typeof meta.arranger === 'string' ? meta.arranger.trim() : undefined,
      difficulty,
      difficultyLabel:
        typeof meta.difficultyLabel === 'string' ? meta.difficultyLabel.trim() : undefined,
      tags: Array.isArray(meta.tags) ? meta.tags.map(String) : undefined,
      description: typeof meta.description === 'string' ? meta.description : undefined,
      createdAt:
        typeof meta.createdAt === 'string' ? meta.createdAt : new Date().toISOString(),
      source:
        meta.source === 'builtin' || meta.source === 'ugc' || meta.source === 'midi-import'
          ? meta.source
          : 'ugc',
    },
    timing: {
      ppq: Math.round(Number(timing.ppq)),
      tempoMap: (timing.tempoMap as Array<Record<string, unknown>>).map((t) => ({
        tick: Math.round(Number(t.tick)),
        bpm: Number(t.bpm),
        curve: t.curve === 'linear' ? 'linear' : 'step',
        label: typeof t.label === 'string' && t.label.trim().length > 0 ? t.label.trim() : undefined,
      })),
      timeSignatures:
        Array.isArray(timing.timeSignatures) && timing.timeSignatures.length > 0
          ? (timing.timeSignatures as Array<Record<string, unknown>>).map((ts) => ({
              tick: Math.max(0, Math.round(Number(ts.tick ?? 0))),
              numerator: Math.max(1, Math.min(16, Math.round(Number(ts.numerator ?? 4)))),
              denominator: [2, 4, 8, 16].includes(Number(ts.denominator))
                ? Number(ts.denominator)
                : 4,
            }))
          : [{ tick: 0, numerator: 4, denominator: 4 }],
      keySignatures:
        Array.isArray(timing.keySignatures) && timing.keySignatures.length > 0
          ? (timing.keySignatures as Array<Record<string, unknown>>).map((ks) => ({
              tick: Math.max(0, Math.round(Number(ks.tick ?? 0))),
              fifths: Math.max(-7, Math.min(7, Math.round(Number(ks.fifths ?? 0)))),
              mode: ks.mode === 'minor' ? 'minor' : 'major',
            }))
          : [{ tick: 0, fifths: 0, mode: 'major' }],
      countInBeats:
        timing.countInBeats !== undefined && Number.isFinite(Number(timing.countInBeats))
          ? Math.max(0, Math.min(8, Math.round(Number(timing.countInBeats))))
          : undefined,
    },
    sections: Array.isArray(obj.sections)
      ? (obj.sections as Array<Record<string, unknown>>).map((s) => ({
          tick: Math.max(0, Math.round(Number(s.tick ?? 0))),
          label: String(s.label ?? ''),
          name: String(s.name ?? ''),
        }))
      : undefined,
    dynamics: Array.isArray(obj.dynamics)
      ? (obj.dynamics as Array<Record<string, unknown>>).map((d) => ({
          tick: Math.max(0, Math.round(Number(d.tick ?? 0))),
          level: (['pp', 'p', 'mp', 'mf', 'f', 'ff', 'sfz'].includes(String(d.level))
            ? String(d.level)
            : 'mf') as 'pp' | 'p' | 'mp' | 'mf' | 'f' | 'ff' | 'sfz',
          hand: d.hand === 'left' || d.hand === 'right' ? d.hand : 'both',
        }))
      : undefined,
    pedals: Array.isArray(obj.pedals)
      ? (obj.pedals as Array<Record<string, unknown>>)
          .map((p) => ({
            tickStart: Math.max(0, Math.round(Number(p.tickStart ?? 0))),
            tickEnd: Math.max(0, Math.round(Number(p.tickEnd ?? 0))),
            showMarking: p.showMarking !== false,
          }))
          .filter((p) => p.tickEnd > p.tickStart)
      : undefined,
    notes: normalizedNotes,
  };

  return { valid: true, errors: [], warnings, chart };
}

export function serializeChartJson(chart: TyPianistChart): string {
  return JSON.stringify(chart, null, 2);
}
