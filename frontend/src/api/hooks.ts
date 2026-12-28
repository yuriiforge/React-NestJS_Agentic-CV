import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query'
import { query, request } from './client'
import type {
  Meta,
  Application,
  AuditEvent,
  CreateApplicationInput,
  CreatePositionInput,
  Decision,
  Evaluation,
  EvaluationDetail,
  EvaluatorVersion,
  Page,
  Position,
  Ranking,
  RecordDecisionInput,
  ScreeningRun,
} from './types'

/** Query keys in one place, so a change refreshes everything it affects. */
export const keys = {
  meta: ['meta'] as const,
  positions: ['positions'] as const,
  position: (id: string) => ['positions', id] as const,
  ranking: (positionId: string, evaluator: EvaluatorVersion) =>
    ['positions', positionId, 'ranking', evaluator] as const,
  runs: (positionId: string) => ['positions', positionId, 'runs'] as const,
  application: (id: string) => ['applications', id] as const,
  evaluations: (applicationId: string) =>
    ['applications', applicationId, 'evaluations'] as const,
  evaluation: (id: string) => ['evaluations', id] as const,
  decisions: (applicationId: string) =>
    ['applications', applicationId, 'decisions'] as const,
  audit: (filter: AuditFilter) => ['audit', filter] as const,
}

export interface AuditFilter {
  positionId?: string
  applicationId?: string
  limit?: number
}

// ---- the server ----------------------------------------------------------------

/** Public: whether an access key is needed and whether the AI is the demo stand-in. */
export const useMeta = () =>
  useQuery({
    queryKey: keys.meta,
    queryFn: () => request<Meta>('/meta'),
    staleTime: Infinity,
  })

// ---- positions --------------------------------------------------------------

export const usePositions = () =>
  useQuery({
    queryKey: keys.positions,
    queryFn: () =>
      request<Page<Position>>(`/positions${query({ limit: 100 })}`),
  })

export const usePosition = (id: string) =>
  useQuery({
    queryKey: keys.position(id),
    queryFn: () => request<Position>(`/positions/${id}`),
  })

export function useCreatePosition() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: CreatePositionInput) =>
      request<Position>('/positions', { method: 'POST', body: input }),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.positions }),
  })
}

// ---- applications -----------------------------------------------------------

export const useApplication = (id: string) =>
  useQuery({
    queryKey: keys.application(id),
    queryFn: () => request<Application>(`/applications/${id}`),
  })

export function useSubmitApplication(positionId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateApplicationInput) =>
      request<Application>(`/positions/${positionId}/applications`, {
        method: 'POST',
        body: input,
      }),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: keys.position(positionId) }),
  })
}

// ---- screening and ranking ------------------------------------------------------

export const useRanking = (positionId: string, evaluator: EvaluatorVersion) =>
  useQuery({
    queryKey: keys.ranking(positionId, evaluator),
    queryFn: () =>
      request<Ranking>(
        `/positions/${positionId}/ranking${query({ evaluator })}`,
      ),
  })

const POLL_MS = 1500

/** The position's runs, refreshed every 1.5 s while one is running. */
export function useScreeningRuns(positionId: string) {
  const client = useQueryClient()
  return useQuery({
    queryKey: keys.runs(positionId),
    queryFn: async () => {
      const { items: list } = await request<{ items: ScreeningRun[] }>(
        `/positions/${positionId}/screening-runs`,
      )
      // Each poll may have finished evaluations: refresh the ranking with it.
      void client.invalidateQueries({
        queryKey: ['positions', positionId, 'ranking'],
      })
      return list
    },
    refetchInterval: (q) =>
      q.state.data?.some((r) => r.status === 'running') ? POLL_MS : false,
  })
}

export function useStartScreening(positionId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: { evaluator: EvaluatorVersion; rescreen: boolean }) =>
      request<ScreeningRun>(`/positions/${positionId}/screen`, {
        method: 'POST',
        body,
      }),
    onSuccess: () => refreshPosition(client, positionId),
  })
}

function refreshPosition(client: QueryClient, positionId: string) {
  return client.invalidateQueries({ queryKey: ['positions', positionId] })
}

// ---- evaluations ----------------------------------------------------------------

export const useEvaluations = (applicationId: string) =>
  useQuery({
    queryKey: keys.evaluations(applicationId),
    queryFn: async () =>
      (
        await request<{ items: Evaluation[] }>(
          `/applications/${applicationId}/evaluations`,
        )
      ).items,
  })

export const useEvaluation = (id: string | null) =>
  useQuery({
    queryKey: keys.evaluation(id ?? ''),
    queryFn: () => request<EvaluationDetail>(`/evaluations/${id}`),
    enabled: !!id,
  })

export function useRunEvaluation(application: Application) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (evaluator: EvaluatorVersion) =>
      request<Evaluation>(`/applications/${application.id}/evaluations`, {
        method: 'POST',
        body: { evaluator },
      }),
    onSettled: () => {
      void client.invalidateQueries({
        queryKey: keys.evaluations(application.id),
      })
      void client.invalidateQueries({ queryKey: ['audit'] })
      void refreshPosition(client, application.positionId)
    },
  })
}

// ---- decisions and audit ----------------------------------------------------------

export const useDecisions = (applicationId: string) =>
  useQuery({
    queryKey: keys.decisions(applicationId),
    queryFn: async () =>
      (
        await request<{ items: Decision[] }>(
          `/applications/${applicationId}/decisions`,
        )
      ).items,
  })

export function useRecordDecision(application: Application) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: RecordDecisionInput) =>
      request<Decision>(`/applications/${application.id}/decisions`, {
        method: 'POST',
        body: input,
      }),
    onSuccess: (decision) => {
      // Show the new decision at once; the refetch below confirms it.
      client.setQueryData<Decision[]>(keys.decisions(application.id), (old) => [
        decision,
        ...(old ?? []),
      ])
      void client.invalidateQueries({
        queryKey: keys.decisions(application.id),
      })
      void client.invalidateQueries({ queryKey: ['audit'] })
      void refreshPosition(client, application.positionId)
    },
  })
}

export const useAuditEvents = (filter: AuditFilter) =>
  useQuery({
    queryKey: keys.audit(filter),
    queryFn: () =>
      request<Page<AuditEvent>>(
        `/audit-events${query({ limit: 100, ...filter })}`,
      ),
  })
