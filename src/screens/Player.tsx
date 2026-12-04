import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useConfirm } from '../components/Confirm'
import { Shell } from '../components/Layout'
import { MapCanvas } from '../components/MapView'
import { GiftIcon, SYMBOLS, SymbolBadge, symbolOf } from '../components/Symbols'
import { askNext, joinRoom, leaveRoom, randomPid, randomPlayerToken, sendGuess, K_PLAYER_SESSION, type PlayerSession } from '../lib/room'
import { useWakeLock } from '../lib/screen'
import { fetchState } from '../lib/tv'
import type { TvPlayer, TvState } from '../lib/tvTypes'
import type { LonLat } from '../lib/types'
import { formatKm, loadJson, saveJson } from '../lib/util'
import type { World } from '../lib/world'
import { roomMapProps } from './Tv'

const K_ME = 'woliegts.me.v1'
const K_MYGUESS = 'woliegts.myguess.v1'
const MAX_PLAYERS = 8
/** So lange nach dem Beitritt gilt „noch nicht in der Liste“ als normal. */
const JOIN_GRACE_MS = 10000

type Conn = 'connecting' | 'ok' | 'missing' | 'error'
type QState = Extract<TvState, { s: 'question' }>
type RState = Extract<TvState, { s: 'reveal' }>
type FState = Extract<TvState, { s: 'final' }>

const errText = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Das hat nicht geklappt. Bitte nochmal versuchen.')

