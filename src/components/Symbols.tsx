import type { ReactElement } from 'react'

export interface SymbolDef {
  name: string
  color: string
  draw: ReactElement
}

const DARK = '#241416'

const santa = (
  <g>
    <circle cx="32" cy="34" r="12" fill="#f6d2b8" />
    <path d="M18 36 Q19 57 32 59 Q45 57 46 36 Q39 42 32 40 Q25 42 18 36Z" fill="#fff" stroke="#d62828" strokeWidth="1.5" />
    <path d="M23 42 Q28 37 32 40 Q36 37 41 42 Q36 44 32 42 Q28 44 23 42Z" fill="#fff" stroke="#e6c9c9" strokeWidth="0.8" />
    <circle cx="27" cy="33" r="1.9" fill={DARK} />
    <circle cx="37" cy="33" r="1.9" fill={DARK} />
    <circle cx="32" cy="37.5" r="2.3" fill="#e8907a" />
    <path d="M14 27 Q22 6 34 5 Q46 6 48 22 L50 27Z" fill="#d62828" />
    <circle cx="49" cy="22" r="4.5" fill="#fff" />
    <rect x="12" y="23" width="40" height="7" rx="3.5" fill="#fff" />
  </g>
)

const snowman = (
  <g>
    <circle cx="32" cy="45" r="14" fill="#fff" stroke="#2f7de1" strokeWidth="3" />
    <circle cx="32" cy="22" r="10" fill="#fff" stroke="#2f7de1" strokeWidth="3" />
    <rect x="25" y="1.5" width="14" height="10" rx="1.5" fill="#2f7de1" />
    <rect x="20" y="10" width="24" height="3.5" rx="1.75" fill="#2f7de1" />
    <circle cx="28.5" cy="20" r="1.7" fill={DARK} />
    <circle cx="35.5" cy="20" r="1.7" fill={DARK} />
    <path d="M32 23 L40 25.5 L32 26.5Z" fill="#e07a1f" />
    <rect x="22" y="30" width="20" height="4.5" rx="2.25" fill="#2f7de1" />
    <path d="M37 33 L39 41 L35 41Z" fill="#2f7de1" />
    <circle cx="32" cy="41" r="2" fill="#2f7de1" />
    <circle cx="32" cy="48" r="2" fill="#2f7de1" />
  </g>
)

const tree = (
  <g>
    <rect x="28" y="51" width="8" height="9" rx="1" fill="#8a5a3c" />
    <path d="M32 7 L45 23 L38 23 L49 37 L41 37 L54 52 L10 52 L23 37 L15 37 L26 23 L19 23Z" fill="#1f8a4c" />
    <circle cx="27" cy="30" r="2.6" fill="#fff" />
    <circle cx="38" cy="44" r="2.6" fill="#fff" />
    <circle cx="24" cy="46" r="2.6" fill="#fff" />
    <circle cx="36" cy="31" r="2" fill="#f2b705" />
    <path d="M32 1 L34 6 L39 6 L35 9 L36.5 14 L32 11 L27.5 14 L29 9 L25 6 L30 6Z" fill="#f2b705" stroke="#a87e00" strokeWidth="0.6" />
  </g>
)

const sleigh = (
  <g>
    <path d="M5 52 L48 52 Q59 52 58 42" fill="none" stroke="#7b3fe4" strokeWidth="4" strokeLinecap="round" />
    <path d="M16 52 L16 44 M38 52 L38 44" stroke="#7b3fe4" strokeWidth="3.5" strokeLinecap="round" />
    <path d="M8 30 Q8 26 12 26 L40 26 L40 14 Q40 10 44 10 L48 10 Q52 10 52 14 L52 40 Q52 45 47 45 L14 45 Q8 45 8 39Z" fill="#7b3fe4" />
    <path d="M12 35 L48 35" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" />
    <circle cx="46" cy="22" r="2.2" fill="#f2b705" />
  </g>
)

const reindeer = (
  <g>
    <g stroke="#5e3b22" strokeWidth="3.5" strokeLinecap="round" fill="none">
      <path d="M24 22 L18 7 M20 13 L11 10 M21 16 L27 7" />
      <path d="M40 22 L46 7 M44 13 L53 10 M43 16 L37 7" />
    </g>
    <ellipse cx="16" cy="28" rx="7" ry="3.5" transform="rotate(-25 16 28)" fill="#8a5a3c" />
    <ellipse cx="48" cy="28" rx="7" ry="3.5" transform="rotate(25 48 28)" fill="#8a5a3c" />
    <ellipse cx="32" cy="38" rx="13" ry="16" fill="#8a5a3c" />
    <ellipse cx="32" cy="48" rx="8.5" ry="7" fill="#c39a74" />
    <circle cx="26.5" cy="34" r="2.2" fill={DARK} />
    <circle cx="37.5" cy="34" r="2.2" fill={DARK} />
    <circle cx="32" cy="45" r="4.8" fill="#d62828" />
    <circle cx="30.6" cy="43.6" r="1.3" fill="#fff" opacity="0.8" />
  </g>
)

