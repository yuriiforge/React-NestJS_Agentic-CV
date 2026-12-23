import { createApplicationSchema } from '../../applications/applications.schemas.js';
import { createPositionSchema } from '../../positions/positions.schemas.js';
import { seedApplications, seedPositions } from './seed-data.js';

describe('seed data', () => {
  it.each(Object.entries(seedPositions))(
    'position "%s" passes API validation',
    (_, position) => {
      const result = createPositionSchema.safeParse(position);
      expect(result.error?.issues ?? []).toEqual([]);
    },
  );

  it.each(seedApplications.map((a) => [a.form.fullName, a] as const))(
    'application from %s passes API validation',
    (_, sample) => {
      const result = createApplicationSchema.safeParse(sample.form);
      expect(result.error?.issues ?? []).toEqual([]);
    },
  );

  it('uses a unique email per position (the database would reject duplicates)', () => {
    const keys = seedApplications.map(
      (a) => `${a.position}:${a.form.email.toLowerCase()}`,
    );
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('only uses example.com emails (no real people)', () => {
    for (const sample of seedApplications) {
      expect(sample.form.email).toMatch(/@example\.com$/);
    }
  });

  it('covers every intended outcome for the screening agent', () => {
    const fits = new Set(seedApplications.map((a) => a.intended.fit));
    expect(fits).toEqual(new Set(['strong_fit', 'possible_fit', 'not_fit']));
  });
});
