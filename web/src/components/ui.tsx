import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { useCountUp, useEscape } from '../lib/hooks'
import { DEP_LABEL, DIFFICULTY_LABEL, fmtMoney } from '../lib/format'
import type { DepKind, Difficulty, Status } from '../lib/types'
import { Icon, type IconName } from './Icon'
import { Illustration, type IllustrationName } from './Illustration'

/* ------------------------------------------------------------------ buttons */
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: 'md' | 'sm'
  icon?: IconName
  loading?: boolean
}

export function Button({ variant = 'secondary', size = 'md', icon, loading, children, className = '', disabled, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`btn btn--${variant} btn--${size} ${loading ? 'is-loading' : ''} ${className}`}
    >
      {icon && <Icon name={icon} size={size === 'sm' ? 15 : 17} />}
      {children && <span>{children}</span>}
    </button>
  )
}

export function LinkButton({
  to,
  variant = 'secondary',
  size = 'md',
  icon,
  children,
}: {
  to: string
  variant?: ButtonProps['variant']
  size?: ButtonProps['size']
  icon?: IconName
  children: ReactNode
}) {
  return (
    <Link to={to} className={`btn btn--${variant} btn--${size}`}>
      {icon && <Icon name={icon} size={size === 'sm' ? 15 : 17} />}
      <span>{children}</span>
    </Link>
  )
}

/* ------------------------------------------------------------------- fields */
type FieldShell = { label: string; hint?: string; error?: string | null; className?: string; optional?: boolean }

function FieldFrame({ id, label, hint, error, optional, className = '', children }: FieldShell & { id: string; children: ReactNode }) {
  return (
    <div className={`field ${error ? 'has-error' : ''} ${className}`}>
      <label htmlFor={id} className="field__label">
        {label}
        {optional && <span className="field__opt">optional</span>}
      </label>
      {children}
      {error ? (
        <p className="field__error" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="field__hint">{hint}</p>
      ) : null}
    </div>
  )
}

export function TextField({ label, hint, error, className, optional, ...rest }: FieldShell & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId()
  return (
    <FieldFrame id={id} {...{ label, hint, error, className, optional }}>
      <input id={id} className="input" {...rest} />
    </FieldFrame>
  )
}

export function TextArea({ label, hint, error, className, optional, ...rest }: FieldShell & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId()
  return (
    <FieldFrame id={id} {...{ label, hint, error, className, optional }}>
      <textarea id={id} className="input input--area" {...rest} />
    </FieldFrame>
  )
}

export function SelectField({
  label,
  hint,
  error,
  className,
  optional,
  children,
  ...rest
}: FieldShell & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId()
  return (
    <FieldFrame id={id} {...{ label, hint, error, className, optional }}>
      <span className="select">
        <select id={id} className="input" {...rest}>
          {children}
        </select>
        <Icon name="down" size={14} />
      </span>
    </FieldFrame>
  )
}

