import { Link, NavLink } from 'react-router';
import { NAV_GROUPS, VIEWS } from '../app/views';

/** The six views in two labelled groups. Active state comes from NavLink's aria-current="page". */
export function PrimaryNav({ onNavigate }: { onNavigate: () => void }) {
  return (
    <nav id="primary-nav" className="wl-nav" aria-label="Primary">
      {NAV_GROUPS.map((group) => (
        <div key={group.id} className="wl-nav__group">
          <h2 className="wl-nav__label">{group.label}</h2>
          <ul>
            {VIEWS.filter((v) => v.group === group.id).map((v) => (
              <li key={v.id}>
                <NavLink to={v.path} end={v.path === '/'} className="wl-nav__link" onClick={onNavigate}>
                  <span className="wl-nav__idx num" aria-hidden="true">
                    {v.index}
                  </span>
                  <span>{v.navLabel}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <div className="wl-nav__group">
        <h2 className="wl-nav__label">Present</h2>
        <ul>
          <li>
            <Link to="/present" className="wl-nav__link" onClick={onNavigate}>
              <span className="wl-nav__idx num" aria-hidden="true">
                ▶
              </span>
              <span>Presentation mode</span>
            </Link>
          </li>
        </ul>
      </div>
    </nav>
  );
}
