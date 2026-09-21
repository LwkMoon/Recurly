import { createContext, useCallback, useContext, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { todayISO } from '../lib/format'
import { useCreateSubscription, useSettings, useSubscriptions, useUpdateSubscription } from '../lib/queries'
import type { DepKind, Difficulty, Subscription, SubscriptionInput, Unit } from '../lib/types'
import { Icon } from './Icon'
import { Button, Overlay, RatingDots, Segmented, SelectField, TextArea, TextField, useToast } from './ui'

type Ctx = { openNew: () => void; openEdit: (s: Subscription) => void }
const DrawerCtx = createContext<Ctx>({ openNew: () => {}, openEdit: () => {} })
export const useSubscriptionDrawer = () => useContext(DrawerCtx)

export function DrawerProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ open: boolean; editing: Subscription | null }>({ open: false, editing: null })
  const openNew = useCallback(() => setState({ open: true, editing: null }), [])
  const openEdit = useCallback((s: Subscription) => setState({ open: true, editing: s }), [])
  const close = useCallback(() => setState((s) => ({ ...s, open: false })), [])
  const value = useMemo(() => ({ openNew, openEdit }), [openNew, openEdit])
  return (
    <DrawerCtx.Provider value={value}>
      {children}
      <Overlay
        open={state.open}
        onClose={close}
        side
        title={state.editing ? `Edit ${state.editing.name}` : 'Add subscription'}
        footer={
          <>
            <Button variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="subscription-form" id="subscription-submit">
              {state.editing ? 'Save changes' : 'Add subscription'}
            </Button>
          </>
        }
      >
        {state.open && <SubscriptionForm key={state.editing?.id ?? 'new'} editing={state.editing} onDone={close} />}
      </Overlay>
    </DrawerCtx.Provider>
  )
}

const UNITS: Unit[] = ['day', 'week', 'month', 'year']
const KINDS: { value: DepKind; label: string }[] = [
  { value: 'person', label: 'Person' },
  { value: 'project', label: 'Project' },
  { value: 'files', label: 'Files' },
  { value: 'storage', label: 'Storage' },
  { value: 'other', label: 'Other' },
]

interface Draft {
  name: string
  price: string
  currency: string
  every: string
  unit: Unit
  started: string
  isTrial: boolean
  trialEnds: string
  category: string
  payment: string
  url: string
  reason: string
  outcome: string
  until: string
  difficulty: Difficulty
  rating: number | null
  content: string[]
  dependents: { kind: DepKind; label: string; note: string }[]
  priceFrom: string
}

function TagInput({ label, values, onChange, hint }: { label: string; values: string[]; onChange: (v: string[]) => void; hint?: string }) {
  const [text, setText] = useState('')
  const add = () => {
    const v = text.trim().replace(/,$/, '')
    if (v && !values.includes(v)) onChange([...values, v])
    setText('')
  }
  return (
    <div className="field">
      <label className="field__label">
        {label}
        <span className="field__opt">optional</span>
      </label>
      <div className="tags">
        {values.map((v) => (
          <span key={v} className="tag">
            {v}
            <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(values.filter((x) => x !== v))}>
              <Icon name="close" size={12} />
            </button>
          </span>
        ))}
        <input
          className="tags__input"
          value={text}
          aria-label={label}
          placeholder={values.length ? '' : 'Type and press Enter'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault()
              add()
            } else if (e.key === 'Backspace' && !text && values.length) onChange(values.slice(0, -1))
          }}
          onBlur={add}
        />
      </div>
      {hint && <p className="field__hint">{hint}</p>}
    </div>
  )
}

