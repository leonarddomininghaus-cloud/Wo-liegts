import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useConfirm } from '../components/Confirm'
import { Header } from '../components/Layout'
import { QrCode } from '../components/QrCode'
import { QuestionPicker, type PickStatus } from '../components/QuestionPicker'
import { GiftIcon, SymbolBadge, symbolOf } from '../components/Symbols'
import { currentQuestion, pickQuestions, type Settings } from '../lib/game'
import {
  allAnswered,
  answered,
  buildRoomState,
  canSwapNext,
  newMultiGame,
  nextMulti,
  pickNext,
  revealMulti,
  rosterFrom,
  skipMulti,
  slotOf,
  swapNext,
  syncPlayers,
  upcoming,
  withFirst,
  type MultiGame,
} from '../lib/multi'
import { kickPlayer, pollRoom, RoomError, type ServerPlayer } from '../lib/room'
import { useWakeLock } from '../lib/screen'
import { pushState, type TvRoom } from '../lib/tv'
import type { LonLat, Player, Question } from '../lib/types'
import { formatKm, loadJson, saveJson } from '../lib/util'
import type { World } from '../lib/world'

const K_GAME = 'woliegts.hostgame.v1'

export function clearHostGame(): void {
  saveJson(K_GAME, null)
}
const EMPTY: Record<string, LonLat> = {}

interface Props {
  world: World | null
  room: TvRoom
  /** Nur vollständige Fragen. */
  questions: Question[]
  settings: Settings
  onSettings: () => void
  onClose: () => void
}

type Conn = 'connecting' | 'ok' | 'error' | 'lost'

/** Sendet den öffentlichen Spielstand, sobald er sich ändert (immer nur der neueste). */
function useStatePush(room: TvRoom, json: string, enabled: boolean): void {
  const pending = useRef<string | null>(null)
  const sending = useRef(false)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const flush = useCallback(async () => {
    if (sending.current) return
    sending.current = true
    try {
      while (pending.current && alive.current) {
        const body = pending.current
        try {
          await pushState(room, JSON.parse(body))
          if (pending.current === body) pending.current = null
        } catch {
          await new Promise((r) => setTimeout(r, 2000))
        }
      }
    } finally {
      sending.current = false
    }
  }, [room])
  useEffect(() => {
    if (!enabled) return
    pending.current = json
    const id = setTimeout(() => void flush(), 60)
    return () => clearTimeout(id)
  }, [json, enabled, flush])
}

const byJoin = (ps: ServerPlayer[]) => [...ps].sort((a, b) => a.t - b.t || a.id.localeCompare(b.id))

