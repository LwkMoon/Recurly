import { fmtMoney, plural } from '../lib/format'
import { useReveal } from '../lib/hooks'
import type { Overview } from '../lib/types'

/** One hue, stepped in strength. Category is told by position and label, not by colour. */
export function CategoryBars({ categories, currency }: { categories: Overview['categories']; currency: string }) {
  const ref = useReveal<HTMLUListElement>()
  return (
    <ul className="cats" ref={ref}>
      {categories.map((c, i) => (
        <li key={c.name} className="cats__row" style={{ '--i': i, '--w': `${Math.max(2, c.share * 100)}%`, '--strength': Math.max(0.28, 1 - i * 0.14) } as React.CSSProperties}>
          <div className="cats__meta">
            <span className="cats__name">{c.name}</span>
            <span className="cats__count faint">{plural(c.count, 'subscription')}</span>
            <span className="cats__amount num">{fmtMoney(c.monthly, currency)}</span>
          </div>
          <div className="cats__track">
            <span className="cats__fill" />
          </div>
        </li>
      ))}
    </ul>
  )
}
