// Response shapes of the backend API (see backend/src/**/*.schemas.ts).

export type Verdict = 'strong_fit' | 'possible_fit' | 'not_fit'
export type RequirementStatus = 'met' | 'partially_met' | 'not_met' | 'unclear'
export type EvaluatorVersion = 'single-call-v1' | 'agent-v1'
export type DecisionKind = 'advance' | 'reject'
export type RunStatus =
  'running' | 'completed' | 'budget_exceeded' | 'failed' | 'interrupted'
export type ItemStatus =
  'pending' | 'running' | 'succeeded' | 'failed' | 'skipped'

export interface Page<T> {
  items: T[]
  total: number
  limit: number
  offset: number
}

export interface Position {
  id: string
  title: string
  description: string
  mustHave: string[]
  niceToHave: string[]
  minYearsExperience: number
  location: string
  status: 'open' | 'closed'
  createdAt: string
  updatedAt: string
}

export interface CreatePositionInput {
  title: string
  description: string
  mustHave: string[]
  niceToHave: string[]
  minYearsExperience: number
  location: string
}

export interface ExperienceEntry {
  title: string
  company: string
  startDate: string
  endDate: string | null
  description: string
}

export interface EducationEntry {
  degree: string
  institution: string
  graduationYear: number | null
}

export interface CreateApplicationInput {
  fullName: string
  email: string
  phone: string | null
  location: string | null
  totalYearsExperience: number
  skills: string[]
  experience: ExperienceEntry[]
  education: EducationEntry[]
  coverLetter: string
  links: string[]
}

export interface Application extends CreateApplicationInput {
  id: string
  positionId: string
  submittedAt: string
}

export interface ApplicationSummary {
  id: string
  positionId: string
  fullName: string
  email: string
  totalYearsExperience: number
  skills: string[]
  currentTitle: string | null
  submittedAt: string
}

export interface TokenUsage {
  inputTokens: number
  outputTokens: number
  cacheReadInputTokens: number
  cacheCreationInputTokens: number
}

export interface RequirementAssessment {
  requirement: string
  kind: 'must_have' | 'nice_to_have'
  status: RequirementStatus
  evidence: string
}

export interface AgentStep {
  step: number
  model: string
  stopReason: string | null
  text: string
  toolCalls: Array<{
    name: string
    input: unknown
    output: string
    isError: boolean
  }>
  usage: TokenUsage
  costUsd: number | null
  durationMs: number
}

export interface Evaluation {
  id: string
  applicationId: string
  evaluator: EvaluatorVersion
  model: string
  verdict: Verdict
  score: number
  summary: string
  requirements: RequirementAssessment[]
  concerns: string[]
  interviewQuestions: string[]
  usage: TokenUsage
  costUsd: number | null
  durationMs: number
  steps: number | null
  createdAt: string
}

export interface EvaluationDetail extends Evaluation {
  trace: AgentStep[] | null
}

export interface ScreeningItem {
  applicationId: string
  fullName: string
  status: ItemStatus
  evaluationId: string | null
  verdict: Verdict | null
  score: number | null
  error: string | null
  startedAt: string | null
  finishedAt: string | null
}

export interface ScreeningRun {
  id: string
  positionId: string
  evaluator: EvaluatorVersion
  status: RunStatus
  maxCostUsd: number
  costUsd: number
  counts: Record<ItemStatus, number> & { total: number }
  items: ScreeningItem[]
  createdAt: string
  finishedAt: string | null
}

export interface RankingEntry {
  rank: number | null
  application: ApplicationSummary
  evaluation: {
    id: string
    verdict: Verdict
    score: number
    summary: string
    createdAt: string
  } | null
  decision: {
    decision: DecisionKind
    decidedBy: string
    createdAt: string
  } | null
}

export interface Ranking {
  positionId: string
  evaluator: EvaluatorVersion
  items: RankingEntry[]
}

export interface Decision {
  id: string
  applicationId: string
  decision: DecisionKind
  reason: string
  decidedBy: string
  evaluationId: string | null
  evaluationVerdict: Verdict | null
  followsVerdict: boolean | null
  createdAt: string
}

export interface RecordDecisionInput {
  decision: DecisionKind
  reason?: string
  decidedBy?: string
  evaluationId?: string | null
}

export type AuditAction =
  | 'position.created'
  | 'application.submitted'
  | 'evaluation.created'
  | 'evaluation.failed'
  | 'screening.started'
  | 'screening.finished'
  | 'decision.recorded'

export interface AuditEvent {
  id: string
  action: AuditAction
  actor: string
  positionId: string | null
  applicationId: string | null
  subjectId: string | null
  details: Record<string, string | number | boolean | null>
  createdAt: string
}

/** GET /api/meta: what the UI needs before its first request. */
export interface Meta {
  accessKeyRequired: boolean
  /** `mock`: AI answers come from keyword rules (a free demo), not Claude. */
  llmMode: 'anthropic' | 'mock'
  model: string
}