export function Segmented<T extends string | number>({
  label,
  value,
  onChange,
  options,
  size = 'md',
}: {
  label: string
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string; icon?: IconName }[]
  size?: 'md' | 'sm'
}) {
  return (
    <div role="radiogroup" aria-label={label} className={`seg seg--${size}`}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className={o.value === value ? 'is-on' : ''}
          onClick={() => onChange(o.value)}
        >
          {o.icon && <Icon name={o.icon} size={15} />}
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function RatingDots({ value, onChange, label = 'Value' }: { value: number | null; onChange?: (v: number | null) => void; label?: string }) {
  return (
    <span className="rating" role={onChange ? 'radiogroup' : 'img'} aria-label={`${label}: ${value ?? 'not rated'} of 5`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const on = value !== null && n <= value
        return onChange ? (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} of 5`}
            className={`rating__dot ${on ? 'is-on' : ''}`}
            onClick={() => onChange(value === n ? null : n)}
          />
        ) : (
          <span key={n} className={`rating__dot ${on ? 'is-on' : ''}`} />
        )
      })}
    </span>
  )
}

/* -------------------------------------------------------------- small marks */
export function Chip({ children, tone = 'default', icon }: { children: ReactNode; tone?: 'default' | 'accent' | 'alert' | 'trial'; icon?: IconName }) {
  return (
    <span className={`chip chip--${tone}`}>
      {icon && <Icon name={icon} size={13} />}
      {children}
    </span>
  )
}

export function StatusMark({ status }: { status: Status }) {
  if (status === 'trial')
    return (
      <Chip tone="trial" icon="hourglass">
        Trial
      </Chip>
    )
  if (status === 'paused')
    return (
      <Chip icon="pause">
        Paused
      </Chip>
    )
  if (status === 'cancelled') return <Chip>Cancelled</Chip>
  return null
}

export function DifficultyMark({ value }: { value: Difficulty }) {
  const icon: IconName = value === 'phone_call' ? 'phone' : value === 'annoying' ? 'alert' : 'check'
  return (
    <span className={`difficulty difficulty--${value}`}>
      <Icon name={icon} size={15} />
      {DIFFICULTY_LABEL[value]}
    </span>
  )
}

export function DepGlyph({ kind, size = 16 }: { kind: DepKind; size?: number }) {
  return <Icon name={kind} size={size} />
}

export function DepChip({ kind, label }: { kind: DepKind; label: string }) {
  return (
    <span className="dep-chip" title={DEP_LABEL[kind]}>
      <DepGlyph kind={kind} size={14} />
      {label}
    </span>
  )
}

/* -------------------------------------------------------------------- money */
export function Money({ amount, currency, whole }: { amount: number; currency: string; whole?: boolean }) {
  return <span className="num">{fmtMoney(amount, currency, { whole })}</span>
}

/** Counts up once. The final value is laid out invisibly first so nothing shifts while it runs. */
export function CountUp({ value, currency, whole = false }: { value: number; currency: string; whole?: boolean }) {
  const live = useCountUp(value)
  return (
    <span className="countup num" aria-label={fmtMoney(value, currency, { whole })}>
      <span className="countup__ghost" aria-hidden="true">
        {fmtMoney(value, currency, { whole })}
      </span>
      <span className="countup__live" aria-hidden="true">
        {fmtMoney(live, currency, { whole })}
      </span>
    </span>
  )
}

/* -------------------------------------------------------------------- pages */
export function PageHeader({
  title,
  lede,
  actions,
  back,
}: {
  title: ReactNode
  lede?: ReactNode
  actions?: ReactNode
  back?: { to: string; label: string }
}) {
  return (
    <header className="pagehead">
      {back && (
        <Link to={back.to} className="pagehead__back">
          <Icon name="back" size={15} />
          {back.label}
        </Link>
      )}
      <div className="pagehead__row">
        <div className="pagehead__text">
          <h1>{title}</h1>
          {lede && <p className="pagehead__lede">{lede}</p>}
        </div>
        {actions && <div className="pagehead__actions">{actions}</div>}
      </div>
    </header>
  )
}

export function Skeleton({ w = '100%', h = '1rem', r }: { w?: string; h?: string; r?: string }) {
  return <span className="skel" style={{ width: w, height: h, borderRadius: r }} aria-hidden="true" />
}

export function PageSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="page-skel" role="status" aria-label="Loading">
      <Skeleton w="38%" h="2.4rem" />
      <Skeleton w="56%" h="1rem" />
      <div className="page-skel__rows">
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} h="3.5rem" r="var(--r-2)" />
        ))}
      </div>
    </div>
  )
}

export function StateBlock({
  kind,
  title,
  children,
  action,
}: {
  kind: IllustrationName
  title: string
  children?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className={`state state--${kind}`}>
      <Illustration name={kind} />
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action && <div className="state__action">{action}</div>}
    </div>
  )
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message = error instanceof Error ? error.message : 'That request failed.'
  return (
    <StateBlock
      kind="error"
      title="This did not load"
      action={onRetry && <Button onClick={onRetry}>Try again</Button>}
    >
      {message}
    </StateBlock>
  )
}

/* ------------------------------------------------------------ modal, drawer */
export function Overlay({
  open,
  onClose,
  title,
  children,
  footer,
  side = false,
  wide = false,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  footer?: ReactNode
  side?: boolean
  wide?: boolean
}) {
  const panel = useRef<HTMLDivElement>(null)
  useEscape(onClose, open)
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    const first = panel.current?.querySelector<HTMLElement>('input, textarea, select, button:not(.overlay__close)')
    first?.focus()
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
      prev?.focus?.()
    }
  }, [open])
  if (!open) return null
  return createPortal(
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`overlay__panel ${side ? 'overlay__panel--side' : ''} ${wide ? 'overlay__panel--wide' : ''}`}
      >
        <div className="overlay__head">
          <h2>{title}</h2>
          <button type="button" className="overlay__close" aria-label="Close" onClick={onClose}>
            <Icon name="close" size={18} />
          </button>
        </div>
        <div className="overlay__body">{children}</div>
        {footer && <div className="overlay__foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  onConfirm,
  onClose,
  busy,
}: {
  open: boolean
  title: string
  body: ReactNode
  confirmLabel: string
  onConfirm: () => void
  onClose: () => void
  busy?: boolean
}) {
  return (
    <Overlay
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Keep it
          </Button>
          <Button variant="danger" loading={busy} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="muted">{body}</p>
    </Overlay>
  )
}

/* ------------------------------------------------------------------- toasts */
type Toast = { id: number; message: string; tone: 'ok' | 'error' }
const ToastCtx = createContext<(message: string, tone?: Toast['tone']) => void>(() => {})
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const next = useRef(1)
  const push = useCallback((message: string, tone: Toast['tone'] = 'ok') => {
    const id = next.current++
    setToasts((t) => [...t, { id, message, tone }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'error' ? 6500 : 3800)
  }, [])
  const value = useMemo(() => push, [push])
  return (
    <ToastCtx.Provider value={value}>
      {children}
      {createPortal(
        <div className="toasts" role="status" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast toast--${t.tone}`}>
              <Icon name={t.tone === 'error' ? 'alert' : 'check'} size={16} />
              <span>{t.message}</span>
            </div>
          ))}
        </div>,
        document.body,
      )}
    </ToastCtx.Provider>
  )
}
