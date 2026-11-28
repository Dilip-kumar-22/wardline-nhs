import { ExternalLink } from '../../components/ExternalLink';
import { SeriesGate } from '../../components/SeriesGate';
import { fmtInt, monthYear } from '../../lib/format';

/** Provenance of the second bundle (ADR-020): what the file is, its fingerprint, its checks and its limits. */
export function SeriesRegister() {
  return (
    <section className="wl-section" aria-labelledby="ev-series">
      <h2 id="ev-series" className="wl-section-title">
        Second series: monthly emergency admissions
      </h2>
      <SeriesGate>
        {({ manifest, validation, observations }) => (
          <>
            <p className="wl-lede-note">A different collection from Hospital Episode Statistics, kept in its own bundle with its own checks. Used by Emergency demand and the Forecast lab only.</p>
            <dl className="wl-facts">
              <div>
                <dt>Publication</dt>
                <dd>
                  <ExternalLink href={manifest.source.publication_url}>{manifest.source.publication_title}</ExternalLink>
                </dd>
              </div>
              <div>
                <dt>Published</dt>
                <dd>{manifest.source.release_date}</dd>
              </div>
              <div>
                <dt>File</dt>
                <dd>{`${manifest.source.filename} (${fmtInt(manifest.source.bytes)} bytes)`}</dd>
              </div>
              <div>
                <dt>SHA-256</dt>
                <dd>
                  <code>{manifest.source.sha256}</code>
                </dd>
              </div>
              <div>
                <dt>Licence</dt>
                <dd>
                  <ExternalLink href={manifest.source.licence_url}>{manifest.source.licence}</ExternalLink>
                </dd>
              </div>
              <div>
                <dt>Retrieved</dt>
                <dd>{manifest.source.accessed_utc}</dd>
              </div>
              <div>
                <dt>Coverage used</dt>
                <dd>{`${monthYear(manifest.coverage.from)} to ${monthYear(manifest.coverage.to)}, ${manifest.coverage.months} months; ${manifest.coverage.estimated_months_excluded} earlier workbook months excluded`}</dd>
              </div>
              <div>
                <dt>Published values</dt>
                <dd>{`${fmtInt(observations.length)} monthly observations across six admission routes`}</dd>
              </div>
            </dl>
            <ul className="wl-bullets">
              {validation.assertions.map((a) => (
                <li key={a.id}>
                  <strong>{a.status === 'holds' ? 'Holds' : 'Fails'}:</strong> {a.detail}
                </li>
              ))}
            </ul>
          </>
        )}
      </SeriesGate>
    </section>
  );
}
