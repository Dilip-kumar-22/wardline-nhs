/**
 * Immutable view of a verified bundle plus the selectors every chart uses. Nothing here computes analytics: the Python
 * pipeline already did, and every derived value carries its formula and inputs. Selectors only FIND and SHAPE rows, so a
 * displayed number is always an observation or a derived row that can be traced to a workbook cell.
 */
import type { Definitions, Derived, Manifest, Observation, ValidationReport } from './schema';

export interface ParsedBundle {
  manifest: Manifest;
  observations: readonly Observation[];
  derived: readonly Derived[];
  definitions: Definitions;
  validation: ValidationReport;
}

export type Categories = Readonly<Record<string, string>>;

export interface ObsFilter {
  table?: string;
  measure?: string;
  dimension?: string;
  unit?: string;
  period_type?: 'fiscal_year' | 'month';
  period?: string;
  row_kind?: 'category' | 'published_total';
  /** Every listed category key must match exactly. Extra categories on the row are allowed. */
  categories?: Categories;
}

function matchesCategories(actual: Categories, wanted: Categories | undefined): boolean {
  if (!wanted) return true;
  return Object.entries(wanted).every(([k, v]) => actual[k] === v);
}

export class Dataset {
  readonly manifest: Manifest;
  readonly observations: readonly Observation[];
  readonly derived: readonly Derived[];
  readonly definitions: Definitions;
  readonly validation: ValidationReport;
  private readonly obsById: ReadonlyMap<string, Observation>;
  private readonly derivedById: ReadonlyMap<string, Derived>;

  constructor(parsed: ParsedBundle) {
    this.manifest = parsed.manifest;
    this.observations = parsed.observations;
    this.derived = parsed.derived;
    this.definitions = parsed.definitions;
    this.validation = parsed.validation;
    this.obsById = new Map(parsed.observations.map((o) => [o.id, o]));
    this.derivedById = new Map(parsed.derived.map((d) => [d.id, d]));
  }

  get fiscalYear(): string {
    return this.manifest.coverage.fiscal_year;
  }

  observation(id: string): Observation | undefined {
    return this.obsById.get(id);
  }

  derivedRow(id: string): Derived | undefined {
    return this.derivedById.get(id);
  }

  /** Rows matching every given field. Deterministic order (the bundle is sorted by id). */
  find(filter: ObsFilter): Observation[] {
    return this.observations.filter(
      (o) =>
        (filter.table === undefined || o.table === filter.table) &&
        (filter.measure === undefined || o.measure === filter.measure) &&
        (filter.dimension === undefined || o.dimension === filter.dimension) &&
        (filter.unit === undefined || o.unit === filter.unit) &&
        (filter.period_type === undefined || o.period_type === filter.period_type) &&
        (filter.period === undefined || o.period === filter.period) &&
        (filter.row_kind === undefined || o.row_kind === filter.row_kind) &&
        matchesCategories(o.categories, filter.categories),
    );
  }

  /** Exactly one observation or an error: a chart must never silently pick among several. */
  one(filter: ObsFilter): Observation {
    const hits = this.find(filter);
    const [first] = hits;
    if (hits.length !== 1 || !first) throw new Error(`expected exactly one observation for ${JSON.stringify(filter)}, found ${hits.length}`);
    return first;
  }

  findDerived(filter: { kind: string; measure?: string; dimension?: string; period?: string; period_type?: 'fiscal_year' | 'month'; categories?: Categories }): Derived[] {
    return this.derived.filter(
      (d) =>
        d.kind === filter.kind &&
        (filter.measure === undefined || d.measure === filter.measure) &&
        (filter.dimension === undefined || d.dimension === filter.dimension) &&
        (filter.period === undefined || d.period === filter.period) &&
        (filter.period_type === undefined || d.period_type === filter.period_type) &&
        matchesCategories(d.categories, filter.categories),
    );
  }

  oneDerived(filter: Parameters<Dataset['findDerived']>[0]): Derived {
    const hits = this.findDerived(filter);
    const [first] = hits;
    if (hits.length !== 1 || !first) throw new Error(`expected exactly one derived row for ${JSON.stringify(filter)}, found ${hits.length}`);
    return first;
  }

  get months(): string[] {
    return [...new Set(this.observations.filter((o) => o.period_type === 'month').map((o) => o.period))].sort();
  }

  get annualYears(): readonly string[] {
    return this.manifest.coverage.annual_years;
  }
}
