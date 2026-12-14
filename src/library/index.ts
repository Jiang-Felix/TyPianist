import type { TyPianistChart } from '../core/chart/types';
import { HUNGARIAN_RHAPSODY_2_CHART } from './songs/hungarianRhapsody2';
import { MELODY_OF_THE_NIGHT_5_CHART } from './songs/melodyOfTheNight5';
import { MOONLIGHT_SONATA_3_CHART } from './songs/moonlightSonata3';
import { SUMMER_HISAISHI_CHART } from './songs/summerHisaishi';
import { TWINKLE_STAR_CHART } from './songs/twinkleStar';

export const BUILTIN_CHARTS: TyPianistChart[] = [
  TWINKLE_STAR_CHART,
  MELODY_OF_THE_NIGHT_5_CHART,
  SUMMER_HISAISHI_CHART,
  MOONLIGHT_SONATA_3_CHART,
  HUNGARIAN_RHAPSODY_2_CHART,
];

export function getDefaultChart(): TyPianistChart {
  return TWINKLE_STAR_CHART;
}
