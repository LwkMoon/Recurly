/** An open ring with a dot where it stopped: a loop that remembers. */
export function LogoMark({ size = 26 }: { size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true">
      <path d="M24.16 12.2A9 9 0 1 1 19.8 7.84" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="19.8" cy="7.84" r="2.6" fill="var(--accent)" />
    </svg>
  )
}

export function Logo({ size = 26 }: { size?: number }) {
  return (
    <span className="logo">
      <LogoMark size={size} />
      <span className="logo__word">Recurly</span>
    </span>
  )
}
