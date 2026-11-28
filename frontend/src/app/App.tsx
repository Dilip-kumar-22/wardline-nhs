import { Route, Routes } from 'react-router';
import { NotFoundPage } from '../features/NotFoundPage';
import { PresentationPage } from '../features/present/PresentationPage';
import { ViewPage } from '../features/ViewPage';
import { AppShell } from './AppShell';
import { VIEWS } from './views';

/** Route table: one route per view (docs/ARCHITECTURE.md), all inside the shell. Unknown paths get a real not-found page. */
export function App() {
  return (
    <Routes>
      {/* Presentation mode is full-screen and sits outside the application shell. */}
      <Route path="/present" element={<PresentationPage />} />
      <Route element={<AppShell />}>
        {VIEWS.map((view) =>
          view.path === '/' ? (
            <Route key={view.id} index element={<ViewPage id={view.id} />} />
          ) : (
            <Route key={view.id} path={view.path} element={<ViewPage id={view.id} />} />
          ),
        )}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
