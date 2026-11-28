import { useMemo, useState } from 'react';
import { ButterflyChart, type ButterflyRow } from '../../charts/ButterflyChart';
import { ChartCard } from '../../charts/ChartCard';
import { RankedBars, type RankedBar } from '../../charts/RankedBars';
import { DataGate } from '../../components/DataGate';
import { SegmentedControl } from '../../components/SegmentedControl';
import type { Dataset } from '../../data/dataset';
import { fmtInt, fmtPercent, fyStamp, MISSING } from '../../lib/format';
import { ageSexRows, ethnicityItems, imdItems, type AgeSexRow, type RankedItem } from '../models';

const BASIS_OPTIONS = [
  { value: 'count', label: 'Episodes' },
  { value: 'rate', label: 'Per 100,000 population' },
] as const;
type Basis = (typeof BASIS_OPTIONS)[number]['value'];

const bandLabel = (band: string): string => (band === 'unknown' ? 'Unknown' : band);

export function PatientsPage() {
  return <DataGate>{(dataset) => <PatientsBody ds={dataset} />}</DataGate>;
}

function PatientsBody({ ds }: { ds: Dataset }) {
  const fy = ds.fiscalYear;
  const stamp = fyStamp(fy);
  const fce = useMemo(() => ageSexRows(ds, 'ST2', 'FCE'), [ds]);
  const cc = useMemo(() => ageSexRows(ds, 'ST7', 'CC_RECORDS'), [ds]);
  const ethnicity = useMemo(() => ethnicityItems(ds), [ds]);
  const imd = useMemo(() => imdItems(ds), [ds]);
  const [ethBasis, setEthBasis] = useState<Basis>('count');
  const [imdBasis, setImdBasis] = useState<Basis>('count');

  const source = `NHS England, Hospital Admitted Patient Care Activity ${stamp}`;
  const shareOf = (measure: string, dimension: string, categories: Readonly<Record<string, string>>): number | null =>
    ds.findDerived({ kind: 'share', measure, dimension, period: fy, categories })[0]?.value ?? null;
  const gapOf = (kind: 'not_in_table' | 'not_allocated', dimension: string, measure?: string) =>
    ds.findDerived({ kind, dimension, period: fy, ...(measure ? { measure } : {}) }).find((d) => d.value !== null);

  const butterfly = (rows: readonly AgeSexRow[], measure: 'FCE' | 'CC_RECORDS'): ButterflyRow[] =>
    rows.map((r) => ({
      label: bandLabel(r.band),
      left: r.male,
      right: r.female,
      total: r.total,
      share: shareOf(measure, 'age_by_sex', { age_band: r.band, basis: 'table_total', sex: 'total' }),
      ...(r.band === 'unknown' ? { detached: true } : {}),
    }));

  const fceGap = gapOf('not_in_table', 'age_by_sex', 'FCE');
  const ccGap = gapOf('not_in_table', 'age_by_sex', 'CC_RECORDS');
  const imdGap = gapOf('not_allocated', 'imd_decile');

  const ranked = (items: readonly RankedItem[], basis: Basis, dimension: 'ethnicity' | 'imd_decile'): RankedBar[] =>
    items.map((i) => {
      const share = shareOf('FAE', dimension, { [dimension]: i.key });
      const value = basis === 'count' ? i.value : i.rate;
      return {
        key: i.key,
        label: i.label,
        value,
        valueText: value === null ? MISSING : basis === 'count' ? fmtInt(value) : fmtInt(value),
        note:
          basis === 'count'
            ? [share === null ? null : `${fmtPercent(share)} of all FAEs`, i.rate === null ? 'no published rate' : `${fmtInt(i.rate)} per 100,000`].filter(Boolean).join(' · ')
            : [i.value === null ? null : `${fmtInt(i.value)} FAEs`, i.population === null ? 'no published population' : `population ${fmtInt(i.population)}`].filter(Boolean).join(' · '),
      };
    });

  const ethSorted = [...ethnicity].sort((a, b) => (a.key === 'unknown' ? 1 : b.key === 'unknown' ? -1 : (b.value ?? 0) - (a.value ?? 0)));

  const table = (items: readonly RankedItem[]) => ({
    columns: ['Group', 'FAE', 'Published rate per 100,000', 'ONS population'],
    rows: items.map((i) => [i.label, i.value, i.rate, i.population]),
    render: (v: string | number | null) => (v === null ? MISSING : typeof v === 'string' ? v : fmtInt(v)),
  });
  const exportOf = (items: readonly RankedItem[]) => ({
    header: ['group', 'fae', 'rate_per_100000', 'ons_population', 'observation_id'],
    rows: items.map((i) => [i.label, i.value, i.rate, i.population, i.id]),
  });

  return (
    <>
      <section className="wl-note wl-note--lead" aria-labelledby="pa-scope">
        <h2 id="pa-scope" className="wl-section-title">
          Read this first
        </h2>
        <p>
          Every figure here counts <strong>episodes, not people</strong>: one person can contribute several. Age and sex are published for finished consultant episodes (FCE); ethnicity and deprivation are published for finished admission episodes (FAE). These are different measures and are never added together. Groups differ in size and age structure, so the published rates are not age-standardised and do not show that one group is treated differently.
        </p>
      </section>

      <section className="wl-section" aria-labelledby="pa-age">
        <h2 id="pa-age" className="wl-section-title">
          Age and sex
        </h2>
        <ChartCard
          figure="FIG 06"
          title="Consultant episodes by age and sex"
          question="How are finished consultant episodes spread across age bands, for males and for females?"
          source={`${source} · Summary table 2 · FY ${fy}`}
          explainer={{
            data: `FCE in England in ${fy} by age band, in the published Male and Female columns. Unknown age is shown separately.`,
            encoding: 'Bar length from a shared zero on both sides is the count of episodes. The tooltip adds the band\'s share of the table total.',
            conclude: ['Which age bands carry the most consultant episodes, for each sex.'],
            cannot: ['How many people are in each band, or per-person rates: no population denominator is used here.', `Anything about the ${fceGap?.value == null ? 'episodes' : fmtInt(fceGap.value)} FCEs missing from the Male and Female columns.`],
            limits: ['FCE counts every consultant episode, so one admission can appear more than once.', 'Sex is shown as published, in two columns that add to less than the headline total; the source does not say why.'],
          }}
          table={{
            caption: `FCE by age band and sex, ${fy}`,
            columns: ['Age band', 'Male', 'Female', 'Table total'],
            rows: fce.map((r) => [bandLabel(r.band), r.male, r.female, r.total]),
            render: (v) => (v === null ? MISSING : typeof v === 'string' ? v : fmtInt(v)),
          }}
          exportSpec={{
            filename: `wardline-fce-age-sex-${fy}.csv`,
            header: ['age_band', 'male', 'female', 'table_total', 'male_id', 'female_id'],
            rows: fce.map((r) => [r.band, r.male, r.female, r.total, r.ids.male, r.ids.female]),
            meta: [['measure', 'FCE (finished consultant episodes), England'], ['period', `Fiscal year ${fy}`], ['source', source], ['table', 'Summary table 2']],
          }}
        >
          <ButterflyChart rows={butterfly(fce, 'FCE')} leftLabel="Male" rightLabel="Female" unit="FCEs" title="Finished consultant episodes by age band, males left and females right" />
        </ChartCard>
        {fceGap?.value != null && (
          <p className="wl-lede-note">
            <strong>{fmtInt(fceGap.value)} FCEs</strong> are in the published headline total but in neither the Male nor the Female column. The source does not say why, so they are reported here rather than assigned to any group.
          </p>
        )}

        <ChartCard
          figure="FIG 07"
          title="Adult critical-care records by age and sex"
          question="How are adult critical-care records spread across age bands?"
          source={`${source} · Summary table 7 · FY ${fy}`}
          explainer={{
            data: `Critical-care records (a different measure from FCE and FAE) by age band and sex, ${fy}. Average length of stay is published separately and is not shown here.`,
            encoding: 'Bar length from a shared zero on both sides is the number of records.',
            conclude: ['Which age bands account for most critical-care records.'],
            cannot: ['Compare these counts with FCE or FAE counts: they are different units.', `Account for the ${ccGap?.value == null ? 'records' : fmtInt(ccGap.value)} records outside the Male and Female columns.`],
            limits: ['Records are not patients; one patient can have more than one record.'],
          }}
          table={{
            caption: `Critical-care records by age band and sex, ${fy}`,
            columns: ['Age band', 'Male', 'Female', 'Table total'],
            rows: cc.map((r) => [bandLabel(r.band), r.male, r.female, r.total]),
            render: (v) => (v === null ? MISSING : typeof v === 'string' ? v : fmtInt(v)),
          }}
          exportSpec={{
            filename: `wardline-critical-care-age-sex-${fy}.csv`,
            header: ['age_band', 'male', 'female', 'table_total', 'male_id', 'female_id'],
            rows: cc.map((r) => [r.band, r.male, r.female, r.total, r.ids.male, r.ids.female]),
            meta: [['measure', 'CC_RECORDS (adult critical-care records), England'], ['period', `Fiscal year ${fy}`], ['source', source], ['table', 'Summary table 7']],
          }}
        >
          <ButterflyChart rows={butterfly(cc, 'CC_RECORDS')} leftLabel="Male" rightLabel="Female" unit="critical-care records" title="Adult critical-care records by age band, males left and females right" />
        </ChartCard>
        {ccGap?.value != null && (
          <p className="wl-lede-note">
            <strong>{fmtInt(ccGap.value)} records</strong> are in the headline total but in neither the Male nor the Female column; the source does not state the cause.
          </p>
        )}
      </section>

      <section className="wl-section" aria-labelledby="pa-eth">
        <h2 id="pa-eth" className="wl-section-title">
          Ethnicity
        </h2>
        <ChartCard
          figure="FIG 08"
          title="Admission episodes by ethnic group"
          question="How do admission episodes and the published rates differ between ethnic groups?"
          source={`${source} · Summary table 4 · FY ${fy}`}
          controls={<SegmentedControl legend="Show" options={BASIS_OPTIONS} value={ethBasis} onChange={setEthBasis} />}
          explainer={{
            data: `FAE by ethnic group in ${fy}, with the published rate per 100,000 of the ONS population for the group.`,
            encoding: 'Bar length from zero is the selected measure; the longest bar sets the scale. A dashed empty track means the source publishes no value (not zero).',
            conclude: ['The size of each group\'s FAE count and its published unadjusted rate.'],
            cannot: ['That differences in rate reflect differences in need, access or treatment: age structure and other factors are not adjusted for.', 'Anything about the Unknown group\'s rate: no population is published for it.'],
            limits: ['Rates are as published by NHS England and reproduced exactly; they are not age-standardised.'],
          }}
          table={{ caption: `FAE and published rate by ethnic group, ${fy}`, ...table(ethSorted) }}
          exportSpec={{ filename: `wardline-fae-ethnicity-${fy}.csv`, ...exportOf(ethSorted), meta: [['measure', 'FAE and published rate per 100,000'], ['period', `Fiscal year ${fy}`], ['source', source], ['table', 'Summary table 4']] }}
        >
          <RankedBars label="Admission episodes by ethnic group" items={ranked(ethSorted, ethBasis, 'ethnicity')} />
        </ChartCard>
      </section>

      <section className="wl-section" aria-labelledby="pa-imd">
        <h2 id="pa-imd" className="wl-section-title">
          Deprivation
        </h2>
        <ChartCard
          figure="FIG 09"
          title="Admission episodes by deprivation decile"
          question="How do admission episodes and the published rates vary across the Index of Multiple Deprivation?"
          source={`${source} · Summary table 4 · FY ${fy}`}
          controls={<SegmentedControl legend="Show" options={BASIS_OPTIONS} value={imdBasis} onChange={setImdBasis} />}
          explainer={{
            data: `FAE by IMD decile of the patient's area in ${fy} (decile 1 is the most deprived tenth), with the published rate per 100,000 of the ONS population.`,
            encoding: 'Bar length from zero is the selected measure, in decile order. The longest bar sets the scale.',
            conclude: ['How the published count and unadjusted rate change from the most to the least deprived decile.'],
            cannot: [`Say anything about the ${imdGap?.value == null ? 'episodes' : fmtInt(imdGap.value)} FAEs not allocated to a decile: the source does not say why.`, 'Show cause: deprivation, age and health need are intertwined and not adjusted for here.'],
            limits: ['Rates are as published and not age-standardised.'],
          }}
          table={{ caption: `FAE and published rate by IMD decile, ${fy}`, ...table(imd) }}
          exportSpec={{ filename: `wardline-fae-imd-${fy}.csv`, ...exportOf(imd), meta: [['measure', 'FAE and published rate per 100,000'], ['period', `Fiscal year ${fy}`], ['source', source], ['table', 'Summary table 4']] }}
        >
          <RankedBars label="Admission episodes by deprivation decile" items={ranked(imd, imdBasis, 'imd_decile')} />
        </ChartCard>
        {imdGap?.value != null && (
          <p className="wl-lede-note">
            <strong>{fmtInt(imdGap.value)} FAEs</strong> are not allocated to any decile in the table. The source does not state why, so they are listed here and not spread across the deciles.
          </p>
        )}
      </section>
    </>
  );
}
