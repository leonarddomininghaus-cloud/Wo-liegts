import { useMemo, useState } from 'react'
import { Shell } from '../components/Layout'
import { MapCanvas } from '../components/MapView'
import { SYMBOLS, SymbolBadge, symbolOf } from '../components/Symbols'
import { pickQuestions, type QuestionCount, type Settings } from '../lib/game'
import type { PlayMode } from '../lib/multi'
import { categoriesOf, isComplete, newId } from '../lib/questions'
import { CODE_RE, normalizeCode, type TvAvailability, type TvRoom } from '../lib/tv'
import type { Player, StoredQuestion } from '../lib/types'
import type { World } from '../lib/world'

const COUNTS: { v: QuestionCount; label: string }[] = [
  { v: 5, label: '5' },
  { v: 10, label: '10' },
  { v: 15, label: '15' },
  { v: 20, label: '20' },
  { v: 'all', label: 'Alle' },
]
const MAX_PLAYERS = 8

interface Props {
  world: World | null
  players: Player[]
  setPlayers: (p: Player[]) => void
  settings: Settings
  setSettings: (s: Settings) => void
  questions: StoredQuestion[]
  onStart: () => void
  onEditor: () => void
  tvAvail: TvAvailability
  room: TvRoom | null
  tvSync: 'idle' | 'ok' | 'error'
  onConnectTv: () => Promise<void>
  onDisconnectTv: () => void
  onBecomeTv: (code: string) => void
  mode: PlayMode
  setMode: (m: PlayMode) => void
  hostRoom: TvRoom | null
  onOpenRoom: () => Promise<void>
  onBackToRoom: () => void
  onCloseRoom: () => void
  onJoin: (code: string) => void
  resumeCode: string | null
}

