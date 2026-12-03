import { useEffect, useMemo, useRef, useState } from 'react'
import { useConfirm } from '../components/Confirm'
import { Header, Shell } from '../components/Layout'
import { MapCanvas, type MapDash, type MapPin, type MapView } from '../components/MapView'
import { GiftIcon, SymbolBadge, symbolOf } from '../components/Symbols'
import {
  advance,
  currentPlayer,
  currentQuestion,
  placeGuess,
  ranking,
  skipQuestion,
  standings,
  winners,
  type GameState,
} from '../lib/game'
import type { LonLat, Player } from '../lib/types'
import { formatKm } from '../lib/util'
import { giftPoints } from '../lib/tvState'
import type { World } from '../lib/world'

interface Props {
  world: World | null
  game: GameState
  setGame: (g: GameState) => void
  onPlayAgain: () => void
  onToStart: () => void
  tvCode: string | null
  tvSync: 'idle' | 'ok' | 'error'
}

export function GameScreen(props: Props) {
  const { game } = props
  const ask = useConfirm()
  const quit = async () => {
    if (await ask('Spiel wirklich beenden? Der Spielstand geht verloren.', { ok: 'Beenden', danger: true })) props.onToStart()
  }
  const headerRight = (
    <>
      {props.tvCode && (
        <span className={`tv-badge ${props.tvSync}`} title="Fernseher verbunden">
          TV {props.tvCode}
        </span>
      )}
      {game.phase !== 'final' && (
        <button type="button" className="btn small on-red" onClick={quit}>
          Beenden
        </button>
      )}
    </>
  )

  switch (game.phase) {
    case 'handoff':
      return <Handoff {...props} />
    case 'turn':
      return <Turn {...props} headerRight={headerRight} />
    case 'reveal':
      return <Reveal {...props} headerRight={headerRight} />
    case 'final':
      return <Final {...props} headerRight={headerRight} />
  }
}

function QuestionHead({ game }: { game: GameState }) {
  const q = currentQuestion(game)
  return (
    <div className="question-head">
      <div className="meta">
        Frage {game.qIndex + 1} von {game.questions.length}
        {q?.c ? ` · ${q.c}` : ''}
      </div>
      <h2 className="question">{q?.q}</h2>
    </div>
  )
}

function Handoff({ game, setGame }: Props) {
  const p = currentPlayer(game)
  const btn = useRef<HTMLButtonElement>(null)
  useEffect(() => btn.current?.focus({ preventScroll: true }), [game.turn, game.qIndex])
  if (!p) return null
  return (
    <div className="handoff" role="dialog" aria-modal="true" aria-labelledby="handoff-title">
      <Header />
      <div className="handoff-body">
        <div className="handoff-meta">
          Frage {game.qIndex + 1} von {game.questions.length}
        </div>
        <SymbolBadge symbol={p.symbol} size={128} />
        <h2 id="handoff-title">
          Jetzt ist <span className="name">{p.name}</span> dran
        </h2>
        <p className="handoff-sub">Gib das Handy weiter!</p>
        <button ref={btn} type="button" className="btn gold big" onClick={() => setGame({ ...game, phase: 'turn' })}>
          Ich bin {p.name}, los!
        </button>
      </div>
    </div>
  )
}

function Turn({ world, game, setGame, headerRight }: Props & { headerRight: React.ReactNode }) {
  const ask = useConfirm()
  const p = currentPlayer(game)
  const [pin, setPin] = useState<LonLat | null>(null)
  useEffect(() => setPin(null), [game.qIndex, game.turn])
  if (!p) return null

  const confirm = () => {
    if (!pin || !world) return
    setGame(placeGuess(game, pin, (id) => world.byId.get(id)?.feature))
  }
  const skip = async () => {
    if (await ask('Diese Frage für alle überspringen? Es gibt dafür keine Punkte.', { ok: 'Überspringen' })) {
      setGame(skipQuestion(game))
    }
  }

  const panel = (
    <div className="turn">
      <QuestionHead game={game} />
      <div className="who">
        <SymbolBadge symbol={p.symbol} size={40} />
        <span>
          <strong>{p.name}</strong> ist dran
        </span>
      </div>
      <p className="hint" aria-live="polite">
        {pin ? 'Nochmal tippen verschiebt die Stecknadel.' : 'Tippe auf die Karte, um deine Stecknadel zu setzen.'}
      </p>
      <div className="row gap-s">
        <button type="button" className="btn primary big grow" disabled={!pin} onClick={confirm}>
          Festlegen
        </button>
        <button type="button" className="btn secondary" onClick={skip}>
          Frage überspringen
        </button>
      </div>
    </div>
  )
  const pins: MapPin[] = pin ? [{ id: p.id, at: pin, symbol: p.symbol }] : []
  return (
    <Shell
      key={`turn-${game.qIndex}-${game.turn}`}
      headerRight={headerRight}
      panel={panel}
      map={<MapCanvas world={world} interactive onTap={setPin} pins={pins} ariaLabel="Weltkarte – tippe, um deine Stecknadel zu setzen" />}
    />
  )
}

