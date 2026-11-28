import { describe, expect, it } from 'vitest';
import { NAV_GROUPS, VIEWS, viewForPath } from '../../src/app/views';

describe('view definitions', () => {
  it('defines the six views of docs/ARCHITECTURE.md, the emergency view and the methodology view with unique ids, paths and indexes', () => {
    expect(VIEWS.map((v) => v.id)).toEqual(['overview', 'seasonal', 'patients', 'pathways', 'emergency', 'evidence', 'forecast', 'methodology']);
    expect(new Set(VIEWS.map((v) => v.path)).size).toBe(8);
    expect(VIEWS.map((v) => v.index)).toEqual(['01', '02', '03', '04', '05', '06', '07', '08']);
  });

  it('puts every view in a defined nav group', () => {
    const groups = new Set(NAV_GROUPS.map((g) => g.id));
    for (const v of VIEWS) expect(groups.has(v.group)).toBe(true);
  });

  it('resolves paths, tolerating a trailing slash and rejecting unknown paths', () => {
    expect(viewForPath('/')?.id).toBe('overview');
    expect(viewForPath('/seasonal')?.id).toBe('seasonal');
    expect(viewForPath('/seasonal/')?.id).toBe('seasonal');
    expect(viewForPath('/nope')).toBeUndefined();
  });

  it('gives every view a scope (measure/period/source) for its header', () => {
    for (const v of VIEWS) expect(v.scope.length).toBeGreaterThanOrEqual(3);
  });
});