export function SetupScreen(props: Props) {
  const { world, players, setPlayers, settings, setSettings, questions } = props
  const complete = useMemo(() => questions.filter(isComplete), [questions])
  const incomplete = questions.length - complete.length
  const cats = useMemo(() => categoriesOf(complete), [complete])
  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const q of complete) m.set(q.c, (m.get(q.c) ?? 0) + 1)
    return m
  }, [complete])
  const selected = new Set(settings.categories ?? cats)
  const multiOk = props.tvAvail === 'ok'
  const multi = multiOk && props.mode === 'multi'
  const [opening, setOpening] = useState(false)
  const [openError, setOpenError] = useState<string | null>(null)
  const openRoom = async () => {
    setOpening(true)
    setOpenError(null)
    try {
      await props.onOpenRoom()
    } catch (e) {
      setOpenError(e instanceof Error ? e.message : 'Der Raum konnte nicht geöffnet werden.')
      setOpening(false)
    }
  }
  const available = pickQuestions(complete, { ...settings, order: 'list', count: 'all' }).length
  const roundSize = settings.count === 'all' ? available : Math.min(settings.count, available)

  const freeSymbolAfter = (current: number, others: number[]): number => {
    for (let k = 1; k <= SYMBOLS.length; k++) {
      const s = (current + k) % SYMBOLS.length
      if (!others.includes(s)) return s
    }
    return current
  }
  const cycleSymbol = (id: string) => {
    const p = players.find((x) => x.id === id)
    if (!p) return
    const others = players.filter((x) => x.id !== id).map((x) => x.symbol)
    const s = freeSymbolAfter(p.symbol, others)
    setPlayers(players.map((x) => (x.id === id ? { ...x, symbol: s } : x)))
  }
  const addPlayer = () => {
    if (players.length >= MAX_PLAYERS) return
    const used = players.map((p) => p.symbol)
    const s = SYMBOLS.findIndex((_, i) => !used.includes(i))
    setPlayers([...players, { id: newId(), name: '', symbol: s < 0 ? 0 : s }])
  }
  const toggleCat = (c: string) => {
    const next = new Set(selected)
    if (next.has(c)) next.delete(c)
    else next.add(c)
    setSettings({ ...settings, categories: cats.filter((x) => next.has(x)) })
  }

  const panel = (
    <div className="setup">
      {multiOk && <JoinCard onJoin={props.onJoin} onTv={multi ? props.onBecomeTv : undefined} resumeCode={props.resumeCode} />}

      <section className="card">
        <h2>Wie spielt ihr?</h2>
        <div className="segmented mode-switch" role="radiogroup" aria-label="Spielweise">
          <button
            type="button"
            role="radio"
            aria-checked={multi}
            className={multi ? 'on' : ''}
            disabled={!multiOk}
            onClick={() => props.setMode('multi')}
          >
            Jeder am eigenen Handy
          </button>
          <button type="button" role="radio" aria-checked={!multi} className={!multi ? 'on' : ''} onClick={() => props.setMode('pass')}>
            Ein Handy reihum
          </button>
        </div>
        {!multiOk && props.tvAvail !== 'checking' && (
          <p className="hint">
            {props.tvAvail === 'offline'
              ? 'Mit eigenen Handys spielen geht nur mit Internet.'
              : 'Mit eigenen Handys spielen braucht Upstash Redis (siehe README).'}
          </p>
        )}
        {multi ? (
          props.hostRoom ? (
            <div className="room-open">
              <p>
                Dein Raum <strong className="room-code">{props.hostRoom.code}</strong> ist offen.
              </p>
              <p className="hint">Geänderte Kategorien und Fragenanzahl gelten ab dem nächsten Spielstart im Raum.</p>
              <div className="row gap-s wrap">
                <button type="button" className="btn primary grow" onClick={props.onBackToRoom}>
                  Zurück zum Raum
                </button>
                <button type="button" className="btn secondary" onClick={props.onCloseRoom}>
                  Raum schließen
                </button>
              </div>
            </div>
          ) : (
            <p className="hint">
              Öffne den Raum auf deinem Handy: Dort siehst nur du die Lösung und die nächste Frage und schaltest weiter. Am Laptop am
              Fernseher oben den Raumcode eingeben und „Dieses Gerät ist der Fernseher“ tippen – dort erscheint der QR-Code für die
              Mitspieler. Bis zu 8 Mitspieler, alle tippen gleichzeitig.
            </p>
          )
        ) : (
          <>
            <ul className="player-list">
              {players.map((p, i) => (
                <li key={p.id} className="player-row">
                  <button
                    type="button"
                    className="symbol-btn"
                    onClick={() => cycleSymbol(p.id)}
                    aria-label={`Symbol wechseln (jetzt: ${symbolOf(p.symbol).name})`}
                    title="Antippen für nächstes freies Symbol"
                  >
                    <SymbolBadge symbol={p.symbol} size={44} />
                  </button>
                  <input
                    className="text-input"
                    value={p.name}
                    maxLength={20}
                    placeholder={`Spieler ${i + 1}`}
                    aria-label={`Name von Spieler ${i + 1}`}
                    onChange={(e) => setPlayers(players.map((x) => (x.id === p.id ? { ...x, name: e.target.value } : x)))}
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setPlayers(players.filter((x) => x.id !== p.id))}
                    disabled={players.length <= 1}
                    aria-label={`Spieler ${i + 1} entfernen`}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
            {players.length < MAX_PLAYERS && (
              <button type="button" className="btn secondary wide" onClick={addPlayer}>
                + Mitspieler hinzufügen
              </button>
            )}
            <p className="hint">Tipp: Symbol antippen, um es zu wechseln.</p>
          </>
        )}
      </section>

      <section className="card">
        <div className="row between">
          <h2>Kategorien</h2>
          <div className="row gap-s">
            <button type="button" className="btn small secondary" onClick={() => setSettings({ ...settings, categories: null })}>
              Alle
            </button>
            <button type="button" className="btn small secondary" onClick={() => setSettings({ ...settings, categories: [] })}>
              Keine
            </button>
          </div>
        </div>
        <div className="chips">
          {cats.map((c) => (
            <button
              key={c}
              type="button"
              className={`chip${selected.has(c) ? ' on' : ''}`}
              aria-pressed={selected.has(c)}
              onClick={() => toggleCat(c)}
            >
              {c} <span className="chip-count">{counts.get(c) ?? 0}</span>
            </button>
          ))}
          {cats.length === 0 && <p className="hint">Noch keine vollständigen Fragen – öffne den Fragen-Editor.</p>}
        </div>

        <h3>Fragenanzahl</h3>
        <div className="segmented" role="radiogroup" aria-label="Fragenanzahl">
          {COUNTS.map((c) => (
            <button
              key={String(c.v)}
              type="button"
              role="radio"
              aria-checked={settings.count === c.v}
              className={settings.count === c.v ? 'on' : ''}
              onClick={() => setSettings({ ...settings, count: c.v })}
            >
              {c.label}
            </button>
          ))}
        </div>

        <h3>Reihenfolge</h3>
        <div className="segmented" role="radiogroup" aria-label="Reihenfolge">
          <button
            type="button"
            role="radio"
            aria-checked={settings.order === 'random'}
            className={settings.order === 'random' ? 'on' : ''}
            onClick={() => setSettings({ ...settings, order: 'random' })}
          >
            Zufällig
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={settings.order === 'list'}
            className={settings.order === 'list' ? 'on' : ''}
            onClick={() => setSettings({ ...settings, order: 'list' })}
          >
            Wie in der Liste
          </button>
        </div>
        <p className="hint">
          {roundSize} {roundSize === 1 ? 'Frage' : 'Fragen'} in dieser Runde
          {incomplete > 0 && ` · ${incomplete} unvollständige ${incomplete === 1 ? 'wird' : 'werden'} übersprungen`}
        </p>
      </section>

      {multi ? (
        !props.hostRoom && (
          <>
            <button type="button" className="btn primary big wide" onClick={openRoom} disabled={opening || roundSize === 0}>
              {opening ? 'Öffne den Raum …' : 'Raum öffnen'}
            </button>
            {openError && (
              <p className="status error" role="alert">
                {openError}
              </p>
            )}
          </>
        )
      ) : (
        <>
          <button type="button" className="btn primary big wide" onClick={props.onStart} disabled={roundSize === 0 || !world}>
            {world ? 'Los geht’s!' : 'Karte wird geladen …'}
          </button>

          <section className="card">
            <h2>Fernseher</h2>
            <TvSection {...props} />
          </section>
        </>
      )}

      <button type="button" className="btn secondary wide" onClick={props.onEditor}>
        Fragen bearbeiten
      </button>
    </div>
  )

  return <Shell tallPanel panel={panel} map={<MapCanvas world={world} interactive ariaLabel="Weltkarte (Vorschau)" />} />
}

function JoinCard({
  onJoin,
  onTv,
  resumeCode,
}: {
  onJoin: (code: string) => void
  onTv?: (code: string) => void
  resumeCode: string | null
}) {
  const [code, setCode] = useState('')
  const valid = CODE_RE.test(code)
  return (
    <section className="card join-card">
      <h2>Raumcode eingeben</h2>
      <p className="hint">
        Hat schon jemand einen Raum geöffnet? Dann hier mitspielen{onTv ? ' – oder dieses Gerät zum Fernseher machen' : ''}.
      </p>
      <form
        className="row gap-s"
        onSubmit={(e) => {
          e.preventDefault()
          if (valid) onJoin(code)
        }}
      >
        <input
          className="text-input code-input"
          value={code}
          onChange={(e) => setCode(normalizeCode(e.target.value))}
          placeholder="CODE"
          aria-label="Raumcode"
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          inputMode="text"
        />
        <button type="submit" className="btn primary grow" disabled={!valid}>
          Mitspielen
        </button>
      </form>
      {onTv && (
        <button type="button" className="btn secondary wide" disabled={!valid} onClick={() => onTv(code)}>
          Dieses Gerät ist der Fernseher
        </button>
      )}
      {resumeCode && (
        <button type="button" className="btn secondary wide" onClick={() => onJoin(resumeCode)}>
          Zurück in Raum {resumeCode}
        </button>
      )}
    </section>
  )
}

function TvSection({ tvAvail, room, tvSync, onConnectTv, onDisconnectTv, onBecomeTv }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [asTv, setAsTv] = useState(false)
  const [code, setCode] = useState('')

  if (tvAvail === 'checking') return <p className="hint">Prüfe Fernseher-Modus …</p>
  if (tvAvail !== 'ok') {
    return (
      <p className="hint">
        {tvAvail === 'offline'
          ? 'Der Fernseher-Modus braucht eine Internetverbindung. Das Spiel auf diesem Gerät funktioniert trotzdem.'
          : 'Der Fernseher-Modus ist nicht eingerichtet (Upstash Redis fehlt, siehe README). Das Spiel auf diesem Gerät funktioniert trotzdem.'}
      </p>
    )
  }

  const link = room ? `${window.location.origin}/?tv=${room.code}` : ''

  return (
    <div className="tv-section">
      {room ? (
        <>
          <p>
            Raumcode: <strong className="room-code">{room.code}</strong>
          </p>
          <p className="hint">
            Am Laptop diese Seite öffnen, „Dieses Gerät ist der Fernseher“ wählen und den Code eingeben – oder direkt{' '}
            <span className="mono">{link}</span> öffnen.
          </p>
          <p className={`status ${tvSync}`} role="status">
            {tvSync === 'error' ? 'Verbindung unterbrochen – versuche es weiter …' : 'Fernseher wird mit dem Spiel versorgt.'}
          </p>
          <button type="button" className="btn secondary" onClick={onDisconnectTv}>
            Fernseher trennen
          </button>
        </>
      ) : (
        <>
          <p className="hint">Zeigt Fragen, Auflösung und Endstand groß auf einem Laptop am Fernseher.</p>
          <button
            type="button"
            className="btn secondary wide"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              setError(null)
              try {
                await onConnectTv()
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Fehler')
              } finally {
                setBusy(false)
              }
            }}
          >
            {busy ? 'Erzeuge Raumcode …' : 'Raumcode für den Fernseher erzeugen'}
          </button>
          {error && <p className="status error">{error}</p>}
        </>
      )}
      <hr />
      {asTv ? (
        <form
          className="row gap-s"
          onSubmit={(e) => {
            e.preventDefault()
            if (CODE_RE.test(code)) onBecomeTv(code)
          }}
        >
          <input
            className="text-input code-input"
            value={code}
            onChange={(e) => setCode(normalizeCode(e.target.value))}
            placeholder="CODE"
            aria-label="Raumcode"
            autoCapitalize="characters"
            autoComplete="off"
            inputMode="text"
            autoFocus
          />
          <button type="submit" className="btn primary" disabled={!CODE_RE.test(code)}>
            Verbinden
          </button>
        </form>
      ) : (
        <button type="button" className="btn secondary wide" onClick={() => setAsTv(true)}>
          Dieses Gerät ist der Fernseher
        </button>
      )}
    </div>
  )
}
