/** The eight views (the six of docs/ARCHITECTURE.md A-F, the emergency-demand view of ADR-020 and the Methodology view). Pure data: used by the router, nav, breadcrumb, titles and tests. */

export type ViewId = 'overview' | 'seasonal' | 'patients' | 'pathways' | 'emergency' | 'evidence' | 'forecast' | 'methodology';
export type NavGroup = 'analysis' | 'evidence';

export interface ScopeItem {
  readonly term: string;
  readonly value: string;
}

export interface ViewDef {
  readonly id: ViewId;
  readonly path: string;
  /** Two-digit editorial index shown in the nav and the page eyebrow. */
  readonly index: string;
  readonly navLabel: string;
  readonly group: NavGroup;
  readonly eyebrow: string;
  readonly title: string;
  readonly lede: string;
  /** Planned scope (docs/ARCHITECTURE.md). Rendered as "Planned scope" until a dataset is loaded. */
  readonly scope: readonly ScopeItem[];
  /** Publication the view's data comes from; defaults to the HES annual publication. */
  readonly sourceUrl?: string;
}

export const VIEWS: readonly ViewDef[] = [
  {
    id: 'overview',
    path: '/',
    index: '01',
    navLabel: 'Overview',
    group: 'analysis',
    eyebrow: 'National activity',
    title: 'The rhythm of care.',
    lede: 'Understand the patterns behind healthcare demand in England, from published NHS hospital activity.',
    scope: [
      { term: 'Measure', value: 'FAE, finished admission episodes' },
      { term: 'Period', value: 'FY 2025-26 headline; months Apr 2025 – Mar 2026' },
      { term: 'Geography', value: 'England' },
    ],
  },
  {
    id: 'seasonal',
    path: '/seasonal',
    index: '02',
    navLabel: 'Seasonal atlas',
    group: 'analysis',
    eyebrow: 'Temporal analysis',
    title: 'Seasonal atlas.',
    lede: 'Compare the months of one year of hospital episodes, with and without month length, and see what a single year cannot show.',
    scope: [
      { term: 'Measure', value: 'FAE count and per-day rate' },
      { term: 'Period', value: 'Apr 2025 – Mar 2026, 12 months' },
      { term: 'Geography', value: 'England' },
    ],
  },
  {
    id: 'patients',
    path: '/patients',
    index: '03',
    navLabel: 'Patient trends',
    group: 'analysis',
    eyebrow: 'Published episode characteristics',
    title: 'Who receives care?',
    lede: 'Published annual NHS episode measures by age and sex. Counts are episodes, not people.',
    scope: [
      { term: 'Measure', value: 'FCE by age and sex; FAE by ethnicity and deprivation' },
      { term: 'Period', value: 'FY 2025-26' },
      { term: 'Geography', value: 'England' },
    ],
  },
  {
    id: 'pathways',
    path: '/pathways',
    index: '04',
    navLabel: 'Admission pathways',
    group: 'analysis',
    eyebrow: 'How care begins',
    title: 'How care begins.',
    lede: 'Elective, emergency and other finished admission episodes, each shown against the published total.',
    scope: [
      { term: 'Measure', value: 'FAE by admission method' },
      { term: 'Period', value: 'Annual 2016-17 to 2025-26; monthly Apr 2025 – Mar 2026' },
      { term: 'Geography', value: 'England' },
    ],
  },
  {
    id: 'emergency',
    path: '/emergency',
    index: '05',
    navLabel: 'Emergency demand',
    group: 'analysis',
    eyebrow: 'Multi-year monthly series',
    title: 'Emergency demand.',
    lede: 'Ten complete years of monthly emergency admissions, to see which months run high again and again. A separate collection from the hospital episode figures on the other pages.',
    scope: [
      { term: 'Measure', value: 'Emergency admissions (A&E collection), not HES episodes' },
      { term: 'Period', value: 'Reported months, June 2015 to October 2026' },
      { term: 'Geography', value: 'England' },
    ],
    sourceUrl: 'https://www.england.nhs.uk/statistics/statistical-work-areas/ae-waiting-times-and-activity/',
  },
  {
    id: 'evidence',
    path: '/evidence',
    index: '06',
    navLabel: 'Data & methods',
    group: 'evidence',
    eyebrow: 'Reproducibility',
    title: 'Evidence, not assumptions.',
    lede: 'Trace each figure to its publication, inspect the underlying data, and see how it was processed.',
    scope: [
      { term: 'Source', value: 'NHS England, Hospital Episode Statistics' },
      { term: 'Licence', value: 'Open Government Licence v3.0' },
      { term: 'Geography', value: 'England' },
    ],
  },
  {
    id: 'forecast',
    path: '/forecast',
    index: '07',
    navLabel: 'Forecast lab',
    group: 'evidence',
    eyebrow: 'Research enhancement',
    title: 'Forecast lab.',
    lede: 'Simple models against baselines, tested on months no model choice saw. One series supports it; the hospital episode series does not yet.',
    scope: [
      { term: 'Measures', value: 'HES FAE (not yet possible) and A&E emergency admissions (evaluated)' },
      { term: 'Horizon', value: '1–3 months' },
      { term: 'Geography', value: 'England' },
    ],
  },
  {
    id: 'methodology',
    path: '/methodology',
    index: '08',
    navLabel: 'Methodology',
    group: 'evidence',
    eyebrow: 'Explained',
    title: 'How the research works.',
    lede: 'Nine short explanations, from the problem statement to responsible use, each tied to the data actually loaded.',
    scope: [
      { term: 'Covers', value: 'Problem, data structure, pipeline, validation, method' },
      { term: 'Data', value: 'Read from the loaded bundle' },
      { term: 'Geography', value: 'England' },
    ],
  },
] as const;

export const NAV_GROUPS: readonly { readonly id: NavGroup; readonly label: string }[] = [
  { id: 'analysis', label: 'Analysis' },
  { id: 'evidence', label: 'Evidence' },
];

export function viewForPath(pathname: string): ViewDef | undefined {
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return VIEWS.find((v) => v.path === clean);
}

export const SITE_NAME = 'Wardline';

/** Official annual publication (SOURCES.md SRC-1). */
export const ANNUAL_PUBLICATION_URL =
  'https://digital.nhs.uk/data-and-information/publications/statistical/hospital-admitted-patient-care-activity/2025-26';
