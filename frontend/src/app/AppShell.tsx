import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { Outlet, useHref, useLocation } from 'react-router';
import { Brand } from '../components/Brand';
import { Icon } from '../components/Icon';
import { ModeBanner } from '../components/ModeBanner';
import { PrimaryNav } from '../components/PrimaryNav';
import { StatusChip } from '../components/StatusChip';
import { ThemeSwitcher } from '../components/ThemeSwitcher';
import { useDataMode } from './data-mode-context';
import { useSeries } from './series-context';
import { SITE_NAME, viewForPath } from './views';

/**
 * Global shell (docs/ARCHITECTURE.md "Information architecture"): skip link, banner + primary nav (sidebar on desktop,
 * disclosure menu at <=1024px; one DOM, so assistive tech never sees a duplicate nav), context strip with
 * breadcrumb, dataset status and theme, main landmark, footer with attribution and disclaimer.
 */
export function AppShell() {
  const { pathname, search } = useLocation();
  // the address of the current view, in either router mode
  const here = useHref({ pathname, search });
  const view = viewForPath(pathname);
  const hesMode = useDataMode();
  const series = useSeries().state;
  // The chip names the dataset the page shows: the emergency view reads the second bundle (ADR-020).
  const mode =
    view?.id === 'emergency'
      ? series.status === 'ready'
        ? 'official_series'
        : 'none'
      : view?.id === 'forecast' && series.status === 'ready' && hesMode === 'official_final'
        ? 'official_both'
        : hesMode;

  const mainRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const previousPath = useRef(pathname);
  const [menuOpen, setMenuOpen] = useState(false);

  // Title on every navigation; on a real navigation (not first paint) move focus to the new page's h1 so
  // keyboard and screen-reader users land at the top of the new content (docs/TESTING.md: route focus).
  useEffect(() => {
    document.title = view ? `${view.navLabel} · ${SITE_NAME}` : `Page not found · ${SITE_NAME}`;
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    mainRef.current?.querySelector<HTMLElement>('h1')?.focus();
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [pathname, view]);

  // Move to the content without changing the address: under hash routes (GitHub Pages) a `#main` link would replace the
  // route itself. A modified click still opens this same view elsewhere, because the link points at it.
  const skipToContent = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    mainRef.current?.focus();
    mainRef.current?.scrollIntoView();
  };

  const onRailKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape' && menuOpen) {
      setMenuOpen(false);
      menuButtonRef.current?.focus();
    }
  };

  return (
    <div className="wl-shell">
      <a className="wl-skip" href={here} onClick={skipToContent}>
        Skip to main content
      </a>

      <header className="wl-rail" data-open={menuOpen} onKeyDown={onRailKeyDown}>
        <div className="wl-rail__inner">
          <div className="wl-rail__bar">
            <Brand />
            <button
              ref={menuButtonRef}
              type="button"
              className="wl-menu-btn"
              aria-expanded={menuOpen}
              aria-controls="primary-nav"
              onClick={() => {
                setMenuOpen((open) => !open);
              }}
            >
              <Icon name={menuOpen ? 'close' : 'menu'} size={20} />
              <span>Menu</span>
            </button>
          </div>

          <PrimaryNav
            onNavigate={() => {
              setMenuOpen(false);
            }}
          />

          <p className="wl-rail__foot">
            Research edition
            <br />
            Educational research.
            <br />
            Not clinical software.
          </p>
        </div>
      </header>

      <div className="wl-main">
        <div className="wl-context">
          <nav className="wl-crumbs" aria-label="Breadcrumb">
            <ol>
              <li>Research</li>
              <li>{view?.id === 'emergency' ? 'Emergency admissions' : 'Hospital activity'}</li>
              <li>England</li>
              {view && <li aria-current="page">{view.navLabel}</li>}
            </ol>
          </nav>
          <div className="wl-context__tools">
            <StatusChip mode={mode} />
            <ThemeSwitcher />
          </div>
        </div>

        <ModeBanner mode={mode} />

        <main id="main" ref={mainRef} className="wl-page" tabIndex={-1}>
          <Outlet />
        </main>

        <footer className="wl-footer">
          <p>
            Wardline is an independent educational project and is not endorsed by NHS England. It uses
            published aggregate statistics; it is not clinical software, and counts are episodes or admissions, not unique patients.
          </p>
          <p>
            Contains public sector information licensed under the{' '}
            <a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/" target="_blank" rel="noopener noreferrer">
              Open Government Licence v3.0
            </a>
            . Sources: Hospital Episode Statistics, and A&E attendances and emergency admissions, NHS England.
          </p>
        </footer>
      </div>
    </div>
  );
}
