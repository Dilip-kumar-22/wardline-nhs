import { Link } from 'react-router';

/** Four ways into the project: explore the views, demonstrate it, learn the method, take the data. */
export function StartHere() {
  const base = import.meta.env.BASE_URL;
  return (
    <section className="wl-section wl-start" aria-labelledby="ov-start">
      <h2 id="ov-start" className="wl-section-title">
        Where to go next
      </h2>
      <dl className="wl-start__routes">
        <div>
          <dt>Explore</dt>
          <dd>
            <Link to="/seasonal">Seasonal atlas</Link>, <Link to="/emergency">emergency demand since 2015</Link>, or <Link to="/evidence">trace a number to its source</Link>.
          </dd>
        </div>
        <div>
          <dt>Demonstrate</dt>
          <dd>
            <Link to="/present?route=5">Presentation mode</Link>, with routes of three, five or ten minutes.
          </dd>
        </div>
        <div>
          <dt>Learn</dt>
          <dd>
            <a href={`${base}handbook.html`}>The handbook</a>, one file that also works offline, or the <Link to="/methodology">methodology</Link>.
          </dd>
        </div>
        <div>
          <dt>Download</dt>
          <dd>
            Every figure exports CSV. Or take all published values as JSON:{' '}
            <a href={`${base}data/official/observations.json`} download="wardline-hospital-episodes.json">
              hospital episodes
            </a>
            ,{' '}
            <a href={`${base}data/ae/observations.json`} download="wardline-emergency-admissions.json">
              emergency admissions
            </a>
            .
          </dd>
        </div>
      </dl>
    </section>
  );
}
