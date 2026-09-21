import { useEffect, useState, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import { useOverview } from '../lib/queries'
import { Icon, type IconName } from './Icon'
import { Logo } from './Logo'

type Item = { to: string; label: string; icon: IconName; end?: boolean; badge?: number; badgeTone?: 'alert' | 'plain' }

export function Shell({ email, children }: { email: string; children: ReactNode }) {
  const qc = useQueryClient()
  const { data } = useOverview()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)

  useEffect(() => setOpen(false), [pathname])

  const decisions = data?.checkpoints.length ?? 0
  const review = data?.review.due ? data.review.count : 0

  const groups: Item[][] = [
    [
      { to: '/', label: 'Overview', icon: 'overview', end: true },
      { to: '/subscriptions', label: 'Subscriptions', icon: 'list' },
      { to: '/calendar', label: 'Calendar', icon: 'calendar' },
    ],
    [
      { to: '/decisions', label: 'Decisions', icon: 'checkpoint', badge: decisions, badgeTone: 'alert' },
      { to: '/dependencies', label: 'Dependencies', icon: 'map' },
      { to: '/review', label: 'Still here?', icon: 'loop', badge: review, badgeTone: 'plain' },
    ],
    [
      { to: '/passports', label: 'Passports', icon: 'passport' },
      { to: '/settings', label: 'Settings', icon: 'settings' },
    ],
  ]

  async function signOut() {
    try {
      await api.post('/auth/logout')
    } finally {
      qc.setQueryData(['me'], null)
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' && q.queryKey[0] !== 'auth-status' })
    }
  }

  return (
    <div className="shell">
      <div className="topbar">
        <Logo size={22} />
        <button type="button" className="topbar__menu" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <Icon name={open ? 'close' : 'menu'} size={20} />
        </button>
      </div>

      <aside className={`rail ${open ? 'is-open' : ''}`}>
        <div className="rail__brand">
          <Logo />
        </div>
        <nav className="rail__nav" aria-label="Main">
          {groups.map((group, i) => (
            <ul key={i} className="rail__group">
              {group.map((item) => (
                <li key={item.to}>
                  <NavLink to={item.to} end={item.end} className={({ isActive }) => `navlink ${isActive ? 'is-active' : ''}`}>
                    <Icon name={item.icon} size={18} />
                    <span>{item.label}</span>
                    {item.badge ? <span className={`navlink__badge navlink__badge--${item.badgeTone}`}>{item.badge}</span> : null}
                  </NavLink>
                </li>
              ))}
            </ul>
          ))}
        </nav>
        <div className="rail__foot">
          <span className="rail__user" title={email}>
            {email}
          </span>
          <button type="button" className="rail__signout" onClick={signOut} aria-label="Sign out" title="Sign out">
            <Icon name="logout" size={17} />
          </button>
        </div>
      </aside>

      <main className="main" id="main">
        <div className="page" key={pathname}>
          {children}
        </div>
      </main>
    </div>
  )
}
