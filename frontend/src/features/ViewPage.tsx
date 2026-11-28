import type { ComponentType } from 'react';
import { VIEWS, type ViewId } from '../app/views';
import { PageHeader } from '../components/PageHeader';
import { EmergencyPage } from './emergency/EmergencyPage';
import { EvidencePage } from './evidence/EvidencePage';
import { ForecastPage } from './forecast/ForecastPage';
import { MethodologyPage } from './methodology/MethodologyPage';
import { OverviewPage } from './overview/OverviewPage';
import { PathwaysPage } from './pathways/PathwaysPage';
import { PatientsPage } from './patients/PatientsPage';
import { SeasonalPage } from './seasonal/SeasonalPage';

/** Every view renders from a verified data bundle through DataGate or SeriesGate; none ships numbers of its own. */
const PAGES: Record<ViewId, ComponentType> = {
  overview: OverviewPage,
  seasonal: SeasonalPage,
  patients: PatientsPage,
  pathways: PathwaysPage,
  emergency: EmergencyPage,
  evidence: EvidencePage,
  forecast: ForecastPage,
  methodology: MethodologyPage,
};

export function ViewPage({ id }: { id: ViewId }) {
  const view = VIEWS.find((v) => v.id === id);
  if (!view) return null;
  const Page = PAGES[id];
  return (
    <>
      <PageHeader view={view} />
      <Page />
    </>
  );
}
