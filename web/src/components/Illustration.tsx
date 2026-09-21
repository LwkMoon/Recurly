/* Line drawings for the moments the product is quiet. One stroke weight, one accent. */
const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'square' as const }

export type IllustrationName = 'ledger' | 'timeline' | 'map' | 'clear' | 'error' | 'calendar'

export function Illustration({ name }: { name: IllustrationName }) {
  return (
    <svg viewBox="0 0 200 140" width="200" height="140" aria-hidden="true" className="illo" {...common}>
      {name === 'ledger' && (
        <>
          <rect x="52" y="34" width="96" height="64" transform="rotate(-7 100 66)" opacity=".35" />
          <rect x="52" y="34" width="96" height="64" transform="rotate(4 100 66)" opacity=".6" />
          <rect x="52" y="34" width="96" height="64" fill="var(--ground)" />
          <path d="M66 52h34" stroke="var(--accent)" strokeWidth="2" />
          <path d="M66 66h68M66 76h50" strokeDasharray="3 4" opacity=".7" />
          <path d="M52 108h96" strokeDasharray="1 5" opacity=".5" />
          <circle cx="128" cy="52" r="5" />
        </>
      )}
      {name === 'timeline' && (
        <>
          <path d="M70 18v46" />
          <path d="M70 64v58" strokeDasharray="3 5" opacity=".6" />
          <circle cx="70" cy="34" r="6" fill="var(--accent)" stroke="var(--accent)" />
          <circle cx="70" cy="80" r="5" opacity=".6" strokeDasharray="2 3" />
          <circle cx="70" cy="110" r="5" opacity=".35" strokeDasharray="2 3" />
          <path d="M88 32h52M88 42h34" opacity=".8" />
          <path d="M88 78h44M88 88h24" strokeDasharray="3 4" opacity=".5" />
        </>
      )}
      {name === 'map' && (
        <>
          <circle cx="100" cy="70" r="12" stroke="var(--accent)" strokeWidth="2" />
          <path d="M111 62l30-22M111 78l30 22M89 62L59 40M89 78l-30 22" strokeDasharray="3 5" opacity=".6" />
          <circle cx="148" cy="34" r="8" strokeDasharray="2 3" opacity=".6" />
          <circle cx="148" cy="106" r="8" strokeDasharray="2 3" opacity=".6" />
          <circle cx="52" cy="34" r="8" strokeDasharray="2 3" opacity=".45" />
          <circle cx="52" cy="106" r="8" strokeDasharray="2 3" opacity=".45" />
        </>
      )}
      {name === 'clear' && (
        <>
          <path d="M20 96h160" />
          <path d="M62 96a38 38 0 0 1 76 0" stroke="var(--accent)" strokeWidth="2" />
          <path d="M100 40v-10M66 52l-7-7M134 52l7-7M44 74l-9-4M156 74l9-4" opacity=".55" />
          <path d="M40 110h120M62 122h76" strokeDasharray="2 5" opacity=".4" />
        </>
      )}
      {name === 'error' && (
        <>
          <path d="M132 50A38 38 0 1 0 138 84" stroke="currentColor" />
          <path d="M132 50l-2 -14M132 50l14 2" />
          <path d="M92 66l8 8 16-16" opacity="0" />
          <path d="M100 58v20" stroke="var(--alert)" strokeWidth="2" />
          <circle cx="100" cy="88" r="1.5" fill="var(--alert)" stroke="var(--alert)" />
        </>
      )}
      {name === 'calendar' && (
        <>
          <rect x="50" y="34" width="100" height="76" />
          <path d="M50 54h100M76 26v16M124 26v16" />
          <path d="M66 70h10M92 70h10M118 70h10M66 86h10M92 86h10" opacity=".6" />
          <circle cx="126" cy="88" r="5" stroke="var(--accent)" strokeWidth="2" />
        </>
      )}
    </svg>
  )
}
