import { useDataMode } from '../app/data-mode-context';
import type { ViewDef } from '../app/views';
import { ANNUAL_PUBLICATION_URL } from '../app/views';
import { ExternalLink } from './ExternalLink';

/**
 * Every view opens the same way (docs/ARCHITECTURE.md): index + eyebrow, one headline, a plain-language lede, and a
 * scope block carrying the measure, period and source. With no dataset loaded the scope is labelled "planned".
 */
export function PageHeader({ view }: { view: ViewDef }) {
  const mode = useDataMode();
  const loaded = mode !== 'none' || view.sourceUrl !== undefined;
  return (
    <header className="wl-page-header">
      <div className="wl-page-header__text">
        <p className="wl-eyebrow">
          <span className="num">{view.index}</span> / {view.eyebrow}
        </p>
        <h1 tabIndex={-1}>{view.title}</h1>
        <p className="wl-lede">{view.lede}</p>
      </div>
      <aside className="wl-scope" aria-label="Scope and source">
        <p className="wl-scope__caption">{loaded ? 'Scope' : 'Planned scope'}</p>
        <dl>
          {view.scope.map((item) => (
            <div key={item.term} className="wl-scope__row">
              <dt>{item.term}</dt>
              <dd>{item.value}</dd>
            </div>
          ))}
        </dl>
        <p className="wl-scope__source">
          <ExternalLink href={view.sourceUrl ?? ANNUAL_PUBLICATION_URL}>NHS England publication</ExternalLink>
        </p>
      </aside>
    </header>
  );
}
