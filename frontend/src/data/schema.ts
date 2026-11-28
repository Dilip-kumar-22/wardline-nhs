/**
 * Runtime mirror of contracts/wardline-bundle.schema.json. The Python pipeline is the source of truth; this schema
 * rejects anything it would not have produced (unknown measures, a value on a non-observed cell, a period whose
 * format does not match its type). Strict objects: unexpected fields are an error, not ignored.
 */
import { z } from 'zod';

export const MEASURES = ['FAE', 'FCE', 'CC_RECORDS', 'CC_AVG_LOS', 'ONS_POPULATION'] as const;
export const UNITS = ['count', 'population', 'per_100k', 'proportion', 'days'] as const;
export const STATUSES = ['observed', 'missing', 'suppressed', 'not_applicable'] as const;
export const TABLES = ['ST1', 'ST2', 'ST3', 'ST4', 'ST5', 'ST6', 'ST7', 'ST8'] as const;

const FISCAL = /^\d{4}-\d{2}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const Categories = z.record(z.string(), z.string());

function periodMatchesType(row: { period_type: string; period: string }, ctx: z.RefinementCtx): void {
  const ok = row.period_type === 'month' ? MONTH.test(row.period) : FISCAL.test(row.period);
  if (!ok) ctx.addIssue({ code: 'custom', message: `period ${row.period} does not match period_type ${row.period_type}`, path: ['period'] });
}

export const ObservationSchema = z
  .strictObject({
    id: z.string().min(1),
    table: z.enum(TABLES),
    measure: z.enum(MEASURES),
    dimension: z.string().min(1),
    categories: Categories,
    period_type: z.enum(['fiscal_year', 'month']),
    period: z.string(),
    value: z.number().nullable(),
    status: z.enum(STATUSES),
    unit: z.enum(UNITS),
    row_kind: z.enum(['category', 'published_total']),
    definition: z.string().min(1),
    src: z.strictObject({ sheet: z.string(), cell: z.string().regex(/^[A-Z]{1,2}\d{1,4}$/), row_label: z.string(), col_label: z.string() }),
  })
  .superRefine((o, ctx) => {
    periodMatchesType(o, ctx);
    if (o.status === 'observed') {
      if (o.value === null || o.value < 0) ctx.addIssue({ code: 'custom', message: 'an observed value must be a non-negative number', path: ['value'] });
    } else if (o.value !== null) {
      ctx.addIssue({ code: 'custom', message: `a ${o.status} cell must have a null value (never zero)`, path: ['value'] });
    }
  });

export const DerivedSchema = z
  .strictObject({
    id: z.string().startsWith('D|'),
    kind: z.string().min(1),
    measure: z.enum(MEASURES),
    dimension: z.string(),
    categories: Categories,
    period_type: z.enum(['fiscal_year', 'month']),
    period: z.string(),
    value: z.number().nullable(),
    unit: z.enum(['count', 'per_day', 'proportion', 'percent', 'rank']),
    formula: z.string().min(1),
    inputs: z.array(z.string()).min(1),
    status: z.enum(['computed', 'unavailable']),
    note: z.string().nullable(),
    extra: z.record(z.string(), z.unknown()),
  })
  .superRefine((d, ctx) => {
    periodMatchesType(d, ctx);
    if ((d.status === 'computed') !== (d.value !== null)) ctx.addIssue({ code: 'custom', message: 'value must be present exactly when computed', path: ['value'] });
  });

const Head = { schema_version: z.literal('1.0'), source_id: z.string().min(1), fiscal_year: z.string().regex(FISCAL) };

export const ObservationsFile = z.strictObject({ ...Head, rows: z.array(ObservationSchema).min(1) });
export const DerivedFile = z.strictObject({ ...Head, rows: z.array(DerivedSchema).min(1) });

export const MeasureDefinition = z.object({ name: z.string(), gloss: z.string(), not: z.array(z.string()) });
export const TableMeta = z.object({
  id: z.enum(TABLES),
  sheet: z.string(),
  title: z.string(),
  description: z.string(),
  coverage_note: z.string(),
  blocks: z.array(z.object({ name: z.string(), rows: z.string(), columns: z.array(z.object({ col: z.string(), header: z.string(), measure: z.string(), unit: z.string() })) })),
});
export const DefinitionsFile = z.strictObject({
  ...Head,
  measures: z.record(z.string(), MeasureDefinition),
  categories: z.record(z.string(), z.record(z.string(), z.string())),
  caveats: z.array(z.string()),
  tables: z.array(TableMeta).min(1),
});

export const AssertionSchema = z.strictObject({
  id: z.string(),
  description: z.string(),
  status: z.enum(['pass', 'documented_gap', 'fail']),
  detail: z.string(),
  inputs: z.array(z.string()),
});
export const ValidationSummary = z.object({
  assertions: z.number().int(),
  hold: z.number().int(),
  documented_source_gaps: z.number().int(),
  unexpected_failures: z.array(z.string()),
});
export const ValidationFile = z.strictObject({ ...Head, summary: ValidationSummary, assertions: z.array(AssertionSchema).min(1) });

export const DATA_FILE_NAMES = ['definitions.json', 'derived.json', 'observations.json', 'validation.json'] as const;

export const ManifestSchema = z.strictObject({
  schema_version: z.literal('1.0'),
  dataset_id: z.string(),
  mode: z.enum(['official_final', 'official_provisional', 'user_imported', 'fixture']),
  release_status_verified: z.boolean(),
  release_status_note: z.string(),
  generated_at: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/),
  parser_version: z.string(),
  source: z.object({
    source_id: z.string(),
    publication_title: z.string(),
    release_date: z.string(),
    filename: z.string(),
    sha256: z.string().regex(/^[0-9A-F]{64}$/),
    bytes: z.number().int().positive(),
    attachment_url: z.string(),
    publication_url: z.string().nullable(),
    accessed_utc: z.string().nullable(),
    licence: z.string(),
    licence_url: z.string(),
    geography: z.string().nullable(),
  }),
  coverage: z.object({
    fiscal_year: z.string(),
    annual_years: z.array(z.string()).min(1),
    monthly: z.object({ from: z.string(), to: z.string(), months: z.number().int().positive(), measure: z.string() }),
  }),
  validation: ValidationSummary,
  limitations: z.array(z.string()).min(1),
  files: z.array(z.strictObject({ name: z.enum(DATA_FILE_NAMES), sha256: z.string().regex(/^[0-9A-F]{64}$/), bytes: z.number().int().positive(), rows: z.number().int().nullable() })).length(4),
});

export type Observation = z.infer<typeof ObservationSchema>;
export type Derived = z.infer<typeof DerivedSchema>;
export type Manifest = z.infer<typeof ManifestSchema>;
export type Definitions = z.infer<typeof DefinitionsFile>;
export type ValidationReport = z.infer<typeof ValidationFile>;
export type Measure = (typeof MEASURES)[number];