const gingerbread = (
  <g>
    <circle cx="32" cy="14" r="9.5" fill="#e07a1f" />
    <path
      d="M24 22 H40 Q52 22 54 28 Q55 34 48 34 L42 33 L42 40 L48 54 Q49 60 44 60 Q41 60 39 56 L32 46 L25 56 Q23 60 20 60 Q15 60 16 54 L22 40 L22 33 L16 34 Q9 34 10 28 Q12 22 24 22Z"
      fill="#e07a1f"
    />
    <g fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round">
      <path d="M14 26 Q15.5 29 14 31 M50 26 Q48.5 29 50 31" />
      <path d="M19 53 Q21.5 55 24 53 M40 53 Q42.5 55 45 53" />
      <path d="M28 17 Q32 20 36 17" />
    </g>
    <circle cx="28.5" cy="12" r="1.7" fill="#fff" />
    <circle cx="35.5" cy="12" r="1.7" fill="#fff" />
    <circle cx="32" cy="28" r="2.2" fill="#fff" />
    <circle cx="32" cy="36" r="2.2" fill="#fff" />
  </g>
)

const candyCane = (
  <g fill="none" strokeLinecap="round">
    <path d="M38 58 L38 21 Q38 8 27 8 Q17 8 17 19" stroke="#e83f8f" strokeWidth="13" />
    <path d="M38 58 L38 21 Q38 8 27 8 Q17 8 17 19" stroke="#fff" strokeWidth="8.5" />
    <path d="M38 58 L38 21 Q38 8 27 8 Q17 8 17 19" stroke="#e83f8f" strokeWidth="8.5" strokeDasharray="5 5" strokeLinecap="butt" />
  </g>
)

const bell = (
  <g>
    <circle cx="32" cy="52" r="5.5" fill="#a67c00" />
    <path d="M32 11 Q47 12 47 30 L48 42 Q53 44 53 48 L11 48 Q11 44 16 42 L17 30 Q17 12 32 11Z" fill="#d9a300" />
    <path d="M14 46 L50 46" stroke="#fff3c4" strokeWidth="2" strokeLinecap="round" />
    <path d="M24 22 Q25 16 30 15" fill="none" stroke="#fff3c4" strokeWidth="2.2" strokeLinecap="round" />
    <path d="M32 10 Q22 2 21 8 Q21 13 32 11 Q43 13 43 8 Q42 2 32 10Z" fill="#c8102e" />
    <circle cx="32" cy="10" r="2.6" fill="#a50d26" />
  </g>
)

export const SYMBOLS: SymbolDef[] = [
  { name: 'Weihnachtsmann', color: '#d62828', draw: santa },
  { name: 'Schneemann', color: '#2f7de1', draw: snowman },
  { name: 'Tannenbaum', color: '#1f8a4c', draw: tree },
  { name: 'Schlitten', color: '#7b3fe4', draw: sleigh },
  { name: 'Rentier', color: '#8a5a3c', draw: reindeer },
  { name: 'Lebkuchenmann', color: '#e07a1f', draw: gingerbread },
  { name: 'Zuckerstange', color: '#e83f8f', draw: candyCane },
  { name: 'Glocke', color: '#d9a300', draw: bell },
]

export function symbolOf(i: number): SymbolDef {
  return SYMBOLS[((i % SYMBOLS.length) + SYMBOLS.length) % SYMBOLS.length]!
}

/** Symbol in einem runden Abzeichen (für Listen und Buttons). */
export function SymbolBadge({ symbol, size = 40, title }: { symbol: number; size?: number; title?: string }) {
  const s = symbolOf(symbol)
  return (
    <svg width={size} height={size} viewBox="-4 -4 72 72" role="img" aria-label={title ?? s.name} className="symbol-badge">
      <circle cx="32" cy="32" r="34" fill="#fff" stroke={s.color} strokeWidth="3" />
      <g transform="translate(6 6) scale(0.8125)">{s.draw}</g>
    </svg>
  )
}

/** Symbol in Kartenkoordinaten (Bildschirmpixel), zentriert auf (0,0). */
export function SymbolGlyph({ symbol, size }: { symbol: number; size: number }) {
  const s = symbolOf(symbol)
  const k = size / 64
  return <g transform={`translate(${-size / 2} ${-size / 2}) scale(${k})`}>{s.draw}</g>
}

/** Geschenk-Symbol, zentriert auf (0,0), Unterkante bei y=size/2. */
export function GiftGlyph({ size = 28 }: { size?: number }) {
  const k = size / 64
  return (
    <g transform={`translate(${-size / 2} ${-size / 2}) scale(${k})`} className="gift">
      <rect x="8" y="26" width="48" height="34" rx="3" fill="#f2b705" stroke={DARK} strokeWidth="2.5" />
      <rect x="4" y="18" width="56" height="12" rx="3" fill="#ffd34d" stroke={DARK} strokeWidth="2.5" />
      <rect x="27" y="18" width="10" height="42" fill="#c8102e" stroke={DARK} strokeWidth="2" />
      <path d="M32 18 Q20 2 14 8 Q10 15 32 18 Q54 15 50 8 Q44 2 32 18Z" fill="#c8102e" stroke={DARK} strokeWidth="2.5" strokeLinejoin="round" />
    </g>
  )
}

export function GiftIcon({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox={`${-size / 2} ${-size / 2} ${size} ${size}`} aria-hidden="true">
      <GiftGlyph size={size} />
    </svg>
  )
}
