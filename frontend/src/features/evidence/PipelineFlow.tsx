import type { Dataset } from '../../data/dataset';
import { fmtInt } from '../../lib/format';

interface Step {
  title: string;
  what: string;
  stops: string;
}

/**
 * The research pipeline as an ordered list: each step says what it does, what it refuses to continue past, and carries a
 * number read from the loaded bundle. A list, not a drawing, so the text stays readable at 320px and is the same for
 * screen readers; the order is the diagram.
 */
export function PipelineFlow({ ds }: { ds: Dataset }) {
  const { manifest, validation, definitions } = ds;
  const src = manifest.source;
  const rows = (name: 'observations.json' | 'derived.json'): number | null => manifest.files.find((f) => f.name === name)?.rows ?? null;
  const published = rows('observations.json');
  const derived = rows('derived.json');
  const steps: Step[] = [
    { title: 'Published by NHS England', what: `${src.publication_title}, released ${src.release_date}, under ${src.licence}.`, stops: 'The source is not a public NHS England publication. No patient records are used, nothing is scraped, and no access control is bypassed.' },
    { title: 'Retrieved and fingerprinted', what: `${src.filename} (${fmtInt(src.bytes)} bytes), SHA-256 ${src.sha256.slice(0, 12)}…`, stops: 'The pipeline re-hashes the file before every build and refuses a file that has changed.' },
    { title: 'Layout asserted', what: `Each of the ${definitions.tables.length} summary tables is read against an explicit column and row layout.`, stops: 'A moved or renamed column stops the build; nothing is guessed.' },
    { title: 'Cells parsed strictly', what: `${published === null ? 'The' : fmtInt(published)} published values, each tied to its workbook cell.`, stops: 'A missing, suppressed or not-applicable cell is kept as such; it never becomes zero.' },
    { title: 'Derived values computed', what: `${derived === null ? 'Derived' : fmtInt(derived)} values (rates, ranks, shares, changes), each stored with its formula and the ids of its inputs.`, stops: 'A ratio across different measures is refused; a zero or missing denominator gives "unavailable".' },
    { title: 'Reconciled', what: `${validation.summary.assertions} checks: ${validation.summary.hold} hold, ${validation.summary.documented_source_gaps} are documented gaps in the source itself, ${validation.summary.unexpected_failures.length} unexpected failures.`, stops: 'A check that fails, or a documented gap whose size changes, stops the build.' },
    { title: 'Exported as a bundle', what: `${manifest.files.length} data files plus a manifest listing each file's SHA-256, written in a fixed order.`, stops: 'No partial output: either every file is written or none.' },
    { title: 'Verified again in your browser', what: 'Each file is hashed and compared with the manifest, then every row is checked against the contract.', stops: 'If anything fails, the views show an error and no numbers.' },
  ];
  return (
    <ol className="wl-flow" aria-label="Research pipeline, in order">
      {steps.map((s, i) => (
        <li key={s.title} className="wl-flow__step">
          <span className="wl-flow__n num" aria-hidden="true">
            {String(i + 1).padStart(2, '0')}
          </span>
          <div>
            <h3>{s.title}</h3>
            <p>{s.what}</p>
            <p className="wl-flow__stops">
              <strong>Stops if:</strong> {s.stops}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}