export function HostScreen({ world, room, questions, settings, onSettings, onClose }: Props) {
  const ask = useConfirm()
  useWakeLock()

  const [game, setGame] = useState<MultiGame | null>(() => {
    const saved = loadJson<{ code: string; game: MultiGame } | null>(K_GAME, null)
    return saved && saved.code === room.code ? saved.game : null
  })
  useEffect(() => saveJson(K_GAME, game ? { code: room.code, game } : null), [game, room.code])

  /** null = noch nicht abgefragt */
  const [server, setServer] = useState<ServerPlayer[] | null>(null)
  const [pins, setPins] = useState<{ k: number; at: Record<string, LonLat> }>({ k: 0, at: {} })
  const [conn, setConn] = useState<Conn>('connecting')
  const [kickError, setKickError] = useState<string | null>(null)

  const roster = useMemo(() => rosterFrom(server ?? []), [server])

  // Beitritte, Austritte und Namensänderungen ins laufende Spiel übernehmen
  useEffect(() => {
    if (server !== null) setGame((g) => (g ? syncPlayers(g, roster) : g))
  }, [server, roster])

  // Mitspieler und Tipps jede Sekunde abholen (im Hintergrund seltener)
  const gameRef = useRef(game)
  gameRef.current = game
  useEffect(() => {
    let alive = true
    let busy = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let ctrl: AbortController | null = null
    const tick = async () => {
      if (busy || !alive) return
      busy = true
      if (timer) clearTimeout(timer)
      const g = gameRef.current
      const k = g && g.phase === 'turn' ? g.k : null
      ctrl = new AbortController()
      const to = setTimeout(() => ctrl?.abort(), 5000)
      try {
        const res = await pollRoom(room, k, ctrl.signal)
        if (!alive) return
        setConn('ok')
        const players = byJoin(Array.isArray(res.players) ? res.players : [])
        setServer((prev) => (prev && JSON.stringify(prev) === JSON.stringify(players) ? prev : players))
        if (k !== null) {
          const at = res.guesses ?? {}
          setPins((prev) => (prev.k === k && JSON.stringify(prev.at) === JSON.stringify(at) ? prev : { k, at }))
        }
      } catch (e) {
        if (!alive) return
        setConn(e instanceof RoomError && (e.status === 404 || e.status === 403) ? 'lost' : 'error')
      } finally {
        clearTimeout(to)
        busy = false
        if (alive) timer = setTimeout(tick, document.visibilityState === 'visible' ? 1000 : 3000)
      }
    }
    const onVis = () => {
      if (document.visibilityState === 'visible') void tick()
    }
    document.addEventListener('visibilitychange', onVis)
    void tick()
    return () => {
      alive = false
      if (timer) clearTimeout(timer)
      ctrl?.abort()
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [room])

  // Öffentlichen Stand senden (erst, wenn die Mitspieler bekannt sind)
  const pinsAt = game && pins.k === game.k ? pins.at : EMPTY
  const roomState = useMemo(() => buildRoomState(game, roster, pinsAt, world), [game, roster, pinsAt, world])
  const json = useMemo(() => JSON.stringify(roomState), [roomState])
  useStatePush(room, json, server !== null)

  // Auflösen
  const pinsRef = useRef(pins)
  pinsRef.current = pins
  const doReveal = useCallback(() => {
    if (!world) return
    setGame((g) => {
      if (!g || g.phase !== 'turn') return g
      const p = pinsRef.current
      return revealMulti(g, p.k === g.k ? p.at : {}, (id) => world.byId.get(id)?.feature)
    })
  }, [world])
  const everyone = !!game && allAnswered(game, pinsAt)
  useEffect(() => {
    if (!everyone) return
    const t = setTimeout(doReveal, 1500)
    return () => clearTimeout(t)
  }, [everyone, game?.k, doReveal])

  const pool = useMemo(() => pickQuestions(questions, { ...settings, count: 'all', order: 'list' }), [questions, settings])
  const count = pool.length
  const maxCount = settings.count === 'all' ? Infinity : settings.count
  /** Vom Spielleiter ausgesuchte erste Frage (nur in der Lobby). */
  const [first, setFirst] = useState<Question | null>(null)
  /** Offene Fragenliste: erste Frage (Lobby) oder nächste Frage (im Spiel). */
  const [picker, setPicker] = useState<'first' | 'next' | null>(null)
  const start = () => {
    const qs = withFirst(pickQuestions(questions, settings), first, maxCount)
    if (qs.length === 0 || roster.length === 0) return
    setGame(newMultiGame(roster, qs, game?.k ?? 0))
    setFirst(null)
  }
  const revealNow = async () => {
    if (!game) return
    if (answered(game, pinsAt).length === 0 && !(await ask('Noch hat niemand getippt. Trotzdem auflösen?', { ok: 'Auflösen' }))) return
    doReveal()
  }
  const skip = async () => {
    if (await ask('Diese Frage für alle überspringen? Es gibt dafür keine Punkte.', { ok: 'Überspringen' })) {
      setGame((g) => (g ? skipMulti(g) : g))
    }
  }
  const next = () => setGame((g) => (g ? nextMulti(g) : g))
  const swap = () => setGame((g) => (g ? swapNext(g, pool) : g))
  const closePicker = useCallback(() => setPicker(null), [])
  const pick = (q: Question) => {
    if (picker === 'first') setFirst(q)
    else setGame((g) => (g ? pickNext(g, q) : g))
    setPicker(null)
  }
  const [tvBlocked, setTvBlocked] = useState(false)
  const tvUrl = `${window.location.origin}/?tv=${room.code}`
  const openTvWindow = () => {
    const w = window.open(tvUrl, `woliegts-tv-${room.code}`, 'popup,width=1280,height=720')
    setTvBlocked(!w)
  }
  const abort = async () => {
    if (
      await ask('Spiel abbrechen und zurück zur Lobby? Der Punktestand geht verloren.', {
        ok: 'Abbrechen',
        cancel: 'Weiterspielen',
        danger: true,
      })
    ) {
      setGame(null)
    }
  }
  const close = async () => {
    if (await ask('Raum schließen? Die Mitspieler können dann nicht mehr mitspielen.', { ok: 'Schließen', danger: true })) onClose()
  }
  const kick = async (id: string, name: string) => {
    if (!(await ask(`${name} aus dem Raum entfernen?`, { ok: 'Entfernen', danger: true }))) return
    setKickError(null)
    try {
      await kickPlayer(room, id)
      setServer((prev) => (prev ? prev.filter((p) => p.id !== id) : prev))
    } catch (e) {
      setKickError(e instanceof Error ? e.message : 'Entfernen fehlgeschlagen')
    }
  }

  const headerRight = (
    <>
      <span className="tv-code-label">
        <span className="wide-only">Raum </span>
        <strong>{room.code}</strong>
      </span>
      <button type="button" className="btn small on-red" onClick={close} aria-label="Raum schließen">
        ×
      </button>
    </>
  )

  const joinUrl = `${window.location.origin}/?join=${room.code}`
  let body
  if (conn === 'lost') {
    body = (
      <>
        <h2>Dieser Raum ist abgelaufen.</h2>
        <p className="hint">Räume bleiben 12 Stunden nach der letzten Aktivität offen. Öffne einfach einen neuen.</p>
        <button type="button" className="btn primary big wide" onClick={onClose}>
          Zurück zum Start
        </button>
      </>
    )
  } else if (!game) {
    const cats =
      settings.categories === null
        ? 'alle Kategorien'
        : `${settings.categories.length} ${settings.categories.length === 1 ? 'Kategorie' : 'Kategorien'}`
    const n = first ? withFirst(pool, first, maxCount).length : Math.min(maxCount, count)
    body = (
      <>
        <p className="mod-note">
          Nur für dich: Hier siehst du die Lösungen und die nächste Frage. Diese Ansicht nicht auf dem Fernseher zeigen.
        </p>
        <section className="card">
          <h2>Fernseher verbinden</h2>
          <p>
            Auf dem Laptop am Fernseher <strong>{window.location.host}</strong> öffnen, Code{' '}
            <strong className="room-code">{room.code}</strong> eingeben und „Dieses Gerät ist der Fernseher“ tippen.
          </p>
          <p className="hint">
            Läuft diese Ansicht auf einem Laptop mit zweitem Bildschirm? Dann hier das Fernseher-Fenster öffnen, auf den Fernseher ziehen
            und dort „Vollbild“ wählen.
          </p>
          <button type="button" className="btn secondary" onClick={openTvWindow}>
            Fernseher-Fenster öffnen
          </button>
          {tvBlocked && (
            <p className="status error">
              Das Fenster wurde blockiert. Öffne <span className="mono">{tvUrl}</span> in einem neuen Fenster.
            </p>
          )}
        </section>
        <section className="card">
          <h2>Mitspieler{roster.length > 0 ? ` (${roster.length})` : ''}</h2>
          <p className="hint">Der Fernseher zeigt den QR-Code zum Beitreten. Bis zu 8 Mitspieler.</p>
          {server === null ? (
            <p className="hint">Verbinde …</p>
          ) : roster.length === 0 ? (
            <p className="hint">Noch niemand da …</p>
          ) : (
            <ul className="mod-players">
              {roster.map((p) => (
                <li key={p.id}>
                  <SymbolBadge symbol={p.symbol} size={34} />
                  <span className="mod-pname">{p.name}</span>
                  <button type="button" className="icon-btn" onClick={() => kick(p.id, p.name)} aria-label={`${p.name} entfernen`}>
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
          {kickError && <p className="status error">{kickError}</p>}
          <details className="mod-qr">
            <summary>QR-Code hier zeigen</summary>
            <QrCode text={joinUrl} size={220} label={`QR-Code zum Beitreten in Raum ${room.code}`} />
          </details>
        </section>
        <section className="card">
          <div className="row between">
            <h2>Spiel</h2>
            <button type="button" className="btn small secondary" onClick={onSettings}>
              Ändern
            </button>
          </div>
          <p>
            {n} {n === 1 ? 'Frage' : 'Fragen'} · {cats} · {settings.order === 'random' ? 'zufällig' : 'wie in der Liste'}
          </p>
          {first ? (
            <div className="mod-first">
              <span className="mod-label">Erste Frage</span>
              <p className="mod-next-q">{first.q}</p>
              <p className="hint">
                {first.c} · Lösung: {first.a}
              </p>
              <div className="row gap-s wrap">
                <button type="button" className="btn small secondary" onClick={() => setPicker('first')}>
                  Andere aussuchen
                </button>
                <button type="button" className="btn small secondary" onClick={() => setFirst(null)}>
                  Doch nicht
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="btn small secondary" onClick={() => setPicker('first')}>
              Erste Frage aussuchen
            </button>
          )}
        </section>
        <div className="mod-actions">
          <button type="button" className="btn primary big wide" disabled={roster.length === 0 || n === 0 || !world} onClick={start}>
            {roster.length === 0 ? 'Warte auf Mitspieler …' : `Spiel starten (${roster.length} Mitspieler)`}
          </button>
        </div>
      </>
    )
  } else if (game.phase === 'final') {
    const sorted = [...game.players].sort((a, b) => (game.scores[b.id] ?? 0) - (game.scores[a.id] ?? 0))
    const max = Math.max(1, ...sorted.map((p) => game.scores[p.id] ?? 0))
    const top = game.scores[sorted[0]?.id ?? ''] ?? 0
    body = (
      <>
        <h2 className="final-title">Endstand</h2>
        <ul className="bars">
          {sorted.map((p) => {
            const sc = game.scores[p.id] ?? 0
            return (
              <li key={p.id} className={sc === top ? 'top' : ''}>
                <SymbolBadge symbol={p.symbol} size={36} />
                <div className="bar-wrap">
                  <div className="bar-label">
                    <span>{p.name}</span>
                    <strong>{sc}</strong>
                  </div>
                  <div className="bar-track">
                    <div className="bar" style={{ width: `${(sc / max) * 100}%`, background: symbolOf(p.symbol).color }} />
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
        <div className="mod-actions row gap-s">
          <button type="button" className="btn primary big grow" onClick={start} disabled={roster.length === 0}>
            Nochmal spielen
          </button>
          <button type="button" className="btn secondary big" onClick={() => setGame(null)}>
            Zur Lobby
          </button>
        </div>
      </>
    )
  } else {
    const q = currentQuestion(game)!
    const nq = upcoming(game)
    const meta = (
      <p className="meta">
        Frage {game.qIndex + 1} von {game.questions.length} · {q.c}
      </p>
    )
    const preview = (
      <NextPreview
        q={nq}
        n={game.qIndex + 2}
        total={game.questions.length}
        canSwap={canSwapNext(game, pool)}
        onSwap={swap}
        onPick={() => setPicker('next')}
      />
    )
    const abortBtn = (
      <button type="button" className="btn small secondary mod-abort" onClick={abort}>
        Spiel abbrechen
      </button>
    )
    if (game.phase === 'reveal') {
      const rows = game.players
        .filter((p) => game.guesses[p.id])
        .map((p) => ({ p, g: game.guesses[p.id]! }))
        .sort((a, b) => a.g.km - b.g.km)
      body = (
        <>
          {meta}
          <p className="question small">{q.q}</p>
          <div className="answer">
            <GiftIcon size={30} />
            <span>{q.a}</span>
          </div>
          {rows.length === 0 ? (
            <p className="hint">Niemand hat getippt.</p>
          ) : (
            <ol className="ranking">
              {rows.map(({ p, g }, i) => (
                <li key={p.id} className={`rank-row${g.km === 0 ? ' hit' : ''}`}>
                  <span className="rank">{i + 1}.</span>
                  <SymbolBadge symbol={p.symbol} size={32} />
                  <span className="rname">{p.name}</span>
                  <span className="rkm">{g.km === 0 ? <strong className="bullseye">Volltreffer!</strong> : formatKm(g.km)}</span>
                  <span className="rpts">+{g.points}</span>
                </li>
              ))}
            </ol>
          )}
          {preview}
          {abortBtn}
          <div className="mod-actions">
            <button type="button" className="btn primary big wide" onClick={next}>
              {nq ? 'Nächste Frage' : 'Zum Endstand'}
            </button>
          </div>
        </>
      )
    } else {
      const done = answered(game, pinsAt).length
      body = (
        <>
          {meta}
          <h2 className="question">{q.q}</h2>
          <div className="mod-solution">
            <span className="mod-label">Lösung</span>
            {q.a || '–'}
            {q.i && <span className="mod-info">{q.i}</span>}
          </div>
          <section className="card">
            <h3 aria-live="polite">
              {everyone ? 'Alle haben getippt – gleich kommt die Auflösung!' : `${done} von ${game.players.length} haben getippt`}
            </h3>
            <ModPlayers players={game.players} done={pinsAt} />
          </section>
          {preview}
          {abortBtn}
          <div className="mod-actions row gap-s">
            <button type="button" className="btn primary big grow" onClick={revealNow} disabled={!world}>
              Jetzt auflösen
            </button>
            <button type="button" className="btn secondary big" onClick={skip}>
              Überspringen
            </button>
          </div>
        </>
      )
    }
  }

  return (
    <div className="app host">
      <Header small right={headerRight} />
      <main className="mod">
        <div className="mod-col">
          {conn === 'error' && <p className="status error">Verbindung wackelt – versuche es weiter …</p>}
          {body}
        </div>
      </main>
      {picker === 'first' && !game && (
        <QuestionPicker
          title="Erste Frage aussuchen"
          note="Mit dieser Frage geht’s los. Die übrigen Fragen kommen wie eingestellt."
          questions={questions}
          status={(q) => (first && sameQuestion(q, first) ? { label: 'ausgewählt', disabled: true, tone: 'gold' } : null)}
          onPick={pick}
          onClose={closePicker}
        />
      )}
      {picker === 'next' && game && game.phase !== 'final' && (
        <QuestionPicker
          title={upcoming(game) ? 'Nächste Frage aussuchen' : 'Frage anhängen'}
          note={pickerNote(game)}
          questions={questions}
          status={(q) => pickStatus(game, q)}
          onPick={pick}
          onClose={closePicker}
        />
      )}
    </div>
  )
}

const sameQuestion = (a: Question, b: Question) => a.c === b.c && a.q === b.q

function pickerNote(g: MultiGame): string {
  const nq = upcoming(g)
  if (!nq) return `Die aktuelle Frage ist die letzte. Deine Wahl kommt als Frage ${g.questions.length + 1} dazu.`
  return `Ersetzt „${nq.q}“ als Frage ${g.qIndex + 2}. Fragen, die später ohnehin drankommen, werden nur vorgezogen.`
}

function pickStatus(g: MultiGame, q: Question): PickStatus | null {
  const s = slotOf(g, q)
  if (!s) return null
  switch (s.kind) {
    case 'asked':
      return { label: 'schon gestellt', disabled: true }
    case 'current':
      return { label: 'läuft gerade', disabled: true }
    case 'next':
      return { label: 'ist als Nächstes dran', disabled: true, tone: 'gold' }
    case 'later':
      return { label: `kommt als Frage ${s.n}`, tone: 'gold' }
  }
}

function ModPlayers({ players, done }: { players: Player[]; done: Record<string, LonLat> }) {
  return (
    <ul className="mod-players">
      {players.map((p) => (
        <li key={p.id} className={done[p.id] ? 'done' : ''}>
          <SymbolBadge symbol={p.symbol} size={30} />
          <span className="mod-pname">{p.name}</span>
          <span className="mod-check">{done[p.id] ? '✓' : '…'}</span>
        </li>
      ))}
    </ul>
  )
}

function NextPreview({
  q,
  n,
  total,
  canSwap,
  onSwap,
  onPick,
}: {
  q: Question | null
  n: number
  total: number
  canSwap: boolean
  onSwap: () => void
  onPick: () => void
}) {
  if (!q) {
    return (
      <section className="card mod-next">
        <h3>Danach</h3>
        <p className="hint">Das ist die letzte Frage – danach kommt der Endstand.</p>
        <button type="button" className="btn small secondary" onClick={onPick}>
          Noch eine Frage anhängen
        </button>
      </section>
    )
  }
  return (
    <section className="card mod-next">
      <h3>
        Als Nächstes · Frage {n} von {total}
      </h3>
      <p className="meta">{q.c}</p>
      <p className="mod-next-q">{q.q}</p>
      <p className="hint">Lösung: {q.a || '–'}</p>
      <div className="row gap-s wrap">
        <button type="button" className="btn small secondary" onClick={onPick}>
          Frage aussuchen
        </button>
        <button type="button" className="btn small secondary" onClick={onSwap} disabled={!canSwap}>
          {canSwap ? 'Zufällig andere' : 'Keine weiteren zum Tauschen'}
        </button>
      </div>
    </section>
  )
}
