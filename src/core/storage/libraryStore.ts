import type { TyPianistChart } from '../chart/types';
import { validateChartJson } from '../chart/validator';
import type { GameSettings } from '../game/types';
import { DEFAULT_GAME_SETTINGS } from '../game/types';

const UGC_STORAGE_KEY = 'typianist.ugc.charts.v1';
const SETTINGS_STORAGE_KEY = 'typianist.settings.v1';
const SCORES_STORAGE_KEY = 'typianist.bestScores.v1';
const ONBOARDING_STORAGE_KEY = 'typianist.onboarding.completed.v1';

export function loadOnboardingCompleted(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveOnboardingCompleted(completed: boolean): void {
  try {
    if (completed) localStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
    else localStorage.removeItem(ONBOARDING_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export interface BestScoreRecord {
  score: number;
  accuracy: number;
  grade: string;
  maxCombo: number;
  isFullCombo: boolean;
  isAllPerfect: boolean;
  achievedAt: string;
}

export function loadUgcCharts(): TyPianistChart[] {
  try {
    const raw = localStorage.getItem(UGC_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: TyPianistChart[] = [];
    for (const item of parsed) {
      const check = validateChartJson(item);
      if (check.valid && check.chart) {
        valid.push(check.chart);
      }
    }
    return valid;
  } catch {
    return [];
  }
}

export function saveUgcCharts(charts: TyPianistChart[]): boolean {
  try {
    localStorage.setItem(UGC_STORAGE_KEY, JSON.stringify(charts));
    return true;
  } catch {
    return false;
  }
}

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_GAME_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return { ...DEFAULT_GAME_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_GAME_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota errors
  }
}

export function loadBestScores(): Record<string, BestScoreRecord> {
  try {
    const raw = localStorage.getItem(SCORES_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, BestScoreRecord>;
  } catch {
    return {};
  }
}

export function saveBestScore(chartId: string, record: BestScoreRecord): Record<string, BestScoreRecord> {
  const all = loadBestScores();
  const prev = all[chartId];
  if (!prev || record.score > prev.score || (record.score === prev.score && record.accuracy > prev.accuracy)) {
    all[chartId] = record;
    try {
      localStorage.setItem(SCORES_STORAGE_KEY, JSON.stringify(all));
    } catch {
      // ignore
    }
  }
  return all;
}
