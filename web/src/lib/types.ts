export type Status = 'active' | 'trial' | 'paused' | 'cancelled'
export type Unit = 'day' | 'week' | 'month' | 'year'
export type Difficulty = 'easy' | 'annoying' | 'phone_call'
export type DepKind = 'person' | 'project' | 'files' | 'storage' | 'other'
export type DecisionKind = 'keep' | 'cancel' | 'pause' | 'review_later'

export interface Dependent {
  id: number
  kind: DepKind
  label: string
  note: string
}

export interface Subscription {
  id: number
  name: string
  price: number
  currency: string
  interval_every: number
  interval_unit: Unit
  cycle_label: string
  started: string
  trial_ends: string | null
  status: Status
  effective_status: Status
  cancelled_on: string | null
  paused_until: string | null
  category: string
  payment_method: string
  manage_url: string
  reason: string
  intended_outcome: string
  intended_until: string | null
  purpose_completed_on: string | null
  cancellation_difficulty: Difficulty
  value_rating: number | null
  last_used_at: string | null
  days_since_use: number | null
  important_content: string[]
  dependents: Dependent[]
  review_snoozed_until: string | null
  next_renewal: string | null
  next_kind: 'renewal' | 'trial_end' | null
  days_until: number | null
  counted: boolean
  monthly_native: number
  monthly_display: number
  annual_display: number
  price_initial: number
  price_increase_pct: number
  price_changes: number
}

export interface EventData {
  price?: number
  currency?: string
  from?: number | string
  to?: number | string
  text?: string
  note?: string
  decision?: DecisionKind
  reason?: string
  renewal_for?: string
  review_on?: string
  ends_on?: string
  until?: string
  every?: number
  unit?: Unit
}

export type EventKind = 'subscribed' | 'trial' | 'price_change' | 'usage' | 'note' | 'decision' | 'status' | 'outcome'

export interface TimelineEvent {
  id: number
  kind: EventKind
  on: string
  data: EventData
}

export interface PriceHistory {
  currency: string
  points: { on: string; price: number }[]
  changes: { on: string; from: number; to: number; delta: number; pct: number }[]
}

export interface SubscriptionDetail {
  subscription: Subscription
  timeline: TimelineEvent[]
  price_history: PriceHistory
}

export interface SubscriptionList {
  today: string
  display_currency: string
  subscriptions: Subscription[]
}

export interface Brief {
  open: boolean
  due_on: string
  kind: 'renewal' | 'trial_end'
  days_until: number
  window_days: number
  resolved: DecisionKind | null
  hidden_until: string | null
  reason: string
  intended_outcome: string
  intended_until: string | null
  purpose_completed_on: string | null
  last_used_at: string | null
  days_since_use: number | null
  never_used: boolean
  days_subscribed: number
  price: { initial: number; current: number; increase: number; increase_pct: number; changes: number }
  paid_to_date: number
  last_note: { on: string; text: string } | null
  last_decision: { on: string; decision: DecisionKind; reason: string } | null
  difficulty: Difficulty
  dependents: { id: number; kind: DepKind; label: string }[]
}

export interface CheckpointEntry {
  subscription: Subscription
  brief: Brief
}

export interface CaseFact {
  basis: string
  text: string
}

export interface ChecklistItem {
  id: string
  kind: 'dependent' | 'content' | 'method'
  label: string
  detail: string
}

export interface Simulation {
  subscription_id: number
  name: string
  status: Status
  saved: {
    monthly: number
    annual: number
    display_currency: string
    native_monthly: number
    native_annual: number
    native_currency: string
  }
  first_charge_avoided_on: string | null
  access_until: string | null
  trial_ends: string | null
  lost_content: string[]
  dependents: Dependent[]
  reasons: {
    original: string
    intended_outcome: string
    current: { source: 'decision' | 'note'; on: string; text: string } | null
  }
  case: { summary: string; toward_cancelling: CaseFact[]; toward_keeping: CaseFact[] }
  difficulty: Difficulty
  manage_url: string
  checklist: ChecklistItem[]
  requires_checklist: boolean
  paid_to_date: number
  price: Brief['price']
}

export interface Overview {
  today: string
  display_currency: string
  totals: {
    monthly: number
    yearly: number
    trials_monthly: number
    active: number
    trials: number
    paused: number
    cancelled: number
    all: number
  }
  categories: { name: string; monthly: number; count: number; share: number }[]
  tape: TapeEntry[]
  trials: Subscription[]
  checkpoints: CheckpointEntry[]
  review: { count: number; due: boolean; last_review_on: string | null }
  price_rises: Subscription[]
}

export interface TapeEntry {
  on: string
  subscription_id: number
  name: string
  kind: 'renewal' | 'trial_end'
  amount: number
  currency: string
  amount_display: number
}

export interface CalendarEntry extends TapeEntry {
  past: boolean
}

export interface CalendarMonth {
  today: string
  year: number
  month: number
  display_currency: string
  entries: CalendarEntry[]
  total: number
  trial_total: number
}

export interface ReviewItem {
  subscription: Subscription
  signals: {
    purpose: { signal: string; on: string; text: string }
    usage: { days_idle: number; never_logged: boolean; text: string }
    rule: string
  }
}

export interface Review {
  today: string
  display_currency: string
  items: ReviewItem[]
  due: boolean
  last_review_on: string | null
  rule: string
  monthly_total: number
}

export interface MapNode {
  id: string
  type: 'subscription' | 'dependent'
  label: string
  subscription_id?: number
  status?: Status
  monthly_display?: number
  next_renewal?: string | null
  kind?: DepKind
  subscription_ids?: number[]
}

export interface DependencyMapData {
  display_currency: string
  nodes: MapNode[]
  edges: { from: string; to: string }[]
}

export interface Settings {
  email: string
  display_currency: string
  checkpoint_days: number
  trial_days: number
  stale_days: number
  review_every_days: number
  rates: Record<string, number>
  default_rates: Record<string, number>
  currencies: { code: string; name: string; symbol: string; decimals: number }[]
}

export interface ImportResult {
  imported: { id: number; name: string }[]
  replaced: { id: number; name: string }[]
  skipped: { index: number; name: string; reason: string }[]
  errors: { index: number; name: string | null; message: string }[]
}

export interface CsvCandidate {
  name: string
  price: number
  interval_every: number
  interval_unit: Unit
  first_seen: string
  last_seen: string
  charges: number
  confidence: 'high' | 'medium'
  sample: string
}

export interface CsvAnalysis {
  candidates: CsvCandidate[]
  rows_read: number
  rows_skipped: number
  date_format: string | null
}

export interface SubscriptionInput {
  name: string
  price: number
  currency: string
  interval_every: number
  interval_unit: Unit
  started: string
  trial_ends: string | null
  category: string
  payment_method: string
  manage_url: string
  reason: string
  intended_outcome: string
  intended_until: string | null
  cancellation_difficulty: Difficulty
  value_rating: number | null
  important_content: string[]
  dependents: { kind: DepKind; label: string; note: string }[]
}
