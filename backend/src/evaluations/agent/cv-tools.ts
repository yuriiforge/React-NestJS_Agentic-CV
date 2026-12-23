import type {
  Application,
  ExperienceEntry,
} from '../../applications/application.entity.js';

/**
 * What the screening agent's tools do, as plain functions over the CV: no LLM,
 * no I/O, so they are cheap to test and give the same answer every time.
 */

export const CV_SECTIONS = [
  'any',
  'skills',
  'experience',
  'education',
  'cover_letter',
  'links',
] as const;
export type CvSection = (typeof CV_SECTIONS)[number];

interface Passage {
  section: Exclude<CvSection, 'any'>;
  label: string;
  text: string;
}

/** At most this many passages per search, so one call can't flood the context. */
export const MAX_SEARCH_RESULTS = 8;

const jobDates = (job: ExperienceEntry) =>
  `${job.startDate} to ${job.endDate ?? 'present'}`;
export const jobLabel = (job: ExperienceEntry, index: number) =>
  `experience ${index}: ${job.title} at ${job.company} (${jobDates(job)})`;

/** The CV cut into searchable pieces, each with a label saying where it comes from. */
export function cvPassages(application: Application): Passage[] {
  const passages: Passage[] = [
    { section: 'skills', label: 'skills', text: application.skills.join(', ') },
  ];

  application.experience.forEach((job, i) => {
    passages.push({
      section: 'experience',
      label: jobLabel(job, i),
      text: job.description || '(no description)',
    });
  });
  application.education.forEach((e, i) => {
    passages.push({
      section: 'education',
      label: `education ${i}`,
      text: `${e.degree}, ${e.institution}${e.graduationYear ? `, ${e.graduationYear}` : ''}`,
    });
  });
  application.coverLetter
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .forEach((text, i) =>
      passages.push({
        section: 'cover_letter',
        label: `cover letter, paragraph ${i + 1}`,
        text,
      }),
    );
  if (application.links.length > 0) {
    passages.push({
      section: 'links',
      label: 'links',
      text: application.links.join(', '),
    });
  }
  return passages;
}

/** Words of the query, lowercased; keeps "c#", "node.js", "c++" whole. */
function terms(query: string): string[] {
  return [
    ...new Set(
      query
        .toLowerCase()
        .split(/[^\p{L}\p{N}+#.]+/u)
        .map((t) => t.replace(/\.+$/, ''))
        .filter((t) => t.length >= 2),
    ),
  ];
}

/**
 * search_cv: passages that contain any word of the query, best matches first.
 * A null query lists the whole section (to read the cover letter, for example).
 */
export function searchCv(
  application: Application,
  input: { query: string | null; section: CvSection },
): string {
  const inSection = cvPassages(application).filter(
    (p) => input.section === 'any' || p.section === input.section,
  );

  let found: Passage[];
  if (input.query === null || input.query.trim() === '') {
    found = inSection;
  } else {
    const words = terms(input.query);
    found = inSection
      .map((p, order) => {
        const text = `${p.label} ${p.text}`.toLowerCase();
        return { p, order, hits: words.filter((w) => text.includes(w)).length };
      })
      .filter((x) => x.hits > 0)
      .sort((a, b) => b.hits - a.hits || a.order - b.order)
      .map((x) => x.p);
  }

  if (found.length === 0) {
    return `No passages match "${input.query}" in ${input.section === 'any' ? 'the CV' : `section ${input.section}`}.`;
  }
  const shown = found.slice(0, MAX_SEARCH_RESULTS);
  const more =
    found.length > shown.length ? ` (showing the first ${shown.length})` : '';
  return [
    `${found.length} passage(s)${more}:`,
    ...shown.map((p) => `[${p.label}] ${p.text}`),
  ].join('\n');
}

const monthIndex = (yearMonth: string) => {
  const [year, month] = yearMonth.split('-').map(Number);
  return year! * 12 + (month! - 1);
};

/**
 * calculate_experience: months covered by the jobs (optionally only the jobs
 * that mention something), with overlapping jobs counted once. A current job
 * counts up to and including the current month.
 */
export function calculateExperience(
  application: Application,
  input: { mentions: string | null },
  now: Date,
): string {
  const current = monthIndex(now.toISOString().slice(0, 7));
  const needle = input.mentions?.trim().toLowerCase() || null;

  const jobs = application.experience
    .map((job, index) => ({ job, index }))
    .filter(
      ({ job }) =>
        !needle ||
        `${job.title} ${job.description}`.toLowerCase().includes(needle),
    );

  const ranges = jobs
    .map(
      ({ job }) =>
        [
          monthIndex(job.startDate),
          job.endDate ? monthIndex(job.endDate) : current,
        ] as const,
    )
    .sort((a, b) => a[0] - b[0]);

  let months = 0;
  let open: [number, number] | null = null;
  for (const [start, end] of ranges) {
    if (open && start <= open[1] + 1) {
      open[1] = Math.max(open[1], end);
    } else {
      if (open) months += open[1] - open[0] + 1;
      open = [start, end];
    }
  }
  if (open) months += open[1] - open[0] + 1;

  return JSON.stringify({
    mentions: input.mentions,
    jobsCounted: jobs.map(({ job, index }) => jobLabel(job, index)),
    months,
    years: Math.round((months / 12) * 10) / 10,
    statedTotalYearsExperience: application.totalYearsExperience,
  });
}

/** What the agent sees up front: the shape of the CV, without the long texts. */
export function cvOutline(application: Application) {
  return {
    statedTotalYearsExperience: application.totalYearsExperience,
    skills: application.skills,
    jobs: application.experience.map((job, index) => ({
      index,
      title: job.title,
      company: job.company,
      startDate: job.startDate,
      endDate: job.endDate,
    })),
    education: application.education,
    coverLetterCharacters: application.coverLetter.length,
    links: application.links.length,
  };
}
