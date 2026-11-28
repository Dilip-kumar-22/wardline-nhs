/**
 * Dataset mode (ADR-002): every dataset, chart, table and export carries one of these four modes end to end.
 * 'none' is the honest state of a build with no verified bundle loaded; the app never falls back silently.
 */
export type DatasetMode = 'official_final' | 'official_provisional' | 'official_series' | 'official_both' | 'user_imported' | 'fixture';
export type DataModeState = DatasetMode | 'none';

export type ModeTone = 'neutral' | 'official' | 'caution';

export interface ModeDescriptor {
  /** Short badge text. */
  readonly label: string;
  /** Visual weight: never colour-only; the chip also carries a distinct shape and the words. */
  readonly tone: ModeTone;
  /** One sentence for the page-level banner (null = no banner). */
  readonly banner: string | null;
}

export const MODES: Readonly<Record<DataModeState, ModeDescriptor>> = {
  none: {
    label: 'No dataset loaded',
    tone: 'neutral',
    banner: null,
  },
  official_final: {
    label: 'Official · annual release',
    tone: 'official',
    banner: null,
  },
  official_series: {
    label: 'Official · monthly A&E series',
    tone: 'official',
    banner: null,
  },
  official_both: {
    label: 'Official · two releases',
    tone: 'official',
    banner: null,
  },
  official_provisional: {
    label: 'Official · provisional',
    tone: 'caution',
    banner:
      'Provisional NHS England release. Figures are estimates that may be revised in later releases; compare only within one snapshot.',
  },
  user_imported: {
    label: 'Imported · unverified',
    tone: 'caution',
    banner:
      'Data you imported from a local file. It stays in this browser tab, its source is not verified, and it is not NHS statistics until you verify it independently.',
  },
  fixture: {
    label: 'Fixture · synthetic',
    tone: 'caution',
    banner:
      'Synthetic fixture data for testing the interface. These are not NHS observations and must not be quoted as findings.',
  },
};
