import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './api'
import type {
  CalendarMonth,
  CheckpointEntry,
  CsvAnalysis,
  DecisionKind,
  DependencyMapData,
  ImportResult,
  Overview,
  Review,
  Settings,
  Simulation,
  Subscription,
  SubscriptionDetail,
  SubscriptionInput,
  SubscriptionList,
  Brief,
} from './types'

export const useMe = () =>
  useQuery({ queryKey: ['me'], queryFn: () => api.get<{ id: number; email: string }>('/auth/me'), retry: false, staleTime: Infinity })

export const useAuthStatus = () =>
  useQuery({ queryKey: ['auth-status'], queryFn: () => api.get<{ has_users: boolean; signups_open: boolean }>('/auth/status') })

export const useOverview = () => useQuery({ queryKey: ['overview'], queryFn: () => api.get<Overview>('/overview') })
export const useSubscriptions = () => useQuery({ queryKey: ['subs'], queryFn: () => api.get<SubscriptionList>('/subscriptions') })
export const useSubscription = (id: number) =>
  useQuery({ queryKey: ['sub', id], queryFn: () => api.get<SubscriptionDetail>(`/subscriptions/${id}`) })
export const useCheckpoint = (id: number) =>
  useQuery({
    queryKey: ['checkpoint', id],
    queryFn: () => api.get<{ subscription: Subscription; brief: Brief }>(`/subscriptions/${id}/checkpoint`),
    retry: false,
  })
export const useCheckpoints = () =>
  useQuery({ queryKey: ['checkpoints'], queryFn: () => api.get<{ checkpoints: CheckpointEntry[] }>('/checkpoints') })
export const useSimulation = (id: number) =>
  useQuery({
    queryKey: ['simulation', id],
    queryFn: () => api.get<{ subscription: Subscription; simulation: Simulation }>(`/subscriptions/${id}/simulation`),
  })
export const useReview = () => useQuery({ queryKey: ['review'], queryFn: () => api.get<Review>('/review') })
export const useDependencyMap = () =>
  useQuery({ queryKey: ['map'], queryFn: () => api.get<DependencyMapData>('/dependency-map') })
export const useCalendar = (year: number, month: number) =>
  useQuery({
    queryKey: ['calendar', year, month],
    queryFn: () => api.get<CalendarMonth>(`/calendar?year=${year}&month=${month}`),
    placeholderData: (prev) => prev,
  })
export const useSettings = () => useQuery({ queryKey: ['settings'], queryFn: () => api.get<Settings>('/settings') })

/** Any write can change any screen, so every write refreshes everything. The data set is small. */
function useWrite<TVars, TResult>(fn: (vars: TVars) => Promise<TResult>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'me' && q.queryKey[0] !== 'auth-status' })
    },
  })
}

export const useCreateSubscription = () =>
  useWrite((body: SubscriptionInput) => api.post<SubscriptionDetail>('/subscriptions', body))

export const useUpdateSubscription = (id: number) =>
  useWrite((body: Partial<SubscriptionInput> & { price_effective_on?: string | null; purpose_completed_on?: string | null }) =>
    api.patch<SubscriptionDetail>(`/subscriptions/${id}`, body),
  )

export const useDeleteSubscription = () => useWrite((id: number) => api.del(`/subscriptions/${id}`))

export const useLogUse = (id: number) =>
  useWrite((body: { on?: string; note?: string }) => api.post<SubscriptionDetail>(`/subscriptions/${id}/usage`, body))

export const useAddNote = (id: number) =>
  useWrite((body: { text: string }) => api.post<SubscriptionDetail>(`/subscriptions/${id}/notes`, body))

export const useMarkOutcome = (id: number) =>
  useWrite((body: { text?: string }) => api.post<SubscriptionDetail>(`/subscriptions/${id}/outcome`, body))

export const useDecide = (id: number) =>
  useWrite(
    (body: {
      decision: Exclude<DecisionKind, 'cancel'>
      reason?: string
      renewal_for?: string | null
      review_on?: string | null
      paused_until?: string | null
    }) => api.post<SubscriptionDetail>(`/subscriptions/${id}/decision`, body),
  )

export const useResume = (id: number) => useWrite(() => api.post<SubscriptionDetail>(`/subscriptions/${id}/resume`))

export const useCancel = (id: number) =>
  useWrite((body: { acknowledged: string[]; reason?: string }) => api.post<SubscriptionDetail>(`/subscriptions/${id}/cancel`, body))

export const useCompleteReview = () => useWrite(() => api.post<{ last_review_on: string }>('/review/complete'))

export const useUpdateSettings = () =>
  useWrite((body: Partial<Pick<Settings, 'display_currency' | 'checkpoint_days' | 'trial_days' | 'stale_days' | 'review_every_days'>> & { rates?: Record<string, number> }) =>
    api.patch<Settings>('/settings', body),
  )

export const useImportPassports = () =>
  useWrite((body: { passports: unknown[]; mode: 'skip' | 'replace' | 'copy' }) => api.post<ImportResult>('/passport/import', body))

export const useAnalyzeCsv = () => useMutation({ mutationFn: (csv: string) => api.post<CsvAnalysis>('/import/csv', { csv }) })
