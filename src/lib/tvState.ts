import { currentPlayer, ranking, winners, type GameState } from './game'
import type { LonLat, Player, Question } from './types'
import type { TvPlayer, TvState } from './tvTypes'
import type { World } from './world'
import { countryLabelPoint } from './world'

const MAX_TV_POINTS = 800

export function tvPlayers(players: Player[], scores: Record<string, number> = {}): TvPlayer[] {
  return players.map((p) => ({ id: p.id, name: p.name, symbol: p.symbol, score: scores[p.id] ?? 0 }))
}

/** Begrenzt die Anzahl der Punkte, damit der Zustand klein bleibt. */
function thin(g: LonLat[][]): LonLat[][] {
  const total = g.reduce((n, l) => n + l.length, 0)
  if (total <= MAX_TV_POINTS) return g
  const step = Math.ceil(total / MAX_TV_POINTS)
  return g.map((l) => l.filter((_, i) => i % step === 0 || i === l.length - 1))
}

export function giftPoints(q: Question, world: World | null): LonLat[] {
  if (q.t === 'p') return q.g.flat()
  if (q.t === 'l') {
    return q.g.filter((l) => l.length > 0).map((l) => l[Math.floor((l.length - 1) / 2)]!)
  }
  const c = q.land && world ? world.byId.get(q.land) : undefined
  return c ? [countryLabelPoint(c)] : []
}

export function buildTvState(game: GameState | null, setupPlayers: Player[], world: World | null): TvState {
  if (!game) return { v: 1, s: 'lobby', players: tvPlayers(setupPlayers) }
  const players = tvPlayers(game.players, game.scores)
  const total = game.questions.length
  if (game.phase === 'final') {
    const gifts = game.history.filter((h) => !h.skipped).flatMap((h) => giftPoints(h.question, world))
    return { v: 1, s: 'final', players, winners: winners(game).map((p) => p.id), gifts: gifts.slice(0, 200) }
  }
  if (game.phase === 'reveal') {
    const round = game.history[game.history.length - 1]
    if (round) {
      const q = round.question
      return {
        v: 1,
        s: 'reveal',
        players,
        n: game.qIndex + 1,
        total,
        c: q.c,
        q: q.q,
        a: q.a,
        i: q.i,
        t: q.t,
        r: q.r,
        land: q.land,
        g: thin(q.g),
        rows: ranking(game, round.guesses).map((x) => ({
          id: x.player.id,
          km: Number.isFinite(x.guess.km) ? Math.round(x.guess.km * 10) / 10 : -1,
          pts: x.guess.points,
          at: x.guess.at,
          nearest: x.guess.nearest,
        })),
      }
    }
  }
  const q = game.questions[game.qIndex]
  return {
    v: 1,
    s: 'question',
    players,
    n: game.qIndex + 1,
    total,
    c: q?.c ?? '',
    q: q?.q ?? '',
    current: currentPlayer(game)?.id ?? null,
    done: Object.keys(game.guesses),
  }
}
