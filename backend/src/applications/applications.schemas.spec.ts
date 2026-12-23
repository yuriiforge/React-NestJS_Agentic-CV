import { createApplicationSchema } from './applications.schemas.js';

const minimal = {
  fullName: 'Taras Shevchuk',
  email: 'taras@example.com',
  totalYearsExperience: 3,
  skills: ['React'],
};

const job = {
  title: 'Developer',
  company: 'Acme',
  startDate: '2021-05',
  endDate: '2023-01',
};

describe('createApplicationSchema', () => {
  it('fills defaults for optional fields', () => {
    expect(createApplicationSchema.parse(minimal)).toEqual({
      ...minimal,
      phone: null,
      location: null,
      experience: [],
      education: [],
      coverLetter: '',
      links: [],
    });
  });

  it('lowercases and trims the email', () => {
    const parsed = createApplicationSchema.parse({
      ...minimal,
      email: '  Taras@Example.COM ',
    });
    expect(parsed.email).toBe('taras@example.com');
  });

  it('defaults a missing endDate to null (current job) and description to empty', () => {
    const parsed = createApplicationSchema.parse({
      ...minimal,
      experience: [{ title: 'Dev', company: 'Acme', startDate: '2024-01' }],
    });
    expect(parsed.experience[0]).toMatchObject({
      endDate: null,
      description: '',
    });
  });

  it('accepts a complete experience entry', () => {
    expect(
      createApplicationSchema.safeParse({ ...minimal, experience: [job] })
        .success,
    ).toBe(true);
  });

  it.each([
    ['a bad email', { email: 'not-an-email' }],
    ['no skills', { skills: [] }],
    ['duplicate skills', { skills: ['React', 'react'] }],
    ['negative years', { totalYearsExperience: -1 }],
    ['a non-http link', { links: ['javascript:alert(1)'] }],
    [
      'too many links',
      { links: Array.from({ length: 6 }, (_, i) => `https://x.com/${i}`) },
    ],
    ['an unknown field', { age: 30 }],
  ])('rejects %s', (_, override) => {
    expect(
      createApplicationSchema.safeParse({ ...minimal, ...override }).success,
    ).toBe(false);
  });

  it.each([
    ['a non YYYY-MM date', { startDate: '2021-5' }],
    ['month 13', { startDate: '2021-13' }],
    ['an end before the start', { startDate: '2022-01', endDate: '2021-12' }],
    ['a start in the future', { startDate: '2999-01', endDate: null }],
    ['an end in the future', { endDate: '2999-01' }],
  ])('rejects experience with %s', (_, override) => {
    const result = createApplicationSchema.safeParse({
      ...minimal,
      experience: [{ ...job, ...override }],
    });
    expect(result.success).toBe(false);
  });

  it('points errors at the exact field', () => {
    const result = createApplicationSchema.safeParse({
      ...minimal,
      experience: [{ ...job, startDate: '2022-01', endDate: '2021-12' }],
    });
    expect(result.error?.issues[0]?.path).toEqual(['experience', 0, 'endDate']);
  });
});
