import {
  createPositionSchema,
  listPositionsQuerySchema,
} from './positions.schemas.js';

const valid = {
  title: 'Senior Backend Engineer',
  description: 'Build and run our NestJS services.',
  mustHave: ['TypeScript', 'NestJS', 'PostgreSQL'],
};

describe('createPositionSchema', () => {
  it('fills defaults', () => {
    expect(createPositionSchema.parse(valid)).toEqual({
      ...valid,
      niceToHave: [],
      minYearsExperience: 0,
      location: 'Remote',
    });
  });

  it('trims text', () => {
    const parsed = createPositionSchema.parse({
      ...valid,
      title: '  Dev  ',
      mustHave: [' Go '],
    });
    expect(parsed.title).toBe('Dev');
    expect(parsed.mustHave).toEqual(['Go']);
  });

  it.each([
    ['no must-have requirements', { mustHave: [] }],
    ['an empty requirement', { mustHave: ['  '] }],
    ['duplicate requirements', { mustHave: ['NestJS', 'nestjs'] }],
    ['a requirement in both lists', { niceToHave: ['NestJS'] }],
    ['negative years', { minYearsExperience: -1 }],
    ['fractional years', { minYearsExperience: 2.5 }],
    ['an empty title', { title: '' }],
    ['an unknown field', { salary: 100 }],
  ])('rejects %s', (_, override) => {
    expect(
      createPositionSchema.safeParse({ ...valid, ...override }).success,
    ).toBe(false);
  });
});

describe('listPositionsQuerySchema', () => {
  it('coerces paging from query strings and applies defaults', () => {
    expect(listPositionsQuerySchema.parse({ limit: '5' })).toEqual({
      limit: 5,
      offset: 0,
    });
  });

  it.each([
    { limit: '0' },
    { limit: '101' },
    { offset: '-1' },
    { status: 'archived' },
  ])('rejects %j', (query) => {
    expect(listPositionsQuerySchema.safeParse(query).success).toBe(false);
  });
});
