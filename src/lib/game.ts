import { evaluate, type CountryFeature } from './scoring'
import type { LonLat, Player, Question } from './types'
import { shuffle } from './util'

export interface Guess {
  at: LonLat
  km: number
  points: number
  nearest: LonLat | null
}

export interface Round {
  question: Question
  guesses: Record<string, Guess>
  skipped: boolean
}

export type Phase = 'handoff' | 'turn' | 'reveal' | 'final'

export interface GameState {
  players: Player[]
  questions: Question[]
  qIndex: number
  /** Position in der Zugreihenfolge der aktuellen Frage. */
  turn: number
  phase: Phase
  guesses: Record<string, Guess>
  history: Round[]
  scores: Record<string, number>
}

export type QuestionCount = 5 | 10 | 15 | 20 | 'all'
export type QuestionOrder = 'random' | 'list'

export interface Settings {
  categories: string[] | null // null = alle
  count: QuestionCount
  order: QuestionOrder
}

export function pickQuestions(all: Question[], s: Settings): Question[] {
  const cats = s.categories ? new Set(s.categories) : null
  let qs = all.filter((q) => !cats || cats.has(q.c))
  if (s.order === 'random') qs = shuffle(qs)
  return s.count === 'all' ? qs : qs.slice(0, s.count)
}

export function newGame(players: Player[], questions: Question[]): GameState {
  return {
    players,
    questions,
    qIndex: 0,
    turn: 0,
    phase: 'handoff',
    guesses: {},
    history: [],
    scores: Object.fromEntries(players.map((p) => [p.id, 0])),
  }
}

/** Zugreihenfolge: Wer anfängt, wechselt von Frage zu Frage. */
export function turnOrder(g: Pick<GameState, 'players' | 'qIndex'>): Player[] {
  const n = g.players.length
  if (n === 0) return []
  const start = g.qIndex % n
  return [...g.players.slice(start), ...g.players.slice(0, start)]
}

export function currentPlayer(g: GameState): Player | undefined {
  return turnOrder(g)[g.turn]
}

export function currentQuestion(g: GameState): Question | undefined {
  return g.questions[g.qIndex]
}

export function placeGuess(
  g: GameState,
  at: LonLat,
  getCountry: (id: string) => CountryFeature | undefined,
): GameState {
  const p = currentPlayer(g)
  const q = currentQuestion(g)
  if (!p || !q || g.phase !== 'turn') return g
  const r = evaluate(at, q, getCountry)
  const km = Number.isFinite(r.km) ? r.km : 20015 // Ziel fehlt: halber Erdumfang, 0 Punkte
  const guesses = { ...g.guesses, [p.id]: { at, km, points: r.points, nearest: r.nearest } }
  const last = g.turn + 1 >= g.players.length
  if (!last) return { ...g, guesses, turn: g.turn + 1, phase: 'handoff' }
  const scores = { ...g.scores }
  for (const [id, gu] of Object.entries(guesses)) scores[id] = (scores[id] ?? 0) + gu.points
  return {
    ...g,
    guesses,
    scores,
    phase: 'reveal',
    history: [...g.history, { question: q, guesses, skipped: false }],
  }
}

export function skipQuestion(g: GameState): GameState {
  const q = currentQuestion(g)
  if (!q) return g
  const history = [...g.history, { question: q, guesses: {}, skipped: true }]
  return advance({ ...g, history })
}

export function advance(g: GameState): GameState {
  if (g.qIndex + 1 >= g.questions.length) return { ...g, phase: 'final', guesses: {}, turn: 0 }
  return { ...g, qIndex: g.qIndex + 1, turn: 0, guesses: {}, phase: 'handoff' }
}

export interface Ranked {
  player: Player
  guess: Guess
}

export function ranking(g: Pick<GameState, 'players'>, guesses: Record<string, Guess>): Ranked[] {
  return g.players
    .filter((p) => guesses[p.id])
    .map((p) => ({ player: p, guess: guesses[p.id]! }))
    .sort((a, b) => a.guess.km - b.guess.km || b.guess.points - a.guess.points)
}

export function standings(g: Pick<GameState, 'players' | 'scores'>): { player: Player; score: number }[] {
  return g.players
    .map((p) => ({ player: p, score: g.scores[p.id] ?? 0 }))
    .sort((a, b) => b.score - a.score)
}

export function winners(g: Pick<GameState, 'players' | 'scores'>): Player[] {
  const s = standings(g)
  const top = s[0]?.score ?? 0
  return s.filter((x) => x.score === top).map((x) => x.player)
}
