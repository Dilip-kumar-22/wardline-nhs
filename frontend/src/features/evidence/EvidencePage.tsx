import { useMemo } from 'react';
import { DataGate } from '../../components/DataGate';
import { ExternalLink } from '../../components/ExternalLink';
import type { Dataset } from '../../data/dataset';
import { fmtInt } from '../../lib/format';
import { DataInspector } from './DataInspector';
import { SeriesRegister } from './SeriesRegister';
import { PipelineFlow } from './PipelineFlow';

const STATUS_WORD = { pass: 'Holds', documented_gap: 'Documented source gap', fail: 'FAILED' } as const;

export function EvidencePage() {
  return <DataGate>{(dataset) => <EvidenceBody ds={dataset} />}</DataGate>;
}

function EvidenceBody({ ds }: { ds: Dataset }) {
  const { manifest, validation, definitions } = ds;
  const src = manifest.source;
  const gaps = useMemo(() => validation.assertions.filter((a) => a.status !== 'pass'), [validation]);
  const holds = useMemo(() => validation.assertions.filter((a) => a.status === 'pass'), [validation]);
  const failed = validation.summary.unexpected_failures;

  return (
    <>
      <section className="wl-section" aria-labelledby="ev-flow">
        <h2 id="ev-flow" className="wl-section-title">
          How a figure gets here
        </h2>
        <PipelineFlow ds={ds} />
      </section>

      <section className="wl-section" aria-labelledby="ev-source">
        <h2 id="ev-source" className="wl-section-title">
          Source register
        </h2>
        <dl className="wl-facts">
          <div>
            <dt>Publication</dt>
            <dd>{src.publication_title}</dd>
          </div>
          <div>
            <dt>Released</dt>
            <dd>{src.release_date}</dd>
          </div>
          <div>
            <dt>File</dt>
            <dd>
              {src.filename} ({fmtInt(src.bytes)} bytes)
            </dd>
          </div>
          <div>
            <dt>SHA-256</dt>
            <dd>
              <code>{src.sha256}</code>
            </dd>
          </div>
          <div>
            <dt>Licence</dt>
            <dd>
              <ExternalLink href={src.licence_url}>{src.licence}</ExternalLink>
            </dd>
          </div>
          <div>
            <dt>Geography</dt>
            <dd>{src.geography ?? 'Not stated'}</dd>
          </div>
          <div>
            <dt>Retrieved</dt>
            <dd>{src.accessed_utc ?? 'Not recorded'}</dd>
          </div>
          <div>
            <dt>Bundle built</dt>
            <dd>
              {manifest.generated_at} by parser {manifest.parser_version}
            </dd>
          </div>
          <div>
            <dt>Release status</dt>
            <dd>
              {manifest.release_status_verified ? 'Verified' : 'Not verified'}: {manifest.release_status_note}
            </dd>
          </div>
        </dl>
        <p className="wl-lede-note">
          Wardline reads the workbook itself and stores the file&apos;s hash; the data pipeline re-checks that hash before every data build. Separately, your browser checks each data file against the manifest&apos;s hash before anything is drawn.
        </p>
      </section>

      <SeriesRegister />

      <section className="wl-section" aria-labelledby="ev-valid">
        <h2 id="ev-valid" className="wl-section-title">
          Reconciliation and validation
        </h2>
        <p className="wl-lede-note">
          {validation.summary.assertions} checks were run. {validation.summary.hold} hold, {validation.summary.documented_source_gaps} are documented gaps in the source itself, and{' '}
          <strong>{failed.length === 0 ? 'none failed' : `${failed.length} failed: ${failed.join(', ')}`}</strong>. A documented gap is a difference between published figures that is measured and reported, not corrected.
        </p>
        <div className="wl-gaps">
          {gaps.map((a) => (
            <section key={a.id} className="wl-gap-card" aria-label={`${a.id}: ${STATUS_WORD[a.status]}`}>
              <p className="wl-gap-card__tag">
                {STATUS_WORD[a.status]} · {a.id}
              </p>
              <h3>{a.description.replace(/^documented source gap:\s*/i, '')}</h3>
              <p>{a.detail}</p>
            </section>
          ))}
        </div>
        <details className="wl-read">
          <summary>All {holds.length} checks that hold</summary>
          <div className="wl-tablewrap" tabIndex={0} role="region" aria-label="Checks that hold">
            <table className="wl-table">
              <caption className="sr-only">Validation checks that hold, with the evidence for each</caption>
              <thead>
                <tr>
                  <th scope="col">Check</th>
                  <th scope="col">What it asserts</th>
                  <th scope="col">Result</th>
                </tr>
              </thead>
              <tbody>
                {holds.map((a) => (
                  <tr key={a.id}>
                    <th scope="row">{a.id}</th>
                    <td className="wl-table__text">{a.description}</td>
                    <td className="wl-table__text">{a.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>

      <section className="wl-section" aria-labelledby="ev-defs">
        <h2 id="ev-defs" className="wl-section-title">
          What the measures mean
        </h2>
        <p className="wl-lede-note">Plain-language glosses written by Wardline, not quotations from NHS England. The measures are never interchanged or added together.</p>
        <dl className="wl-defs">
          {Object.entries(definitions.measures).map(([id, m]) => (
            <div key={id}>
              <dt>
                {m.name} <span className="wl-defs__id">{id}</span>
              </dt>
              <dd>
                {m.gloss}
                {m.not.length > 0 && (
                  <>
                    {' '}
                    <span className="wl-defs__not">Not: {m.not.join('; ')}.</span>
                  </>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="wl-section" aria-labelledby="ev-limits">
        <h2 id="ev-limits" className="wl-section-title">
          Known limitations
        </h2>
        <ul className="wl-bullets">
          {[...manifest.limitations, ...definitions.caveats].map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </section>

      <section className="wl-section" aria-labelledby="ev-inspect">
        <h2 id="ev-inspect" className="wl-section-title">
          Data inspector
        </h2>
        <p className="wl-lede-note">
          Every hospital episode value, published or derived, as rows. Use Trace to see the workbook cell a published value came from, or the formula and inputs of a derived value. Emergency-series values are not listed here: each records its source cell in its own data file.
        </p>
        <DataInspector ds={ds} />
      </section>
    </>
  );
}
