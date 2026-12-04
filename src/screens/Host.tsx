import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useConfirm } from '../components/Confirm'
import { Header } from '../components/Layout'
import { QrCode } from '../components/QrCode'
import { pickQuestions, type Settings } from '../lib/game'
import {
  allAnswered,
  answered,
  buildRoomState,
  newMultiGame,
  nextMulti,
  revealMulti,
  rosterFrom,
  skipMulti,
  syncPlayers,
  type MultiGame,
} from '../lib/multi'
import { kickPlayer, pollRoom, RoomError, type ServerPlayer } from '../lib/room'
import { useFullscreen, useWakeLock } from '../lib/screen'
import { pushState, type TvRoom } from '../lib/tv'
import type { LonLat, Question } from '../lib/types'
import { loadJson, saveJson } from '../lib/util'
import type { World } from '../lib/world'
import { PlayerName, TvContent } from './Tv'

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
  const [fs, toggleFs] = useFullscreen()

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

  // Mitspieler, Tipps und Weiter-Wünsche jede Sekunde abholen
  const gameRef = useRef(game)
  gameRef.current = game
  useEffect(() => {
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    let ctrl: AbortController | null = null
    const tick = async () => {
      const g = gameRef.current
      const k = g && g.phase === 'turn' ? g.k : null
      const wantNext = !!g && g.phase === 'reveal'
      ctrl = new AbortController()
      const to = setTimeout(() => ctrl?.abort(), 5000)
      try {
        const res = await pollRoom(room, k, wantNext, ctrl.signal)
        if (!alive) return
        setConn('ok')
        const players = byJoin(Array.isArray(res.players) ? res.players : [])
        setServer((prev) => (prev && JSON.stringify(prev) === JSON.stringify(players) ? prev : players))
        if (k !== null) {
          const at = res.guesses ?? {}
          setPins((prev) => (prev.k === k && JSON.stringify(prev.at) === JSON.stringify(at) ? prev : { k, at }))
        }
        if (wantNext && res.next !== null) {
          const want = res.next
          setGame((cur) => (cur && cur.phase === 'reveal' && cur.k === want ? nextMulti(cur) : cur))
        }
      } catch (e) {
        if (!alive) return
        setConn(e instanceof RoomError && (e.status === 404 || e.status === 403) ? 'lost' : 'error')
      } finally {
        clearTimeout(to)
        if (alive) timer = setTimeout(tick, document.visibilityState === 'visible' ? 1000 : 3000)
      }
    }
    void tick()
    return () => {
      alive = false
      if (timer) clearTimeout(timer)
      ctrl?.abort()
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

  const count = useMemo(() => pickQuestions(questions, { ...settings, order: 'list' }).length, [questions, settings])
  const start = () => {
    const qs = pickQuestions(questions, settings)
    if (qs.length === 0 || roster.length === 0) return
    setGame(newMultiGame(roster, qs, game?.k ?? 0))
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
        Raum <strong>{room.code}</strong>
      </span>
      <button type="button" className="btn small on-red" onClick={toggleFs}>
        {fs ? 'Vollbild beenden' : 'Vollbild'}
      </button>
      {game ? (
        <button type="button" className="btn small on-red" onClick={abort}>
          Abbrechen
        </button>
      ) : (
        <button type="button" className="btn small on-red" onClick={onSettings}>
          Einstellungen
        </button>
      )}
      <button type="button" className="btn small on-red" onClick={close} aria-label="Raum schließen">
        ×
      </button>
    </>
  )

  const joinUrl = `${window.location.origin}/?join=${room.code}`
  let body
  if (conn === 'lost') {
    body = (
      <div className="tv-center">
        <p className="tv-big">Dieser Raum ist abgelaufen.</p>
        <p className="tv-small">Räume bleiben 12 Stunden offen. Öffne einfach einen neuen.</p>
        <button type="button" className="btn primary big" onClick={onClose}>
          Zurück zum Start
        </button>
      </div>
    )
  } else if (!game) {
    const cats =
      settings.categories === null
        ? 'alle Kategorien'
        : `${settings.categories.length} ${settings.categories.length === 1 ? 'Kategorie' : 'Kategorien'}`
    const n = settings.count === 'all' ? count : Math.min(settings.count, count)
    body = (
      <div className="tv-layout host-lobby">
        <div className="tv-col">
          <div className="tv-info">
            <p className="tv-meta">Mitspiel-Raum</p>
            <h2 className="tv-question">Macht mit!</h2>
            <p className="tv-small">
              Jeder scannt den QR-Code mit dem eigenen Handy – oder öffnet <strong>{window.location.host}</strong> und gibt den Raumcode
              ein.
            </p>
            {server === null ? (
              <p className="tv-small">Verbinde …</p>
            ) : roster.length === 0 ? (
              <p className="tv-mid waiting">Noch niemand da …</p>
            ) : (
              <ul className="tv-players">
                {roster.map((p) => (
                  <li key={p.id} className="done">
                    <PlayerName p={{ ...p, score: 0 }} />
                    <button type="button" className="icon-btn" onClick={() => kick(p.id, p.name)} aria-label={`${p.name} entfernen`}>
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {kickError && <p className="status error">{kickError}</p>}
            <div className="host-controls">
              <p className="tv-small">
                {n} {n === 1 ? 'Frage' : 'Fragen'} · {cats} · {settings.order === 'random' ? 'zufällig' : 'wie in der Liste'}
              </p>
              <button type="button" className="btn primary big" disabled={roster.length === 0 || n === 0 || !world} onClick={start}>
                {roster.length === 0
                  ? 'Warte auf Mitspieler …'
                  : `Spiel starten (${roster.length} ${roster.length === 1 ? 'Mitspieler' : 'Mitspieler'})`}
              </button>
            </div>
          </div>
        </div>
        <div className="host-join">
          <QrCode text={joinUrl} size={260} label={`QR-Code zum Beitreten in Raum ${room.code}`} />
          <p className="tv-mid">Raumcode</p>
          <p className="room-code big">{room.code}</p>
        </div>
      </div>
    )
  } else {
    const done = answered(game, pinsAt).length
    const last = game.qIndex + 1 >= game.questions.length
    body = (
      <TvContent state={roomState} world={world}>
        <div className="host-controls">
          {game.phase === 'turn' && (
            <>
              <p className="tv-small" aria-live="polite">
                {everyone ? 'Alle haben getippt – gleich kommt die Auflösung!' : `${done} von ${game.players.length} haben getippt`}
              </p>
              <div className="row gap-s wrap">
                <button type="button" className="btn primary big" onClick={revealNow} disabled={!world}>
                  Jetzt auflösen
                </button>
                <button type="button" className="btn secondary" onClick={skip}>
                  Frage überspringen
                </button>
              </div>
            </>
          )}
          {game.phase === 'reveal' && (
            <>
              <button type="button" className="btn primary big" onClick={next}>
                {last ? 'Zum Endstand' : 'Nächste Frage'}
              </button>
              <p className="tv-small">Weiter geht’s auch über „Weiter“ auf einem der Handys.</p>
            </>
          )}
          {game.phase === 'final' && (
            <div className="row gap-s wrap">
              <button type="button" className="btn primary big" onClick={start} disabled={roster.length === 0}>
                Nochmal spielen
              </button>
              <button type="button" className="btn secondary big" onClick={() => setGame(null)}>
                Zur Lobby
              </button>
            </div>
          )}
        </div>
      </TvContent>
    )
  }

  return (
    <div className="app tv host">
      <Header right={headerRight} />
      <main className="tv-main">
        {body}
        {conn === 'error' && <div className="tv-conn">Verbindung unterbrochen …</div>}
      </main>
    </div>
  )
}
