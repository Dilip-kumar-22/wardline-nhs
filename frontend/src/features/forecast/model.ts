/** Selectors over the forecast evaluation. Nothing here fits or scores a model: the pipeline did. */
import type { SeriesBundle, SeriesForecast } from '../../data/series';

export interface ForecastSummary {
  holdoutMonths: number;
  selectedMae: number;
  seasonalNaiveMae: number;
  selectedWape: number;
  seasonalNaiveWape: number;
  selectedBeatsSeasonalNaive: boolean;
}

export function forecastSummary(f: SeriesForecast): ForecastSummary {
  const selected = f.scores[f.selected]?.holdout.pooled;
  const naive = f.scores.M1?.holdout.pooled;
  if (!selected || !naive) throw new Error('the evaluation lacks holdout scores for the selected model or the baseline');
  const targets = new Set(f.forecasts.filter((r) => r.split === 'holdout').map((r) => r.target));
  return {
    holdoutMonths: targets.size,
    selectedMae: selected.mae,
    seasonalNaiveMae: naive.mae,
    selectedWape: selected.wape_pct,
    seasonalNaiveWape: naive.wape_pct,
    selectedBeatsSeasonalNaive: f.selected !== 'M1' && selected.mae < naive.mae,
  };
}

export interface HoldoutPoint {
  target: string;
  actual: number;
  selected: number;
  seasonalNaive: number;
}

export function holdoutPath(f: SeriesForecast, horizon: number): HoldoutPoint[] {
  const pick = (model: string) => f.forecasts.filter((r) => r.split === 'holdout' && r.horizon === horizon && r.model === model);
  const naive = new Map(pick('M1').map((r) => [r.target, r.forecast]));
  return pick(f.selected).map((r) => {
    const sn = naive.get(r.target);
    if (sn === undefined) throw new Error(`no seasonal naive forecast for ${r.target}`);
    return { target: r.target, actual: r.actual, selected: r.forecast, seasonalNaive: sn };
  });
}

function addMonths(period: string, n: number): string {
  const [y, m] = period.split('-').map(Number) as [number, number];
  const index = y * 12 + (m - 1) + n;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

function monthsBetween(from: string, to: string): number {
  const [a, b] = [from, to].map((p) => {
    const [y, m] = p.split('-').map(Number) as [number, number];
    return y * 12 + m;
  }) as [number, number];
  return b - a + 1;
}

/** The four spans of the evaluation, in order: history, development targets, holdout targets, forward months. */
export function splitMonths(bundle: SeriesBundle): { id: string; label: string; from: string; to: string; months: number }[] {
  const f = bundle.forecast;
  const devTargets = f.forecasts.filter((r) => r.split === 'development').map((r) => r.target).sort();
  const holdTargets = f.forecasts.filter((r) => r.split === 'holdout').map((r) => r.target).sort();
  const devFrom = devTargets[0] ?? f.development.origins[0];
  const devTo = devTargets[devTargets.length - 1] ?? devFrom;
  const holdFrom = holdTargets[0] ?? f.holdout.origins[0];
  const holdTo = holdTargets[holdTargets.length - 1] ?? holdFrom;
  const forward = f.forward.values.map((v) => v.target).sort();
  const parts = [
    { id: 'history', label: 'History', from: bundle.manifest.coverage.from, to: addMonths(devFrom, -1) },
    { id: 'development', label: 'Development', from: devFrom, to: devTo },
    { id: 'holdout', label: 'Holdout', from: holdFrom, to: holdTo },
    { id: 'forward', label: 'Forward', from: forward[0] ?? holdTo, to: forward[forward.length - 1] ?? holdTo },
  ];
  return parts.map((p) => ({ ...p, months: monthsBetween(p.from, p.to) }));
}