/** Holt den öffentlichen Spielstand jede Sekunde (im Hintergrund seltener). */
function useRoomState(code: string) {
  const [state, setState] = useState<TvState | null>(null)
  const [conn, setConn] = useState<Conn>('connecting')
  const tickRef = useRef<() => void>(() => {})
  useEffect(() => {
    let alive = true
    let busy = false
    let missing = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let last = ''
    const tick = async () => {
      if (busy || !alive) return
      busy = true
      if (timer) clearTimeout(timer)
      const ctrl = new AbortController()
      const to = setTimeout(() => ctrl.abort(), 5000)
      try {
        const s = await fetchState(code, ctrl.signal)
        if (!alive) return
        missing = s === null
        if (s === null) setConn('missing')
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
        busy = false
        // Raum weg oder Handy im Hintergrund: seltener nachfragen
        if (alive) timer = setTimeout(tick, document.visibilityState !== 'visible' ? 4000 : missing ? 5000 : 1000)
      }
    }
    tickRef.current = () => void tick()
    const onVis = () => {
      if (document.visibilityState === 'visible') void tick()
    }
    document.addEventListener('visibilitychange', onVis)
    void tick()
    return () => {
      alive = false
      if (timer) clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [code])
  const refresh = useCallback(() => tickRef.current(), [])
  return { state, conn, refresh }
}

interface Props {
  world: World | null
  code: string
  onExit: () => void
}

export function PlayerScreen({ world, code, onExit }: Props) {
  const ask = useConfirm()
  useWakeLock()
  const [session, setSession] = useState<PlayerSession | null>(() => {
    const s = loadJson<PlayerSession | null>(K_PLAYER_SESSION, null)
    return s && s.code === code ? s : null
  })
  const [editing, setEditing] = useState(false)
  const { state, conn, refresh } = useRoomState(code)

  const joined = (s: PlayerSession) => {
    saveJson(K_PLAYER_SESSION, s)
    setSession(s)
    setEditing(false)
    refresh()
  }
  const exit = () => {
    saveJson(K_PLAYER_SESSION, null)
    saveJson(K_MYGUESS, null)
    onExit()
  }
  const leave = async () => {
    if (!(await ask('Raum verlassen? Deine Punkte zählen dann nicht mehr.', { ok: 'Verlassen', danger: true }))) return
    if (session) void leaveRoom(session).catch(() => {})
    exit()
  }

  const headerRight = (
    <>
      <span className="tv-code-label">
        <span className="wide-only">Raum </span>
        <strong>{code}</strong>
      </span>
      {session && !editing && (
        <button type="button" className="btn small on-red" onClick={leave}>
          Verlassen
        </button>
      )}
    </>
  )

  if (!session || editing) {
    return (
      <JoinForm
        world={world}
        code={code}
        session={session}
        state={state}
        conn={conn}
        headerRight={headerRight}
        onJoined={joined}
        onCancel={session ? () => setEditing(false) : exit}
      />
    )
  }

  const me = state?.players.find((p) => p.id === session.pid)
  const shell = (panel: React.ReactNode) => (
    <Shell headerRight={headerRight} panel={panel} map={<MapCanvas world={world} interactive ariaLabel="Weltkarte" />} />
  )

  if (conn === 'missing') {
    return shell(
      <div className="lobby">
        <h2>Der Raum ist geschlossen.</h2>
        <p className="hint">Der Spielleiter hat den Raum beendet oder er ist abgelaufen.</p>
        <button type="button" className="btn primary big wide" onClick={exit}>
          Zum Start
        </button>
      </div>,
    )
  }
  if (!state) {
    return shell(
      <div className="lobby">
        <h2>{conn === 'error' ? 'Keine Verbindung …' : 'Verbinde …'}</h2>
        <p className="hint">Raum {code}</p>
      </div>,
    )
  }
  if (!me) {
    return shell(<NotInRoom session={session} onJoined={joined} onLeave={exit} />)
  }

  const conBar = conn === 'error' ? <p className="status error">Verbindung wackelt – versuche es weiter …</p> : null
  switch (state.s) {
    case 'lobby':
      return shell(
        <div className="lobby">
          {conBar}
          <div className="me-card">
            <SymbolBadge symbol={me.symbol} size={72} />
            <div>
              <p className="hint">Du bist dabei!</p>
              <h2>{me.name}</h2>
            </div>
          </div>
          <button type="button" className="btn secondary wide" onClick={() => setEditing(true)}>
            Name oder Symbol ändern
          </button>
          <h3>Im Raum ({state.players.length})</h3>
          <PlayerChips players={state.players} meId={me.id} />
          <p className="hint">Gleich geht’s los! Das Spiel startet am Fernseher. Bis dahin kannst du schon mal die Karte erkunden.</p>
        </div>,
      )
    case 'question':
      return (
        <QuestionView
          key={`q${state.k}`}
          world={world}
          session={session}
          state={state}
          me={me}
          headerRight={headerRight}
          conBar={conBar}
          refresh={refresh}
        />
      )
    case 'reveal':
      return (
        <RevealView
          key={`r${state.k}`}
          world={world}
          session={session}
          state={state}
          headerRight={headerRight}
          conBar={conBar}
          refresh={refresh}
        />
      )
    case 'final':
      return <FinalView world={world} state={state} me={me} headerRight={headerRight} conBar={conBar} />
  }
}

// ---------- Beitreten ----------
function JoinForm({
  world,
  code,
  session,
  state,
  conn,
  headerRight,
  onJoined,
  onCancel,
}: {
  world: World | null
  code: string
  session: PlayerSession | null
  state: TvState | null
  conn: Conn
  headerRight: React.ReactNode
  onJoined: (s: PlayerSession) => void
  onCancel: () => void
}) {
  const remembered = useMemo(() => loadJson<{ name: string; symbol: number } | null>(K_ME, null), [])
  const [name, setName] = useState(session?.name ?? remembered?.name ?? '')
  const [symbol, setSymbol] = useState<number | null>(session?.symbol ?? remembered?.symbol ?? null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const others = state?.players.filter((p) => p.id !== session?.pid) ?? []
  const taken = new Set(others.map((p) => p.symbol))
  const firstFree = SYMBOLS.findIndex((_, i) => !taken.has(i))
  const chosen = symbol !== null && !taken.has(symbol) ? symbol : Math.max(0, firstFree)
  const multi = state?.m === 'multi'
  const full = !session && others.length >= MAX_PLAYERS

  let status: React.ReactNode
  if (conn === 'missing') status = <p className="status error">Diesen Raum gibt es nicht (mehr). Bitte den Code prüfen.</p>
  else if (!state) status = <p className="hint">{conn === 'error' ? 'Keine Verbindung …' : 'Suche den Raum …'}</p>
  else if (!multi) status = <p className="status error">Dieser Code gehört zu einem Fernseher. Nimm den Code vom Spielleiter-Bildschirm.</p>
  else if (full) status = <p className="status error">Der Raum ist voll (höchstens {MAX_PLAYERS} Mitspieler).</p>
  else
    status = (
      <p className="status ok">
        Raum gefunden{others.length > 0 ? ` – ${others.length} ${others.length === 1 ? 'Mitspieler ist' : 'Mitspieler sind'} schon da` : ''}
        .
      </p>
    )

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const n = name.replace(/\s+/g, ' ').trim()
    if (!n) {
      setError('Bitte gib deinen Namen ein.')
      return
    }
    const s: PlayerSession = {
      code,
      pid: session?.pid ?? randomPid(),
      ptok: session?.ptok ?? randomPlayerToken(),
      name: n,
      symbol: chosen,
      at: Date.now(),
    }
    setBusy(true)
    setError(null)
    try {
      await joinRoom(s)
      saveJson(K_ME, { name: n, symbol: chosen })
      onJoined(s)
    } catch (err) {
      setError(errText(err))
    } finally {
      setBusy(false)
    }
  }

  const panel = (
    <form className="join" onSubmit={submit}>
      <h2>{session ? 'Name oder Symbol ändern' : 'Mitspielen'}</h2>
      <p>
        Raum <strong className="room-code">{code}</strong>
      </p>
      {status}
      <label className="field">
        <span>Dein Name</span>
        <input
          className="text-input"
          value={name}
          maxLength={20}
          autoComplete="given-name"
          enterKeyHint="done"
          placeholder="z. B. Oma Gisela"
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <div>
        <h3>Dein Symbol</h3>
        <div className="symbol-grid" role="radiogroup" aria-label="Dein Symbol">
          {SYMBOLS.map((s, i) => (
            <button
              key={s.name}
              type="button"
              role="radio"
              aria-checked={chosen === i}
              className={`sym${chosen === i ? ' on' : ''}`}
              style={{ '--c': s.color } as React.CSSProperties}
              disabled={taken.has(i)}
              onClick={() => setSymbol(i)}
              aria-label={`${s.name}${taken.has(i) ? ' (schon vergeben)' : ''}`}
            >
              <SymbolBadge symbol={i} size={52} />
            </button>
          ))}
        </div>
        <p className="hint">
          {symbolOf(chosen).name}
          {taken.size > 0 ? ' · ausgegraut = schon vergeben' : ''}
        </p>
      </div>
      <button
        type="submit"
        className="btn primary big wide"
        disabled={busy || !name.trim() || conn === 'missing' || (!!state && !multi) || full}
      >
        {busy ? 'Einen Moment …' : session ? 'Speichern' : 'Beitreten'}
      </button>
      {error && (
        <p className="status error" role="alert">
          {error}
        </p>
      )}
      <button type="button" className="btn secondary wide" onClick={onCancel}>
        {session ? 'Zurück' : 'Anderen Code eingeben'}
      </button>
    </form>
  )
  return <Shell tallPanel headerRight={headerRight} panel={panel} map={<MapCanvas world={world} interactive ariaLabel="Weltkarte" />} />
}

function NotInRoom({ session, onJoined, onLeave }: { session: PlayerSession; onJoined: (s: PlayerSession) => void; onLeave: () => void }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (now - session.at < JOIN_GRACE_MS) {
    return (
      <div className="lobby">
        <div className="me-card">
          <SymbolBadge symbol={session.symbol} size={72} />
          <div>
            <p className="hint">Angemeldet!</p>
            <h2>{session.name}</h2>
          </div>
        </div>
        <p className="hint">Gleich erscheinst du am Fernseher …</p>
      </div>
    )
  }
  const rejoin = async () => {
    const s = { ...session, at: Date.now() }
    setBusy(true)
    setError(null)
    try {
      await joinRoom(s)
      onJoined(s)
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="lobby">
      <h2>Du bist gerade nicht im Spiel.</h2>
      <p className="hint">
        Vielleicht wurdest du entfernt, oder der Spielleiter-Bildschirm ist gerade nicht geöffnet. Er muss offen sein, damit du in der Liste
        erscheinst.
      </p>
      <button type="button" className="btn primary big wide" onClick={rejoin} disabled={busy}>
        {busy ? 'Einen Moment …' : 'Wieder beitreten'}
      </button>
      {error && <p className="status error">{error}</p>}
      <button type="button" className="btn secondary wide" onClick={onLeave}>
        Zum Start
      </button>
    </div>
  )
}

function PlayerChips({ players, meId }: { players: TvPlayer[]; meId: string }) {
  return (
    <ul className="mini-players">
      {players.map((p) => (
        <li key={p.id} className={p.id === meId ? 'me' : ''}>
          <SymbolBadge symbol={p.symbol} size={30} />
          <span>{p.name}</span>
        </li>
      ))}
    </ul>
  )
}

// ---------- Frage ----------
function QuestionView({
  world,
  session,
  state,
  me,
  headerRight,
  conBar,
  refresh,
}: {
  world: World | null
  session: PlayerSession
  state: QState
  me: TvPlayer
  headerRight: React.ReactNode
  conBar: React.ReactNode
  refresh: () => void
}) {
  const k = state.k ?? 0
  const init = useMemo(() => {
    const g = loadJson<{ code: string; k: number; pin: LonLat | null; sent: LonLat | null } | null>(K_MYGUESS, null)
    return g && g.code === session.code && g.k === k ? g : null
  }, [session.code, k])
  const [pin, setPin] = useState<LonLat | null>(init?.pin ?? null)
  const [sent, setSent] = useState<LonLat | null>(init?.sent ?? null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => saveJson(K_MYGUESS, { code: session.code, k, pin, sent }), [session.code, k, pin, sent])

  const onServer = state.done.includes(me.id)
  const isSent = !!pin && !!sent && pin[0] === sent[0] && pin[1] === sent[1]
  const send = async () => {
    if (!pin) return
    setBusy(true)
    setError(null)
    try {
      await sendGuess(session, k, pin)
      setSent(pin)
      refresh()
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }

  let hint: string
  if (isSent) hint = 'Abgegeben! Bis zur Auflösung kannst du die Stecknadel noch verschieben.'
  else if (pin && sent) hint = 'Verschoben – tippe auf „Ändern“, damit der neue Ort zählt.'
  else if (pin) hint = 'Nochmal tippen verschiebt die Stecknadel.'
  else if (onServer) hint = 'Dein Tipp ist schon abgegeben. Tippe auf die Karte, um ihn zu ändern.'
  else hint = 'Tippe auf die Karte, um deine Stecknadel zu setzen.'

  const panel = (
    <div className="turn">
      {conBar}
      <div className="question-head">
        <div className="meta">
          Frage {state.n} von {state.total}
          {state.c ? ` · ${state.c}` : ''}
        </div>
        <h2 className="question">{state.q}</h2>
      </div>
      <p className="hint" aria-live="polite">
        {hint}
      </p>
      <button type="button" className={`btn big wide ${isSent ? 'sent' : 'primary'}`} disabled={!pin || busy || isSent} onClick={send}>
        {busy ? 'Sende …' : isSent ? '✓ Abgegeben' : sent || onServer ? 'Ändern' : 'Festlegen'}
      </button>
      {error && (
        <p className="status error" role="alert">
          {error}
        </p>
      )}
      <p className="hint">
        {state.done.length} von {state.players.length} haben getippt
      </p>
    </div>
  )
  return (
    <Shell
      headerRight={headerRight}
      panel={panel}
      map={
        <MapCanvas
          world={world}
          interactive
          onTap={setPin}
          pins={pin ? [{ id: me.id, at: pin, symbol: me.symbol }] : []}
          ariaLabel="Weltkarte – tippe, um deine Stecknadel zu setzen"
        />
      }
    />
  )
}

// ---------- Auflösung ----------
function RevealView({
  world,
  session,
  state,
  headerRight,
  conBar,
  refresh,
}: {
  world: World | null
  session: PlayerSession
  state: RState
  headerRight: React.ReactNode
  conBar: React.ReactNode
  refresh: () => void
}) {
  const byId = useMemo(() => new Map(state.players.map((p) => [p.id, p])), [state.players])
  const map = useMemo(() => roomMapProps(state, byId), [state, byId])
  const [asked, setAsked] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const myIdx = state.rows.findIndex((r) => r.id === session.pid)
  const mine = state.rows[myIdx]
  const last = state.n >= state.total
  const totals = [...state.players].sort((a, b) => b.score - a.score)

  const next = async () => {
    setAsked(true)
    setError(null)
    try {
      await askNext(session, state.k ?? 0)
      refresh()
    } catch (e) {
      setAsked(false)
      setError(errText(e))
    }
  }

  const panel = (
    <div className="reveal">
      {conBar}
      <div className="meta">
        Frage {state.n} von {state.total} · {state.c}
      </div>
      <p className="question small">{state.q}</p>
      <div className="answer" role="status">
        <GiftIcon size={34} />
        <span>{state.a}</span>
      </div>
      <p className={`my-result${mine && mine.km === 0 ? ' hit' : ''}`}>
        {mine ? (
          <>
            Platz {myIdx + 1} · {mine.km === 0 ? 'Volltreffer!' : formatKm(mine.km < 0 ? Infinity : mine.km)} · <strong>+{mine.pts}</strong>
          </>
        ) : (
          'Diesmal kein Tipp von dir.'
        )}
      </p>
      {state.i && <p className="info">{state.i}</p>}
      <ol className="ranking">
        {state.rows.map((r, i) => {
          const p = byId.get(r.id)
          return (
            <li key={r.id} className={`rank-row${r.km === 0 ? ' hit' : ''}${r.id === session.pid ? ' me' : ''}`}>
              <span className="rank">{i + 1}.</span>
              <SymbolBadge symbol={p?.symbol ?? 0} size={36} />
              <span className="rname">{p?.name}</span>
              <span className="rkm">
                {r.km === 0 ? <strong className="bullseye">Volltreffer!</strong> : formatKm(r.km < 0 ? Infinity : r.km)}
              </span>
              <span className="rpts">+{r.pts}</span>
            </li>
          )
        })}
      </ol>
      <div className="totals">
        {totals.map((p) => (
          <span key={p.id} className="total-chip">
            <SymbolBadge symbol={p.symbol} size={22} /> {p.score}
          </span>
        ))}
      </div>
      <div className="sticky-actions">
        <button type="button" className="btn primary big wide" disabled={asked} onClick={next}>
          {asked ? 'Gleich geht’s weiter …' : last ? 'Zum Endstand' : 'Nächste Frage'}
        </button>
        {error && <p className="status error">{error}</p>}
      </div>
    </div>
  )
  return (
    <Shell
      headerRight={headerRight}
      panel={panel}
      map={
        <MapCanvas
          world={world}
          interactive
          pins={map.pins}
          dashes={map.dashes}
          target={map.target}
          view={map.view}
          ariaLabel={`Auflösung: ${state.a}`}
        />
      }
    />
  )
}

// ---------- Endstand ----------
function FinalView({
  world,
  state,
  me,
  headerRight,
  conBar,
}: {
  world: World | null
  state: FState
  me: TvPlayer
  headerRight: React.ReactNode
  conBar: React.ReactNode
}) {
  const sorted = [...state.players].sort((a, b) => b.score - a.score)
  const max = Math.max(1, ...sorted.map((p) => p.score))
  const win = sorted.filter((p) => state.winners.includes(p.id))
  const place = sorted.filter((p) => p.score > me.score).length + 1
  const view = useMemo(() => ({ key: `f${state.gifts.length}`, points: state.gifts, countryIds: [] }), [state.gifts])

  const panel = (
    <div className="final">
      {conBar}
      <h2 className="final-title">Endstand</h2>
      <p className="winner" role="status">
        {win.length === 1 ? (
          <>
            <SymbolBadge symbol={win[0]!.symbol} size={48} /> <strong>{win[0]!.name}</strong> gewinnt!
          </>
        ) : (
          <>Gleichstand zwischen {win.map((w) => w.name).join(' und ')}!</>
        )}
      </p>
      <p className="my-result">
        Du bist auf Platz {place} mit <strong>{me.score}</strong> Punkten.
      </p>
      <ul className="bars">
        {sorted.map((p) => (
          <li key={p.id} className={state.winners.includes(p.id) ? 'top' : ''}>
            <SymbolBadge symbol={p.symbol} size={36} />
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
      <p className="hint">Bleib einfach hier – startet der Spielleiter eine neue Runde, geht es auf diesem Handy automatisch weiter.</p>
    </div>
  )
  return (
    <Shell
      tallPanel
      headerRight={headerRight}
      panel={panel}
      map={<MapCanvas world={world} interactive gifts={state.gifts} view={view} />}
    />
  )
}
