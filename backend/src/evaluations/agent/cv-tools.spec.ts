import { candidateApplication } from '../../../test/fixtures.js';
import type { Application } from '../../applications/application.entity.js';
import {
  calculateExperience,
  cvOutline,
  MAX_SEARCH_RESULTS,
  searchCv,
} from './cv-tools.js';

const application = (overrides: Partial<Application> = {}) =>
  ({
    id: 'a1',
    positionId: 'p1',
    ...candidateApplication,
    ...overrides,
  }) as unknown as Application;

const DEC_2026 = new Date('2026-12-23');

describe('searchCv', () => {
  it('finds passages with any query word, best match first, labeled by source', () => {
    const out = searchCv(application(), {
      query: 'Postgres migrations',
      section: 'any',
    });

    expect(out.split('\n')).toEqual([
      '2 passage(s):',
      '[experience 0: Backend Engineer at Fintech Co (2022-03 to present)] Built payment APIs in NestJS, owned the Postgres schema and migrations.',
      '[skills] TypeScript, NestJS, PostgreSQL, Docker',
    ]);
  });

  it('is case-insensitive and keeps tokens like node.js and c# whole', () => {
    const cv = application({ skills: ['C#', 'Node.js'] });
    expect(searchCv(cv, { query: 'c#', section: 'skills' })).toContain(
      '[skills] C#, Node.js',
    );
    expect(searchCv(cv, { query: 'NODE.JS.', section: 'skills' })).toContain(
      '[skills]',
    );
  });

  it('limits to a section', () => {
    const out = searchCv(application(), {
      query: 'NestJS',
      section: 'experience',
    });
    expect(out).not.toContain('[skills]');
    expect(out).toContain('[experience 0');
  });

  it('lists a whole section for a null query, e.g. the cover letter by paragraph', () => {
    const cv = application({
      coverLetter: 'First paragraph.\n\nSecond paragraph.',
    });
    expect(
      searchCv(cv, { query: null, section: 'cover_letter' }).split('\n'),
    ).toEqual([
      '2 passage(s):',
      '[cover letter, paragraph 1] First paragraph.',
      '[cover letter, paragraph 2] Second paragraph.',
    ]);
  });

  it('says so when nothing matches', () => {
    expect(
      searchCv(application(), { query: 'Kubernetes', section: 'any' }),
    ).toBe('No passages match "Kubernetes" in the CV.');
  });

  it(`returns at most ${MAX_SEARCH_RESULTS} passages`, () => {
    const many = Array.from(
      { length: 12 },
      (_, i) => `Paragraph ${i} about Go.`,
    ).join('\n\n');
    const out = searchCv(application({ coverLetter: many }), {
      query: 'Go',
      section: 'cover_letter',
    });
    expect(out.split('\n')[0]).toBe(
      `12 passage(s) (showing the first ${MAX_SEARCH_RESULTS}):`,
    );
    expect(out.split('\n')).toHaveLength(MAX_SEARCH_RESULTS + 1);
  });
});

describe('calculateExperience', () => {
  const calc = (cv: Application, mentions: string | null = null) =>
    JSON.parse(calculateExperience(cv, { mentions }, DEC_2026));

  it('counts months from the dates, a current job up to the current month', () => {
    // 2019-01..2022-02 = 38 months, 2022-03..2026-12 = 58 months
    expect(calc(application())).toMatchObject({
      months: 96,
      years: 8,
      statedTotalYearsExperience: 6,
    });
  });

  it('counts overlapping jobs once', () => {
    const job = (startDate: string, endDate: string | null) => ({
      title: 'Dev',
      company: 'X',
      startDate,
      endDate,
      description: '',
    });
    const cv = application({
      experience: [
        job('2020-01', '2020-12'),
        job('2020-06', '2021-05'),
        job('2023-01', '2023-01'),
      ],
    });
    expect(calc(cv)).toMatchObject({ months: 18, years: 1.5 }); // 2020-01..2021-05 + 2023-01
  });

  it('counts only jobs that mention a skill', () => {
    const result = calc(application(), 'nestjs');
    expect(result.jobsCounted).toEqual([
      'experience 0: Backend Engineer at Fintech Co (2022-03 to present)',
    ]);
    expect(result.months).toBe(58);
  });

  it('is zero without matching jobs', () => {
    expect(calc(application(), 'Rust')).toMatchObject({
      jobsCounted: [],
      months: 0,
      years: 0,
    });
  });
});

describe('cvOutline', () => {
  it('has the jobs and dates but not the long texts', () => {
    const outline = cvOutline(application());
    expect(outline.jobs[0]).toEqual({
      index: 0,
      title: 'Backend Engineer',
      company: 'Fintech Co',
      startDate: '2022-03',
      endDate: null,
    });
    const text = JSON.stringify(outline);
    expect(text).not.toContain('payment APIs');
    expect(text).not.toContain(candidateApplication.coverLetter);
    expect(text).not.toContain(candidateApplication.fullName);
  });
});
