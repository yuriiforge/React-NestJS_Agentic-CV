import type { RequirementStatus, Verdict } from './api/types'

// Labels and formatting shared by the pages (no components here, so fast refresh works).

export const VERDICT_LABEL: Record<Verdict, string> = {
  strong_fit: 'Strong fit',
  possible_fit: 'Possible fit',
  not_fit: 'Not a fit',
}

export const REQUIREMENT_LABEL: Record<RequirementStatus, string> = {
  met: 'Met',
  partially_met: 'Partially met',
  not_met: 'Not met',
  unclear: 'Unclear',
}

export const EVALUATOR_LABEL: Record<string, string> = {
  'single-call-v1': 'Single call (v1)',
  'agent-v1': 'Agent with tools (v2)',
}

// ---- formatting ---------------------------------------------------------------------

export const formatUsd = (usd: number | null | undefined) =>
  usd === null || usd === undefined
    ? 'n/a'
    : usd === 0
      ? '$0.00'
      : usd < 0.01
        ? `$${usd.toFixed(4)}`
        : // Evaluations cost cents: keep the third decimal below a dollar.
          usd < 1
          ? `$${usd.toFixed(3)}`
          : `$${usd.toFixed(2)}`

export const formatDuration = (ms: number) =>
  ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })

export const formatMonth = (yearMonth: string | null) => {
  if (!yearMonth) return 'present'
  const [y, m] = yearMonth.split('-').map(Number)
  return new Date(y!, m! - 1).toLocaleString(undefined, {
    month: 'short',
    year: 'numeric',
  })
}

export function timeAgo(iso: string): string {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} h ago`
  return formatDate(iso)
}
