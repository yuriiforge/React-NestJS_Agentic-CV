import type {
  Application,
  EvaluationDetail,
  Position,
  Ranking,
} from '../api/types'

export const position: Position = {
  id: 'p1',
  title: 'Senior Backend Engineer',
  description: 'NestJS on Postgres.',
  mustHave: ['TypeScript', 'NestJS'],
  niceToHave: ['Docker'],
  minYearsExperience: 4,
  location: 'Remote',
  status: 'open',
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
}

export const application: Application = {
  id: 'a1',
  positionId: 'p1',
  fullName: 'Olena Kovalenko',
  email: 'olena@example.com',
  phone: null,
  location: 'Lviv',
  totalYearsExperience: 6,
  skills: ['TypeScript', 'NestJS'],
  experience: [
    {
      title: 'Backend Engineer',
      company: 'Fintech Co',
      startDate: '2022-03',
      endDate: null,
      description: 'Payment APIs in NestJS.',
    },
  ],
  education: [],
  coverLetter: '',
  links: [],
  submittedAt: '2026-12-02T10:00:00Z',
}

export const evaluation: EvaluationDetail = {
  id: 'e1',
  applicationId: 'a1',
  evaluator: 'single-call-v1',
  model: 'claude-opus-5-5',
  verdict: 'strong_fit',
  score: 86,
  summary: 'Strong NestJS background.',
  requirements: [
    {
      requirement: 'TypeScript',
      kind: 'must_have',
      status: 'met',
      evidence: 'Used daily at Fintech Co.',
    },
    {
      requirement: 'NestJS',
      kind: 'must_have',
      status: 'met',
      evidence: 'Payment APIs in NestJS.',
    },
    {
      requirement: 'Docker',
      kind: 'nice_to_have',
      status: 'not_met',
      evidence: 'Not mentioned.',
    },
  ],
  concerns: [],
  interviewQuestions: ['How do you run migrations?'],
  usage: {
    inputTokens: 3000,
    outputTokens: 1500,
    cacheReadInputTokens: 0,
    cacheCreationInputTokens: 0,
  },
  costUsd: 0.042,
  durationMs: 9000,
  steps: null,
  createdAt: '2026-12-03T10:00:00Z',
  trace: null,
}

export const ranking: Ranking = {
  positionId: 'p1',
  evaluator: 'single-call-v1',
  items: [
    {
      rank: 1,
      application: {
        id: 'a1',
        positionId: 'p1',
        fullName: 'Olena Kovalenko',
        email: 'olena@example.com',
        totalYearsExperience: 6,
        skills: ['TypeScript'],
        currentTitle: 'Backend Engineer at Fintech Co',
        submittedAt: '2026-12-02T10:00:00Z',
      },
      evaluation: {
        id: 'e1',
        verdict: 'strong_fit',
        score: 86,
        summary: 'Strong NestJS background.',
        createdAt: '2026-12-03T10:00:00Z',
      },
      decision: {
        decision: 'advance',
        decidedBy: 'Yurii',
        createdAt: '2026-12-04T10:00:00Z',
      },
    },
    {
      rank: null,
      application: {
        id: 'a2',
        positionId: 'p1',
        fullName: 'Kevin Doyle',
        email: 'kevin@example.com',
        totalYearsExperience: 5,
        skills: ['React'],
        currentTitle: null,
        submittedAt: '2026-12-02T11:00:00Z',
      },
      evaluation: null,
      decision: null,
    },
  ],
}