function SubscriptionForm({ editing, onDone }: { editing: Subscription | null; onDone: () => void }) {
  const navigate = useNavigate()
  const toast = useToast()
  const settings = useSettings()
  const subs = useSubscriptions()
  const create = useCreateSubscription()
  const update = useUpdateSubscription(editing?.id ?? 0)
  const [error, setError] = useState<string | null>(null)

  const currencies = settings.data?.currencies ?? [{ code: 'USD', name: 'US dollar', symbol: '$', decimals: 2 }]
  const categories = useMemo(
    () => [...new Set((subs.data?.subscriptions ?? []).map((s) => s.category).filter(Boolean))].sort(),
    [subs.data],
  )

  const [d, setD] = useState<Draft>(() =>
    editing
      ? {
          name: editing.name,
          price: String(editing.price),
          currency: editing.currency,
          every: String(editing.interval_every),
          unit: editing.interval_unit,
          started: editing.started,
          isTrial: !!editing.trial_ends,
          trialEnds: editing.trial_ends ?? '',
          category: editing.category,
          payment: editing.payment_method,
          url: editing.manage_url,
          reason: editing.reason,
          outcome: editing.intended_outcome,
          until: editing.intended_until ?? '',
          difficulty: editing.cancellation_difficulty,
          rating: editing.value_rating,
          content: editing.important_content,
          dependents: editing.dependents.map(({ kind, label, note }) => ({ kind, label, note })),
          priceFrom: todayISO(),
        }
      : {
          name: '',
          price: '',
          currency: settings.data?.display_currency ?? 'USD',
          every: '1',
          unit: 'month',
          started: todayISO(),
          isTrial: false,
          trialEnds: '',
          category: '',
          payment: '',
          url: '',
          reason: '',
          outcome: '',
          until: '',
          difficulty: 'easy',
          rating: null,
          content: [],
          dependents: [],
          priceFrom: todayISO(),
        },
  )
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setD((prev) => ({ ...prev, [key]: value }))

  const priceChanged = editing && Number(d.price) !== editing.price && d.price !== ''
  const every = Math.max(1, Number(d.every) || 1)
  const busy = create.isPending || update.isPending

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const price = Number(d.price)
    if (!d.name.trim()) return setError('Give the subscription a name.')
    if (d.price === '' || Number.isNaN(price) || price < 0) return setError('Enter the price as a number, 0 or more.')
    if (d.isTrial && !d.trialEnds) return setError('Set the date the trial ends.')

    const body: SubscriptionInput = {
      name: d.name.trim(),
      price,
      currency: d.currency,
      interval_every: every,
      interval_unit: d.unit,
      started: d.started,
      trial_ends: d.isTrial ? d.trialEnds : null,
      category: d.category.trim(),
      payment_method: d.payment.trim(),
      manage_url: d.url.trim(),
      reason: d.reason.trim(),
      intended_outcome: d.outcome.trim(),
      intended_until: d.until || null,
      cancellation_difficulty: d.difficulty,
      value_rating: d.rating,
      important_content: d.content,
      dependents: d.dependents.filter((x) => x.label.trim()).map((x) => ({ ...x, label: x.label.trim() })),
    }
    try {
      if (editing) {
        const { currency: _currency, ...rest } = body
        void _currency
        await update.mutateAsync({ ...rest, ...(priceChanged ? { price_effective_on: d.priceFrom } : {}) })
        toast('Changes saved.')
      } else {
        const created = await create.mutateAsync(body)
        toast('Subscription added.')
        navigate(`/subscriptions/${created.subscription.id}`)
      }
      onDone()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <form id="subscription-form" className="sform" onSubmit={onSubmit} noValidate>
      <fieldset className="sform__group">
        <legend>The subscription</legend>
        <TextField label="Name" value={d.name} onChange={(e) => set('name', e.target.value)} placeholder="Netflix" required maxLength={80} />
        <div className="sform__row sform__row--price">
          <TextField label="Price" inputMode="decimal" value={d.price} onChange={(e) => set('price', e.target.value)} placeholder="15.99" required />
          <SelectField
            label="Currency"
            value={d.currency}
            disabled={!!editing}
            onChange={(e) => set('currency', e.target.value)}
            hint={editing ? 'Fixed once created.' : undefined}
          >
            {currencies.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code}
              </option>
            ))}
          </SelectField>
        </div>
        {priceChanged && (
          <TextField
            label="New price applies from"
            type="date"
            value={d.priceFrom}
            onChange={(e) => set('priceFrom', e.target.value)}
            hint={`Logged as a price change from ${editing?.price} to ${d.price}.`}
          />
        )}
        <div className="sform__row">
          <TextField label="Billed every" type="number" min={1} max={365} value={d.every} onChange={(e) => set('every', e.target.value)} />
          <SelectField label="Unit" value={d.unit} onChange={(e) => set('unit', e.target.value as Unit)}>
            {UNITS.map((u) => (
              <option key={u} value={u}>
                {every === 1 ? u : `${u}s`}
              </option>
            ))}
          </SelectField>
        </div>
        <TextField label="Started" type="date" value={d.started} onChange={(e) => set('started', e.target.value)} required />
        <label className="check">
          <input type="checkbox" checked={d.isTrial} onChange={(e) => set('isTrial', e.target.checked)} />
          <span>This is a free trial. The price above is what it converts to.</span>
        </label>
        {d.isTrial && <TextField label="Trial ends" type="date" value={d.trialEnds} onChange={(e) => set('trialEnds', e.target.value)} min={d.started} />}
        <div className="sform__row">
          <div className="field">
            <label className="field__label" htmlFor="sub-cat">
              Category<span className="field__opt">optional</span>
            </label>
            <input id="sub-cat" className="input" list="sub-cats" value={d.category} onChange={(e) => set('category', e.target.value)} placeholder="Streaming" maxLength={40} />
            <datalist id="sub-cats">
              {categories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
          <TextField label="Paid with" optional value={d.payment} onChange={(e) => set('payment', e.target.value)} placeholder="Visa ending 4417" maxLength={80} />
        </div>
        <TextField label="Where to cancel" optional type="url" value={d.url} onChange={(e) => set('url', e.target.value)} placeholder="https://" />
      </fieldset>

      <fieldset className="sform__group">
        <legend>The reason</legend>
        <TextArea
          label="Why you subscribed"
          value={d.reason}
          onChange={(e) => set('reason', e.target.value)}
          placeholder="Stranger Things. Watching the last season with my sister."
          hint="This is what you will be shown before it renews. Write it for the version of you who has forgotten."
          maxLength={2000}
        />
        <TextField label="What it should achieve" optional value={d.outcome} onChange={(e) => set('outcome', e.target.value)} placeholder="Until the final season is finished" maxLength={500} />
        <TextField
          label="Intended to end by"
          optional
          type="date"
          value={d.until}
          onChange={(e) => set('until', e.target.value)}
          hint="Recurly uses this date to notice when the purpose is over and you are still paying."
        />
      </fieldset>

      <fieldset className="sform__group">
        <legend>What depends on it</legend>
        {d.dependents.map((dep, i) => (
          <div key={i} className="sform__dep">
            <SelectField
              label="Kind"
              value={dep.kind}
              onChange={(e) => set('dependents', d.dependents.map((x, j) => (j === i ? { ...x, kind: e.target.value as DepKind } : x)))}
            >
              {KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </SelectField>
            <TextField
              label="Name"
              value={dep.label}
              placeholder="Sister, family photos, client wiki"
              onChange={(e) => set('dependents', d.dependents.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
              maxLength={80}
            />
            <button type="button" className="iconbtn" aria-label="Remove dependent" onClick={() => set('dependents', d.dependents.filter((_, j) => j !== i))}>
              <Icon name="trash" size={16} />
            </button>
          </div>
        ))}
        <div>
          <Button size="sm" icon="plus" onClick={() => set('dependents', [...d.dependents, { kind: 'person', label: '', note: '' }])}>
            Add a person, project or file set
          </Button>
        </div>
        <TagInput label="Content you would lose" values={d.content} onChange={(v) => set('content', v)} hint="Watchlists, libraries, saved files. Each one becomes a step in the cancellation checklist." />
      </fieldset>

      <fieldset className="sform__group">
        <legend>Cancelling, and what it is worth</legend>
        <div className="field">
          <span className="field__label">How hard is it to cancel?</span>
          <Segmented
            label="Cancellation difficulty"
            value={d.difficulty}
            onChange={(v) => set('difficulty', v)}
            options={[
              { value: 'easy', label: 'Easy' },
              { value: 'annoying', label: 'Annoying' },
              { value: 'phone_call', label: 'Phone call' },
            ]}
          />
        </div>
        <div className="field">
          <span className="field__label">
            What it is worth to you<span className="field__opt">optional</span>
          </span>
          <RatingDots value={d.rating} onChange={(v) => set('rating', v)} />
        </div>
      </fieldset>

      {error && (
        <p className="sform__error" role="alert">
          {error}
        </p>
      )}
      {busy && <span className="sr-only">Saving</span>}
    </form>
  )
}
