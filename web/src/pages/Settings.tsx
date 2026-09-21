import { useState, type FormEvent } from 'react'
import { Button, ErrorState, PageHeader, PageSkeleton, SelectField, TextField, useToast } from '../components/ui'
import { useDocumentTitle } from '../lib/hooks'
import { useSettings, useUpdateSettings } from '../lib/queries'
import type { Settings as SettingsData } from '../lib/types'

function Form({ data }: { data: SettingsData }) {
  const toast = useToast()
  const save = useUpdateSettings()
  const [currency, setCurrency] = useState(data.display_currency)
  const [nums, setNums] = useState({
    checkpoint_days: String(data.checkpoint_days),
    trial_days: String(data.trial_days),
    stale_days: String(data.stale_days),
    review_every_days: String(data.review_every_days),
  })
  const [rates, setRates] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(data.rates).map(([k, v]) => [k, String(v)])))
  const [error, setError] = useState<string | null>(null)

  const setNum = (k: keyof typeof nums) => (e: React.ChangeEvent<HTMLInputElement>) => setNums((n) => ({ ...n, [k]: e.target.value }))
  const others = data.currencies.filter((c) => c.code !== 'USD')

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const parsedRates: Record<string, number> = {}
    for (const [code, text] of Object.entries(rates)) {
      const n = Number(text)
      if (!Number.isFinite(n) || n <= 0) {
        setError(`The rate for ${code} must be a number above zero.`)
        return
      }
      parsedRates[code] = n
    }
    try {
      await save.mutateAsync({
        display_currency: currency,
        checkpoint_days: Number(nums.checkpoint_days),
        trial_days: Number(nums.trial_days),
        stale_days: Number(nums.stale_days),
        review_every_days: Number(nums.review_every_days),
        rates: parsedRates,
      })
      toast('Settings saved.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not save.')
    }
  }

  return (
    <form className="settings" onSubmit={submit}>
      <section className="block">
        <div className="block__head">
          <h2>Currency</h2>
        </div>
        <p className="muted small">Totals and the calendar are shown in this currency. Each subscription is still stored in the currency you pay it in.</p>
        <SelectField label="Show totals in" value={currency} onChange={(e) => setCurrency(e.target.value)}>
          {data.currencies.map((c) => (
            <option key={c.code} value={c.code}>
              {c.code}, {c.name}
            </option>
          ))}
        </SelectField>
        <details className="rates">
          <summary>Exchange rates</summary>
          <p className="muted small">
            Recurly never calls out to a rates service. These are fixed figures, units of each currency per 1 USD, and they will drift. Set your own.
          </p>
          <div className="rates__grid">
            {others.map((c) => (
              <label key={c.code} className="rates__row">
                <span>
                  <strong>{c.code}</strong> <span className="faint">{c.name}</span>
                </span>
                <input
                  className="input num"
                  inputMode="decimal"
                  value={rates[c.code] ?? ''}
                  onChange={(e) => setRates((r) => ({ ...r, [c.code]: e.target.value }))}
                  aria-label={`${c.code} per 1 USD`}
                />
              </label>
            ))}
          </div>
        </details>
      </section>

      <section className="block">
        <div className="block__head">
          <h2>When Recurly speaks up</h2>
        </div>
        <div className="settings__nums">
          <TextField label="Renewal decision opens" type="number" min={1} max={60} value={nums.checkpoint_days} onChange={setNum('checkpoint_days')} hint="Days before a renewal." />
          <TextField label="Trial decision opens" type="number" min={1} max={30} value={nums.trial_days} onChange={setNum('trial_days')} hint="Days before a trial converts." />
          <TextField label="Counts as unused after" type="number" min={7} max={365} value={nums.stale_days} onChange={setNum('stale_days')} hint="Days without a logged use." />
          <TextField label="Ask “why do I still have this” every" type="number" min={7} max={365} value={nums.review_every_days} onChange={setNum('review_every_days')} hint="Days between reviews." />
        </div>
      </section>

      {error && (
        <p className="sform__error" role="alert">
          {error}
        </p>
      )}
      <div className="settings__save">
        <Button variant="primary" type="submit" loading={save.isPending}>
          Save settings
        </Button>
      </div>

      <section className="block about">
        <div className="block__head">
          <h2>Where your data lives</h2>
        </div>
        <p className="muted small">
          Signed in as <strong>{data.email}</strong>. Everything is stored in the database of the server running this page. There is no analytics, no tracking, and no outside service is contacted.
        </p>
      </section>
    </form>
  )
}

export default function Settings() {
  useDocumentTitle('Settings')
  const { data, error, isLoading, refetch } = useSettings()
  if (isLoading) return <PageSkeleton rows={4} />
  if (error || !data) return <ErrorState error={error} onRetry={() => refetch()} />
  return (
    <div>
      <PageHeader title="Settings" />
      <Form data={data} />
    </div>
  )
}
