import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Header } from '../components/Layout'
import { MapCanvas, type MapDash, type MapPin, type MapView } from '../components/MapView'
import { QrCode } from '../components/QrCode'
import { GiftIcon, SymbolBadge, symbolOf } from '../components/Symbols'
import { useFullscreen, useWakeLock } from '../lib/screen'
import { CODE_RE, fetchState } from '../lib/tv'
import type { TvPlayer, TvState } from '../lib/tvTypes'
import type { LonLat, QType } from '../lib/types'
import { formatKm } from '../lib/util'
import type { World } from '../lib/world'

interface Props {
  code: string
  world: World | null
  onLeave: () => void
}

type Conn = 'connecting' | 'waiting' | 'ok' | 'error'

export function TvScreen({ code, world, onLeave }: Props) {
  const [state, setState] = useState<TvState | null>(null)
  const [conn, setConn] = useState<Conn>('connecting')
  const valid = CODE_RE.test(code)

  // Zustand jede Sekunde abholen
  useEffect(() => {
    if (!valid) return
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    let last = ''
    const tick = async () => {
      const ctrl = new AbortController()
      const to = setTimeout(() => ctrl.abort(), 4000)
      try {
        const s = await fetchState(code, ctrl.signal)
        if (!alive) return
        if (s === null) setConn('waiting')
        else {
          setConn('ok')
          const j = JSON.stringify(s)
          if (j !== last) {
            last = j
            setState(s)
          }
        }
      } catch {
        if (alive) setConn('error')
      } finally {
        clearTimeout(to)
        if (alive) timer = setTimeout(tick, 1000)
      }
    }
    void tick()
    return () => {
      alive = false
      if (timer) clearTimeout(timer)
    }
  }, [code, valid])

  useWakeLock()
  const [fs, toggleFs] = useFullscreen()

  const headerRight = (
    <>
      <span className="tv-code-label">
        Raum <strong>{code}</strong>
      </span>
      <button type="button" className="btn small on-red" onClick={toggleFs}>
        {fs ? 'Vollbild beenden' : 'Vollbild'}
      </button>
      <button type="button" className="btn small on-red" onClick={onLeave} aria-label="Fernseher-Modus verlassen">
        ×
      </button>
    </>
  )

  return (
    <div className="app tv">
      <Header right={headerRight} />
      <main className="tv-main">
        {!valid ? (
          <Centered>
            <p className="tv-big">Ungültiger Raumcode „{code}“.</p>
          </Centered>
        ) : !state ? (
          <Centered>
            <p className="tv-big">{conn === 'error' ? 'Keine Verbindung …' : 'Warte auf den Raum …'}</p>
            <p className="tv-mid">
              Raumcode <strong className="room-code big">{code}</strong>
            </p>
            <p className="tv-small">Stimmt der Code? Sobald der Raum offen ist, verbindet sich dieser Fernseher automatisch.</p>
          </Centered>
        ) : (
          <TvContent state={state} world={world} code={code} />
        )}
        {state && conn === 'error' && <div className="tv-conn">Verbindung unterbrochen …</div>}
      </main>
    </div>
  )
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="tv-center">{children}</div>
}

export function PlayerName({ p }: { p: TvPlayer | undefined }) {
  if (!p) return null
  return (
    <span className="tv-player">
      <SymbolBadge symbol={p.symbol} size={56} /> {p.name}
    </span>
  )
}

export interface RoomMap {
  pins: MapPin[]
  dashes: MapDash[]
  view: MapView | null
  target: { t: QType; g: LonLat[][]; land: string | null; r: number } | null
  gifts: LonLat[]
}

/** Kartendaten für Auflösung und Endstand (Fernseher und Mitspieler-Handys). */
export function roomMapProps(state: TvState, byId: Map<string, TvPlayer>): RoomMap {
  if (state.s === 'reveal') {
    const pins: MapPin[] = state.rows.map((r) => ({ id: r.id, at: r.at, symbol: byId.get(r.id)?.symbol ?? 0 }))
    const dashes: MapDash[] = state.rows.filter((r) => r.nearest && r.km > 0).map((r) => ({ from: r.at, to: r.nearest! }))
    const pts: LonLat[] = [...pins.map((p) => p.at), ...state.rows.flatMap((r) => (r.nearest ? [r.nearest] : []))]
    if (state.t !== 'c') pts.push(...state.g.flat())
    const view: MapView = { key: `r${state.k ?? ''}${state.n}-${state.q}`, points: pts, countryIds: state.t === 'c' && state.land ? [state.land] : [] }
    return { pins, dashes, view, target: { t: state.t, g: state.g, land: state.land, r: state.r }, gifts: [] }
  }
  if (state.s === 'final') {
    return { pins: [], dashes: [], view: { key: `f${state.gifts.length}`, points: state.gifts, countryIds: [] }, target: null, gifts: state.gifts }
  }
  return { pins: [], dashes: [], view: null, target: null, gifts: [] }
}

