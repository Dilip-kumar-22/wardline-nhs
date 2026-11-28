import { Link } from 'react-router';
import { SeriesGate } from '../../components/SeriesGate';
import type { SeriesBundle } from '../../data/series';
import { monthYear } from '../../lib/format';
import { forecastSummary } from '../forecast/model';
import { findings, monthName } from './model';

/** One sentence from the second series, always saying it is a different measure, linking to where it is shown. */
export function seasonalSentence(bundle: SeriesBundle): string {
  const f = findings(bundle.analysis);
  const above = f.always.above.map(monthName).join(', ');
  const below = f.always.below.map(monthName).join(', ');
  const parts = [above ? `${above} ran above the moving-average trend in all ${f.years}` : '', below ? `${below} below it in all ${f.years}` : ''].filter(Boolean);
  return `Emergency admissions, a different measure, ${monthYear(bundle.manifest.coverage.from)} onwards: ${parts.length ? `${parts.join(' and ')} years untouched by the pandemic window` : 'no month was above or below the trend every year'}.`;
}

export function forecastSentence(bundle: SeriesBundle): string {
  const s = forecastSummary(bundle.forecast);
  const name = bundle.forecast.candidates.find((c) => c.id === bundle.forecast.selected)?.name ?? bundle.forecast.selected;
  return `On the emergency-admissions series the design has been run: ${name} was chosen on development months and ${s.selectedBeatsSeasonalNaive ? 'beat' : 'did not beat'} the seasonal naive baseline on the final ${s.holdoutMonths} months.`;
}

export function SeriesNote({ kind }: { kind: 'seasonal' | 'forecast' }) {
  return (
    <SeriesGate>
      {(bundle) => (
        <p className="wl-lede-note">
          {kind === 'seasonal' ? seasonalSentence(bundle) : forecastSentence(bundle)}{' '}
          <Link to={kind === 'seasonal' ? '/emergency' : '/forecast'}>{kind === 'seasonal' ? 'See Emergency demand' : 'See the Forecast lab'}</Link>.
        </p>
      )}
    </SeriesGate>
  );
}