function rowFor(r: { player: Player; guess: { km: number; points: number } }, rank: number) {
  const hit = r.guess.km === 0
  return (
    <li key={r.player.id} className={`rank-row${hit ? ' hit' : ''}`}>
      <span className="rank">{rank}.</span>
      <SymbolBadge symbol={r.player.symbol} size={36} />
      <span className="rname">{r.player.name}</span>
      <span className="rkm">{hit ? <strong className="bullseye">Volltreffer!</strong> : formatKm(r.guess.km)}</span>
      <span className="rpts">+{r.guess.points}</span>
    </li>
  )
}

function Reveal({ world, game, setGame, headerRight }: Props & { headerRight: React.ReactNode }) {
  const round = game.history[game.history.length - 1]
  const btn = useRef<HTMLButtonElement>(null)
  useEffect(() => btn.current?.focus({ preventScroll: true }), [game.qIndex])
  const rows = useMemo(() => (round ? ranking(game, round.guesses) : []), [game, round])
  const mapData = useMemo(() => {
    if (!round) return null
    const q = round.question
    const pins: MapPin[] = rows.map((r) => ({ id: r.player.id, at: r.guess.at, symbol: r.player.symbol }))
    const dashes: MapDash[] = rows
      .filter((r) => r.guess.nearest && r.guess.km > 0)
      .map((r) => ({ from: r.guess.at, to: r.guess.nearest! }))
    const pts: LonLat[] = [...pins.map((p) => p.at), ...rows.flatMap((r) => (r.guess.nearest ? [r.guess.nearest] : []))]
    if (q.t !== 'c') pts.push(...q.g.flat())
    const view: MapView = { key: `reveal-${game.qIndex}`, points: pts, countryIds: q.t === 'c' && q.land ? [q.land] : [] }
    return { pins, dashes, view }
  }, [round, rows, game.qIndex])
  if (!round || !mapData) return null
  const q = round.question
  const last = game.qIndex + 1 >= game.questions.length

  const panel = (
    <div className="reveal">
      <div className="meta">
        Frage {game.qIndex + 1} von {game.questions.length} · {q.c}
      </div>
      <p className="question small">{q.q}</p>
      <div className="answer" role="status">
        <GiftIcon size={34} />
        <span>{q.a}</span>
      </div>
      {q.i && <p className="info">{q.i}</p>}
      <ol className="ranking">{rows.map((r, i) => rowFor(r, i + 1))}</ol>
      <div className="totals">
        {standings(game).map((s) => (
          <span key={s.player.id} className="total-chip">
            <SymbolBadge symbol={s.player.symbol} size={22} /> {s.score}
          </span>
        ))}
      </div>
      <button ref={btn} type="button" className="btn primary big wide" onClick={() => setGame(advance(game))}>
        {last ? 'Zum Endstand' : 'Nächste Frage'}
      </button>
    </div>
  )
  return (
    <Shell
      key={`reveal-${game.qIndex}`}
      headerRight={headerRight}
      panel={panel}
      map={
        <MapCanvas
          world={world}
          interactive
          pins={mapData.pins}
          dashes={mapData.dashes}
          target={q}
          view={mapData.view}
          ariaLabel={`Auflösung: ${q.a}`}
        />
      }
    />
  )
}

function Final({ world, game, onPlayAgain, onToStart, headerRight }: Props & { headerRight: React.ReactNode }) {
  const st = standings(game)
  const max = Math.max(1, ...st.map((s) => s.score))
  const win = winners(game)
  const gifts = useMemo(
    () => game.history.filter((h) => !h.skipped).flatMap((h) => giftPoints(h.question, world)),
    [game.history, world],
  )
  const view = useMemo<MapView>(() => ({ key: `final-${gifts.length}`, points: gifts, countryIds: [] }), [gifts])
  const played = game.history.filter((h) => !h.skipped).length

  const panel = (
    <div className="final">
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
      <ul className="bars">
        {st.map((s) => (
          <li key={s.player.id} className={win.some((w) => w.id === s.player.id) ? 'top' : ''}>
            <SymbolBadge symbol={s.player.symbol} size={36} />
            <div className="bar-wrap">
              <div className="bar-label">
                <span>{s.player.name}</span>
                <strong>{s.score}</strong>
              </div>
              <div className="bar-track">
                <div className="bar" style={{ width: `${(s.score / max) * 100}%`, background: symbolOf(s.player.symbol).color }} />
              </div>
            </div>
          </li>
        ))}
      </ul>
      <p className="hint">
        {played} {played === 1 ? 'Frage' : 'Fragen'} gespielt · max. {played * 100} Punkte
      </p>
      <div className="row gap-s">
        <button type="button" className="btn primary big grow" onClick={onPlayAgain}>
          Nochmal spielen
        </button>
        <button type="button" className="btn secondary big" onClick={onToStart}>
          Zum Start
        </button>
      </div>
    </div>
  )
  return <Shell key="final" tallPanel headerRight={headerRight} panel={panel} map={<MapCanvas world={world} interactive gifts={gifts} view={view} />} />
}