export function TvContent({ state, world, code, children }: { state: TvState; world: World | null; code?: string; children?: ReactNode }) {
  const byId = useMemo(() => new Map(state.players.map((p) => [p.id, p])), [state.players])

  const mapProps = useMemo(() => roomMapProps(state, byId), [state, byId])

  // Mitspiel-Raum: Der Fernseher zeigt QR-Code und Raumcode zum Beitreten
  if (state.s === 'lobby' && state.m === 'multi' && code) {
    const joinUrl = `${window.location.origin}/?join=${code}`
    return (
      <div className="tv-layout host-lobby">
        <div className="tv-col">
          <div className="tv-info">
            <p className="tv-meta">Gleich geht’s los!</p>
            <h2 className="tv-question">Macht mit!</h2>
            <p className="tv-small">
              Handy-Kamera auf den QR-Code richten – oder <strong>{window.location.host}</strong> öffnen und den Raumcode eingeben.
            </p>
            {state.players.length === 0 ? (
              <p className="tv-mid waiting">Noch niemand da …</p>
            ) : (
              <ul className="tv-players">
                {state.players.map((p) => (
                  <li key={p.id} className="done">
                    <PlayerName p={p} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <div className="host-join">
          <QrCode text={joinUrl} size={260} label={`QR-Code zum Beitreten in Raum ${code}`} />
          <p className="tv-mid">Raumcode</p>
          <p className="room-code big">{code}</p>
        </div>
      </div>
    )
  }

  let info
  if (state.s === 'lobby') {
    info = (
      <div className="tv-info">
        <p className="tv-meta">Gleich geht’s los!</p>
        <h2 className="tv-question">Wer ist dabei?</h2>
        <ul className="tv-players">
          {state.players.map((p, i) => (
            <li key={p.id}>
              <PlayerName p={{ ...p, name: p.name.trim() || `Spieler ${i + 1}` }} />
            </li>
          ))}
        </ul>
      </div>
    )
  } else if (state.s === 'question') {
    const cur = state.current ? byId.get(state.current) : undefined
    info = (
      <div className="tv-info">
        <p className="tv-meta">
          Frage {state.n} von {state.total} · {state.c}
        </p>
        <h2 className="tv-question">{state.q}</h2>
        {cur && (
          <p className="tv-turn">
            Jetzt dran: <PlayerName p={cur} />
          </p>
        )}
        <ul className="tv-players">
          {state.players.map((p) => {
            const done = state.done.includes(p.id)
            return (
              <li key={p.id} className={done ? 'done' : p.id === state.current ? 'current' : ''}>
                <PlayerName p={p} />
                <span className="tv-check">
                  {done ? '✓ hat getippt' : p.id === state.current ? 'tippt gerade …' : state.current ? 'wartet' : 'überlegt noch …'}
                </span>
              </li>
            )
          })}
        </ul>
      </div>
    )
  } else if (state.s === 'reveal') {
    info = (
      <div className="tv-info">
        <p className="tv-meta">
          Frage {state.n} von {state.total} · {state.c}
        </p>
        <p className="tv-q-small">{state.q}</p>
        <div className="answer tv-answer">
          <GiftIcon size={56} />
          <span>{state.a}</span>
        </div>
        {state.i && <p className="tv-small">{state.i}</p>}
        <ol className="ranking tv-ranking">
          {state.rows.map((r, i) => {
            const p = byId.get(r.id)
            return (
              <li key={r.id} className={`rank-row${r.km === 0 ? ' hit' : ''}`}>
                <span className="rank">{i + 1}.</span>
                <SymbolBadge symbol={p?.symbol ?? 0} size={48} />
                <span className="rname">{p?.name}</span>
                <span className="rkm">{r.km === 0 ? <strong className="bullseye">Volltreffer!</strong> : formatKm(r.km < 0 ? Infinity : r.km)}</span>
                <span className="rpts">+{r.pts}</span>
              </li>
            )
          })}
        </ol>
      </div>
    )
  } else {
    const max = Math.max(1, ...state.players.map((p) => p.score))
    const sorted = [...state.players].sort((a, b) => b.score - a.score)
    const win = state.winners.map((id) => byId.get(id)).filter((p): p is TvPlayer => !!p)
    info = (
      <div className="tv-info">
        <h2 className="tv-question">Endstand</h2>
        <p className="tv-winner">
          {win.length === 1 ? (
            <>
              <PlayerName p={win[0]} /> gewinnt!
            </>
          ) : (
            <>Gleichstand zwischen {win.map((w) => w.name).join(' und ')}!</>
          )}
        </p>
        <ul className="bars tv-bars">
          {sorted.map((p) => (
            <li key={p.id} className={state.winners.includes(p.id) ? 'top' : ''}>
              <SymbolBadge symbol={p.symbol} size={56} />
              <div className="bar-wrap">
                <div className="bar-label">
                  <span>{p.name}</span>
                  <strong>{p.score}</strong>
                </div>
                <div className="bar-track">
                  <div className="bar" style={{ width: `${(p.score / max) * 100}%`, background: symbolOf(p.symbol).color }} />
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    )
  }

  return (
    <div className="tv-layout">
      <div className="tv-col">
        {info}
        {children}
      </div>
      <div className="tv-map">
        <MapCanvas
          world={world}
          interactive={false}
          controls={false}
          markerScale={1.7}
          pins={mapProps.pins}
          dashes={mapProps.dashes}
          target={mapProps.target}
          gifts={mapProps.gifts}
          view={mapProps.view}
        />
      </div>
    </div>
  )
}
