// Spiellogik für den Mitspiel-Raum: alle tippen gleichzeitig auf dem eigenen Handy,
// der Spielleiter-Bildschirm wertet aus.
import { advance, currentQuestion, newGame, skipQuestion, type GameState, type Guess } from './game'
import type { ServerPlayer } from './room'
import { evaluate, type CountryFeature } from './scoring'
import { buildTvState, tvPlayers } from './tvState'
import type { TvState } from './tvTypes'
import type { LonLat, Player, Question } from './types'
import type { World } from './world'

export const MAX_ROOM_PLAYERS = 8

/** multi = jeder am eigenen Handy, pass = ein Handy geht reihum */
export type PlayMode = 'multi' | 'pass'
const SYMBOL_COUNT = 8

/** Spielstand im Mitspiel-Raum. phase 'turn' = Frage ist offen, alle tippen. */
export interface MultiGame extends GameState {
  /** Kennung der aktuellen Frage (neu für jede Frage, auch über Spiele hinweg). */
  k: number
}

export function newRoundKey(prev = 0): number {
  return Math.max(Date.now(), prev + 1)
}

/** Mitspielerliste aus dem Server-Stand: nach Beitritt sortiert, höchstens 8,
 *  doppelte Symbole bekommt der später Beigetretene neu zugeteilt. */
export function rosterFrom(server: ServerPlayer[]): Player[] {
  const sorted = [...server].sort((a, b) => a.t - b.t || a.id.localeCompare(b.id)).slice(0, MAX_ROOM_PLAYERS)
  const used = new Set<number>()
  return sorted.map((p) => {
    let s = Number.isInteger(p.symbol) && p.symbol >= 0 && p.symbol < SYMBOL_COUNT ? p.symbol : 0
    if (used.has(s)) {
      for (let i = 0; i < SYMBOL_COUNT; i++) {
        if (!used.has(i)) {
          s = i
          break
        }
      }
    }
    used.add(s)
    return { id: p.id, name: p.name.trim() || 'Gast', symbol: s }
  })
}

export function newMultiGame(players: Player[], questions: Question[], prevK = 0): MultiGame {
  return { ...newGame(players, questions), phase: 'turn', k: newRoundKey(prevK) }
}

const samePlayers = (a: Player[], b: Player[]) =>
  a.length === b.length && a.every((p, i) => p.id === b[i]!.id && p.name === b[i]!.name && p.symbol === b[i]!.symbol)

/** Übernimmt Beitritte, Austritte und Namensänderungen ins laufende Spiel.
 *  Punkte von Ausgetretenen bleiben gespeichert, falls sie wiederkommen. */
export function syncPlayers(g: MultiGame, roster: Player[]): MultiGame {
  if (samePlayers(g.players, roster)) return g
  const scores = { ...g.scores }
  for (const p of roster) scores[p.id] ??= 0
  return { ...g, players: roster, scores }
}

/** Nur Tipps von aktuellen Mitspielern zählen. */
export function answered(g: MultiGame, pins: Record<string, LonLat>): string[] {
  return g.players.filter((p) => pins[p.id]).map((p) => p.id)
}

export function allAnswered(g: MultiGame, pins: Record<string, LonLat>): boolean {
  return g.phase === 'turn' && g.players.length > 0 && answered(g, pins).length === g.players.length
}

export function revealMulti(g: MultiGame, pins: Record<string, LonLat>, getCountry: (id: string) => CountryFeature | undefined): MultiGame {
  const q = currentQuestion(g)
  if (!q || g.phase !== 'turn') return g
  const guesses: Record<string, Guess> = {}
  for (const p of g.players) {
    const at = pins[p.id]
    if (!at) continue
    const r = evaluate(at, q, getCountry)
    const km = Number.isFinite(r.km) ? r.km : 20015 // Ziel fehlt: halber Erdumfang, 0 Punkte
    guesses[p.id] = { at, km, points: r.points, nearest: r.nearest }
  }
  const scores = { ...g.scores }
  for (const [id, gu] of Object.entries(guesses)) scores[id] = (scores[id] ?? 0) + gu.points
  return { ...g, guesses, scores, phase: 'reveal', history: [...g.history, { question: q, guesses, skipped: false }] }
}

function reopen(prev: MultiGame, a: GameState): MultiGame {
  if (a.phase === 'final') return { ...a, k: prev.k }
  return { ...a, phase: 'turn', k: newRoundKey(prev.k) }
}

/** Von der Auflösung zur nächsten Frage (oder zum Endstand). */
export function nextMulti(g: MultiGame): MultiGame {
  if (g.phase !== 'reveal') return g
  return reopen(g, advance(g))
}

