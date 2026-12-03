import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ConfirmProvider } from './components/Confirm'
import { newGame, pickQuestions, type GameState, type Settings } from './lib/game'
import { isComplete, loadQuestions, newId, saveQuestions } from './lib/questions'
import { checkTv, createRoom, normalizeCode, pushState, type TvAvailability, type TvRoom } from './lib/tv'
import { buildTvState } from './lib/tvState'
import type { Player, StoredQuestion } from './lib/types'
import { loadJson, saveJson } from './lib/util'
import { loadWorld, type World } from './lib/world'
import { EditorScreen } from './screens/Editor'
import { GameScreen } from './screens/Game'
import { SetupScreen } from './screens/Setup'
import { TvScreen } from './screens/Tv'

type View = 'setup' | 'game' | 'editor' | 'tv'

const K_PLAYERS = 'woliegts.players.v1'
const K_SETTINGS = 'woliegts.settings.v1'
const K_GAME = 'woliegts.game.v1'
const K_ROOM = 'woliegts.tvroom.v1'

const defaultPlayers = (): Player[] => [
  { id: newId(), name: '', symbol: 0 },
  { id: newId(), name: '', symbol: 1 },
]

function initialTvCode(): string | null {
  const p = new URLSearchParams(window.location.search).get('tv')
  return p != null ? normalizeCode(p) : null
}

export default function App() {
  const [tvCode, setTvCode] = useState<string | null>(initialTvCode)
  const [world, setWorld] = useState<World | null>(null)
  const [worldError, setWorldError] = useState(false)
  const [questions, setQuestions] = useState<StoredQuestion[]>(loadQuestions)
  const [players, setPlayers] = useState<Player[]>(() => loadJson(K_PLAYERS, defaultPlayers()))
  const [settings, setSettings] = useState<Settings>(() =>
    loadJson<Settings>(K_SETTINGS, { categories: null, count: 10, order: 'random' }),
  )
  const [game, setGame] = useState<GameState | null>(() => loadJson<GameState | null>(K_GAME, null))
  const [view, setView] = useState<View>(() => (tvCode !== null ? 'tv' : game ? 'game' : 'setup'))
  const [tvAvail, setTvAvail] = useState<TvAvailability>('checking')
  const [room, setRoom] = useState<TvRoom | null>(() => loadJson<TvRoom | null>(K_ROOM, null))
  const [tvSync, setTvSync] = useState<'idle' | 'ok' | 'error'>('idle')

  const retryWorld = useCallback(() => {
    setWorldError(false)
    loadWorld()
      .then(setWorld)
      .catch(() => setWorldError(true))
  }, [])
  useEffect(retryWorld, [retryWorld])

  useEffect(() => {
    let alive = true
    const run = () => checkTv().then((a) => alive && setTvAvail(a))
    run()
    window.addEventListener('online', run)
    return () => {
      alive = false
      window.removeEventListener('online', run)
    }
  }, [])

  useEffect(() => saveQuestions(questions), [questions])
  useEffect(() => saveJson(K_PLAYERS, players), [players])
  useEffect(() => saveJson(K_SETTINGS, settings), [settings])
  useEffect(() => saveJson(K_GAME, game), [game])
  useEffect(() => saveJson(K_ROOM, room), [room])

  // ---- Fernseher: Zustand bei jeder Änderung senden ----
  const tvState = useMemo(() => buildTvState(view === 'game' ? game : null, players, world), [view, game, players, world])
  const tvJson = useMemo(() => JSON.stringify(tvState), [tvState])
  const sending = useRef(false)
  const pending = useRef<string | null>(null)
  const roomRef = useRef(room)
  roomRef.current = room
  const flush = useCallback(async () => {
    if (sending.current) return
    sending.current = true
    try {
      while (pending.current && roomRef.current) {
        const body = pending.current
        try {
          await pushState(roomRef.current, JSON.parse(body))
          if (pending.current === body) pending.current = null
          setTvSync('ok')
        } catch {
          setTvSync('error')
          await new Promise((r) => setTimeout(r, 3000))
        }
      }
    } finally {
      sending.current = false
    }
  }, [])
  useEffect(() => {
    if (!room || tvAvail !== 'ok' || view === 'tv') return
    pending.current = tvJson
    const id = setTimeout(() => void flush(), 120)
    return () => clearTimeout(id)
  }, [tvJson, room, tvAvail, view, flush])

  const connectTv = async (): Promise<void> => {
    const r = await createRoom(tvState)
    setRoom(r)
    setTvSync('ok')
  }
  const disconnectTv = () => {
    setRoom(null)
    pending.current = null
    setTvSync('idle')
  }

  // ---- Spielsteuerung ----
  const completeQuestions = useMemo(() => questions.filter(isComplete), [questions])

  const startGame = () => {
    const ps = players.map((p, i) => ({ ...p, name: p.name.trim() || `Spieler ${i + 1}` }))
    const qs = pickQuestions(completeQuestions, settings)
    if (qs.length === 0 || ps.length === 0) return
    setGame(newGame(ps, qs))
    setView('game')
  }
  const playAgain = () => {
    if (!game) return
    const qs = pickQuestions(completeQuestions, settings)
    if (qs.length === 0) return
    setGame(newGame(game.players, qs))
  }
  const toStart = () => {
    setGame(null)
    setView('setup')
  }

  const enterTv = (code: string) => {
    const c = normalizeCode(code)
    setTvCode(c)
    const url = new URL(window.location.href)
    url.searchParams.set('tv', c)
    window.history.replaceState(null, '', url)
    setView('tv')
  }
  const leaveTv = () => {
    const url = new URL(window.location.href)
    url.searchParams.delete('tv')
    window.history.replaceState(null, '', url)
    setTvCode(null)
    setView(game ? 'game' : 'setup')
  }

  let content
  if (view === 'tv' && tvCode !== null) {
    content = <TvScreen code={tvCode} world={world} onLeave={leaveTv} />
  } else if (view === 'editor') {
    content = <EditorScreen world={world} questions={questions} setQuestions={setQuestions} onBack={() => setView('setup')} />
  } else if (view === 'game' && game) {
    content = (
      <GameScreen
        world={world}
        game={game}
        setGame={setGame}
        onPlayAgain={playAgain}
        onToStart={toStart}
        tvCode={room?.code ?? null}
        tvSync={tvSync}
      />
    )
  } else {
    content = (
      <SetupScreen
        world={world}
        players={players}
        setPlayers={setPlayers}
        settings={settings}
        setSettings={setSettings}
        questions={questions}
        onStart={startGame}
        onEditor={() => setView('editor')}
        tvAvail={tvAvail}
        room={room}
        tvSync={tvSync}
        onConnectTv={connectTv}
        onDisconnectTv={disconnectTv}
        onBecomeTv={enterTv}
      />
    )
  }

  return (
    <ConfirmProvider>
      {content}
      {worldError && (
        <div className="toast" role="alert">
          Die Karte konnte nicht geladen werden.{' '}
          <button type="button" className="btn small" onClick={retryWorld}>
            Nochmal versuchen
          </button>
        </div>
      )}
    </ConfirmProvider>
  )
}
