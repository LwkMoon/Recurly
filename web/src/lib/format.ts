import type { Difficulty, DepKind, Subscription } from './types'

export function parseISO(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function toISO(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function todayISO(): string {
  return toISO(new Date())
}

export function addDays(iso: string, n: number): string {
  const d = parseISO(iso)
  d.setDate(d.getDate() + n)
  return toISO(d)
}

export function daysBetween(a: string, b: string): number {
  return Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / 86_400_000)
}

export function fmtDate(iso: string | null | undefined, opts: { year?: boolean; weekday?: boolean } = {}): string {
  if (!iso) return ''
  const d = parseISO(iso)
  const sameYear = d.getFullYear() === new Date().getFullYear()
  return d.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    weekday: opts.weekday ? 'short' : undefined,
    year: opts.year ?? !sameYear ? 'numeric' : undefined,
  })
}

export function fmtMonth(year: number, month: number): string {
  return new Date(year, month - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
}

const cache = new Map<string, Intl.NumberFormat>()
export function fmtMoney(amount: number, currency: string, opts: { whole?: boolean } = {}): string {
  const key = `${currency}:${opts.whole ? 0 : 'auto'}`
  let f = cache.get(key)
  if (!f) {
    f = new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
      ...(opts.whole ? { maximumFractionDigits: 0, minimumFractionDigits: 0 } : {}),
    })
    cache.set(key, f)
  }
  return f.format(amount)
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`
}

export function inDays(n: number | null): string {
  if (n === null) return ''
  if (n === 0) return 'today'
  if (n === 1) return 'tomorrow'
  if (n < 0) return `${plural(-n, 'day')} ago`
  return `in ${plural(n, 'day')}`
}

export function agoDays(n: number | null): string {
  if (n === null) return 'never'
  if (n === 0) return 'today'
  return `${plural(n, 'day')} ago`
}

export function cycleWord(s: Pick<Subscription, 'cycle_label'>): string {
  return s.cycle_label
}

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: 'Easy to cancel',
  annoying: 'Annoying to cancel',
  phone_call: 'Needs a phone call',
}

export const DEP_LABEL: Record<DepKind, string> = {
  person: 'Person',
  project: 'Project',
  files: 'Files',
  storage: 'Storage',
  other: 'Other',
}

export function isoWeekdayIndex(d: Date): number {
  return (d.getDay() + 6) % 7
}
