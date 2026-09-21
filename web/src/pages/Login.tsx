import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import { useAuthStatus } from '../lib/queries'
import { useDocumentTitle } from '../lib/hooks'
import { Button, TextField } from '../components/ui'
import { Logo } from '../components/Logo'

export default function Login() {
  useDocumentTitle('Sign in')
  const qc = useQueryClient()
  const status = useAuthStatus()
  const [mode, setMode] = useState<'login' | 'register' | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  const firstRun = status.data ? !status.data.has_users : false
  const effective = mode ?? (firstRun ? 'register' : 'login')
  const canRegister = status.data?.signups_open ?? true

  const submit = useMutation({
    mutationFn: () => api.post<{ id: number; email: string }>(`/auth/${effective}`, { email, password }),
    onSuccess: (user) => {
      qc.setQueryData(['me'], user)
      qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'me' })
    },
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    submit.mutate()
  }

  return (
    <div className="login">
      <section className="login__form">
        <Logo size={30} />
        <div className="login__body">
          <h1>{effective === 'register' ? (firstRun ? 'Create the first account' : 'Create an account') : 'Sign in'}</h1>
          <p className="muted">
            {effective === 'register'
              ? 'Accounts live in this instance’s own database.'
              : 'Your records are kept in this instance’s own database.'}
          </p>
          <form onSubmit={onSubmit} className="login__fields">
            <TextField label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
            <TextField
              label="Password"
              type="password"
              autoComplete={effective === 'register' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              hint={effective === 'register' ? 'At least 10 characters.' : undefined}
              error={submit.error ? (submit.error as Error).message : null}
              required
            />
            <Button variant="primary" type="submit" loading={submit.isPending}>
              {effective === 'register' ? 'Create account' : 'Sign in'}
            </Button>
          </form>
          {!firstRun && canRegister && (
            <button type="button" className="login__switch" onClick={() => { submit.reset(); setMode(effective === 'login' ? 'register' : 'login') }}>
              {effective === 'login' ? 'Create an account' : 'I already have an account'}
            </button>
          )}
        </div>
      </section>

      <section className="login__aside" aria-hidden="true">
        <h2 className="login__claim">Don’t just track what you pay. Remember why you pay for it.</h2>
        <div className="specimen">
          <div className="specimen__head">
            <span className="specimen__name">Netflix</span>
            <span className="num muted">$15.99 monthly</span>
          </div>
          <p className="specimen__why">“Stranger Things. Watching the last season with my sister.”</p>
          <ol className="specimen__log">
            <li><span className="num">12 Jan</span> Subscribed</li>
            <li><span className="num">23 May</span> Price rose from $13.99 to $15.99</li>
            <li><span className="num">27 Aug</span> Kept: final season not finished</li>
            <li className="is-next"><span className="num">In 4 days</span> Renews. A decision is due.</li>
          </ol>
        </div>
      </section>
    </div>
  )
}