const qKey = (q: Question) => `${q.c}\u0000${q.q}`

/** Die Frage nach der aktuellen – Vorschau nur für den Spielleiter. */
export function upcoming(g: MultiGame): Question | null {
  if (g.phase === 'final') return null
  return g.questions[g.qIndex + 1] ?? null
}

function freeQuestions(g: MultiGame, pool: Question[]): Question[] {
  const used = new Set(g.questions.map(qKey))
  return pool.filter((q) => !used.has(qKey(q)))
}

export function canSwapNext(g: MultiGame, pool: Question[]): boolean {
  return upcoming(g) !== null && freeQuestions(g, pool).length > 0
}

/** Tauscht die nächste Frage gegen eine zufällige, in diesem Spiel noch nicht vorkommende aus dem Pool. */
export function swapNext(g: MultiGame, pool: Question[], rnd: () => number = Math.random): MultiGame {
  if (!upcoming(g)) return g
  const free = freeQuestions(g, pool)
  if (free.length === 0) return g
  const pick = free[Math.min(free.length - 1, Math.floor(rnd() * free.length))]!
  const questions = [...g.questions]
  questions[g.qIndex + 1] = pick
  return { ...g, questions }
}

/** Wo steht eine Frage im laufenden Spiel? null = kommt (noch) nicht vor. */
export type QuestionSlot = { kind: 'asked' } | { kind: 'current' } | { kind: 'next' } | { kind: 'later'; n: number } | null

export function slotOf(g: MultiGame, q: Question): QuestionSlot {
  const key = qKey(q)
  const i = g.questions.findIndex((x) => qKey(x) === key)
  if (i < 0) return null
  if (i < g.qIndex || (i === g.qIndex && g.phase === 'final')) return { kind: 'asked' }
  if (i === g.qIndex) return { kind: 'current' }
  if (i === g.qIndex + 1) return { kind: 'next' }
  return { kind: 'later', n: i + 1 }
}

/** Kann der Spielleiter q als nächste Frage aussuchen? */
export function canPickNext(g: MultiGame, q: Question): boolean {
  if (g.phase === 'final') return false
  const s = slotOf(g, q)
  return s === null || s.kind === 'later'
}

/** Macht q zur nächsten Frage (nur der Spielleiter sieht das vorher):
 *  - kommt q später ohnehin dran, wird sie vorgezogen, die anderen rücken nach;
 *  - sonst ersetzt q die geplante nächste Frage (die Fragenanzahl bleibt gleich);
 *  - ist die aktuelle Frage die letzte, wird q angehängt.
 *  Schon gestellte und die aktuelle Frage lassen sich nicht wählen. */
export function pickNext(g: MultiGame, q: Question): MultiGame {
  if (!canPickNext(g, q)) return g
  const at = g.qIndex + 1
  const questions = [...g.questions]
  const s = slotOf(g, q)
  if (s?.kind === 'later') {
    const [moved] = questions.splice(s.n - 1, 1)
    questions.splice(at, 0, moved!)
  } else if (at < questions.length) {
    questions[at] = q
  } else {
    questions.push(q)
  }
  return { ...g, questions }
}

/** Fragen fürs neue Spiel mit selbst ausgesuchter erster Frage. Ist sie schon dabei, wird sie
 *  vorgezogen; sonst kommt sie vorne dazu, und wenn die Anzahl dann zu groß wäre, fällt die letzte weg. */
export function withFirst(qs: Question[], first: Question | null, max: number = Infinity): Question[] {
  if (!first) return qs
  const key = qKey(first)
  return [first, ...qs.filter((x) => qKey(x) !== key)].slice(0, Math.max(1, max))
}

export function skipMulti(g: MultiGame): MultiGame {
  if (g.phase !== 'turn') return g
  return reopen(g, skipQuestion(g))
}

/** Öffentlicher Stand für Fernseher und Mitspieler-Handys. Tipps bleiben bis zur Auflösung geheim. */
export function buildRoomState(g: MultiGame | null, roster: Player[], pins: Record<string, LonLat>, world: World | null): TvState {
  if (!g) return { v: 1, m: 'multi', k: 0, s: 'lobby', players: tvPlayers(roster) }
  if (g.phase === 'turn' || g.phase === 'handoff') {
    const q = g.questions[g.qIndex]
    return {
      v: 1,
      m: 'multi',
      k: g.k,
      s: 'question',
      players: tvPlayers(g.players, g.scores),
      n: g.qIndex + 1,
      total: g.questions.length,
      c: q?.c ?? '',
      q: q?.q ?? '',
      current: null,
      done: answered(g, pins),
    }
  }
  return { ...buildTvState(g, [], world), m: 'multi', k: g.k }
}
