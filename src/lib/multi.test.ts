import { describe, expect, it } from 'vitest'
import {
  allAnswered,
  buildRoomState,
  canPickNext,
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
} from './multi'
import type { Question } from './types'

const q = (name: string, at: [number, number]): Question => ({ c: 'Test', q: name, a: name, i: '', r: 0, t: 'p', land: null, g: [[at]] })
const QS = [q('Aachen', [6.08, 50.78]), q('Rom', [12.5, 41.9])]
const noCountry = () => undefined

describe('rosterFrom', () => {
  it('sortiert nach Beitritt, begrenzt auf 8 und verteilt doppelte Symbole neu', () => {
    const server = Array.from({ length: 10 }, (_, i) => ({ id: `p${i}`, name: ` P${i} `, symbol: 3, t: 100 - i }))
    const r = rosterFrom(server)
    expect(r).toHaveLength(8)
    expect(r[0]!.id).toBe('p9') // am frühesten beigetreten
    expect(r[0]!.symbol).toBe(3)
    expect(new Set(r.map((p) => p.symbol)).size).toBe(8)
    expect(r[0]!.name).toBe('P9')
  })
})

describe('Mitspiel-Runde', () => {
  const players = [
    { id: 'a', name: 'Anna', symbol: 0 },
    { id: 'b', name: 'Ben', symbol: 1 },
  ]

  it('wertet alle Tipps gleichzeitig aus und geht weiter', () => {
    let g = newMultiGame(players, QS)
    expect(g.phase).toBe('turn')
    const k1 = g.k
    expect(allAnswered(g, { a: [6.08, 50.78] })).toBe(false)
    const pins = { a: [6.08, 50.78] as [number, number], b: [12.5, 41.9] as [number, number], fremd: [0, 0] as [number, number] }
    expect(allAnswered(g, pins)).toBe(true)
    g = revealMulti(g, pins, noCountry)
    expect(g.phase).toBe('reveal')
    expect(g.scores.a).toBe(100)
    expect(g.scores.b).toBeLessThan(100)
    expect(Object.keys(g.guesses)).toEqual(['a', 'b'])
    g = nextMulti(g)
    expect(g.phase).toBe('turn')
    expect(g.qIndex).toBe(1)
    expect(g.k).toBeGreaterThan(k1)
    g = nextMulti(g) // nur aus der Auflösung heraus
    expect(g.qIndex).toBe(1)
    g = revealMulti(g, {}, noCountry)
    g = nextMulti(g)
    expect(g.phase).toBe('final')
  })

  it('übernimmt Nachzügler mit 0 Punkten und behält Punkte von Ausgetretenen', () => {
    let g = newMultiGame(players, QS)
    g = revealMulti(g, { a: [6.08, 50.78] }, noCountry)
    const withC = syncPlayers(g, [...players, { id: 'c', name: 'Carla', symbol: 2 }])
    expect(withC.scores.c).toBe(0)
    const withoutA = syncPlayers(withC, withC.players.slice(1))
    expect(withoutA.players.map((p) => p.id)).toEqual(['b', 'c'])
    expect(withoutA.scores.a).toBe(100)
    expect(syncPlayers(withoutA, withoutA.players)).toBe(withoutA)
  })

  it('Überspringen öffnet die nächste Frage', () => {
    const g = skipMulti(newMultiGame(players, QS))
    expect(g.phase).toBe('turn')
    expect(g.qIndex).toBe(1)
    expect(g.history[0]!.skipped).toBe(true)
  })

  it('verrät die Tipps erst bei der Auflösung', () => {
    const g = newMultiGame(players, QS)
    const s = buildRoomState(g, players, { a: [1, 2] }, null)
    expect(s.s).toBe('question')
    expect(s.m).toBe('multi')
    expect(s.k).toBe(g.k)
    expect(JSON.stringify(s)).not.toContain('[1,2]')
    if (s.s === 'question') expect(s.done).toEqual(['a'])
    const lobby = buildRoomState(null, players, {}, null)
    expect(lobby).toMatchObject({ s: 'lobby', m: 'multi', k: 0 })
  })
})

describe('Vorschau und Tauschen der nächsten Frage', () => {
  const players = [{ id: 'a', name: 'Anna', symbol: 0 }]
  const extra = q('Paris', [2.35, 48.86])

  it('zeigt die nächste Frage, aber nicht im öffentlichen Stand', () => {
    const g = newMultiGame(players, QS)
    expect(upcoming(g)?.q).toBe('Rom')
    expect(JSON.stringify(buildRoomState(g, players, {}, null))).not.toContain('Rom')
    const last = nextMulti(revealMulti(g, {}, noCountry))
    expect(upcoming(last)).toBeNull()
  })

  it('tauscht gegen eine noch nicht gespielte Frage', () => {
    const g = newMultiGame(players, QS)
    const pool = [...QS, extra]
    expect(canSwapNext(g, pool)).toBe(true)
    const s = swapNext(g, pool, () => 0)
    expect(s.questions.map((x) => x.q)).toEqual(['Aachen', 'Paris'])
    expect(s.qIndex).toBe(0)
    expect(canSwapNext(g, QS)).toBe(false)
    expect(swapNext(g, QS)).toBe(g)
  })
})

describe('Nächste Frage aussuchen', () => {
  const players = [{ id: 'a', name: 'Anna', symbol: 0 }]
  const A = q('Aachen', [6.08, 50.78])
  const R = q('Rom', [12.5, 41.9])
  const P = q('Paris', [2.35, 48.86])
  const L = q('Lissabon', [-9.14, 38.72])
  const names = (g: { questions: { q: string }[] }) => g.questions.map((x) => x.q)
  const nextRound = (g: ReturnType<typeof newMultiGame>) => nextMulti(revealMulti(g, {}, noCountry))

  it('kennt den Platz jeder Frage im Spiel', () => {
    const g = nextRound(newMultiGame(players, [A, R, P, L]))
    expect(slotOf(g, A)).toEqual({ kind: 'asked' })
    expect(slotOf(g, R)).toEqual({ kind: 'current' })
    expect(slotOf(g, P)).toEqual({ kind: 'next' })
    expect(slotOf(g, L)).toEqual({ kind: 'later', n: 4 })
    expect(slotOf(g, q('Oslo', [10.75, 59.91]))).toBeNull()
  })

  it('ersetzt die geplante nächste Frage durch eine neue', () => {
    const g = newMultiGame(players, [A, R, P])
    const p = pickNext(g, L)
    expect(names(p)).toEqual(['Aachen', 'Lissabon', 'Paris'])
    expect(upcoming(p)?.q).toBe('Lissabon')
    expect(p.k).toBe(g.k) // die offene Frage bleibt unverändert
  })

  it('zieht eine später geplante Frage vor, ohne etwas zu verlieren', () => {
    const g = newMultiGame(players, [A, R, P, L])
    expect(names(pickNext(g, L))).toEqual(['Aachen', 'Lissabon', 'Rom', 'Paris'])
  })

  it('hängt bei der letzten Frage eine weitere an', () => {
    const last = nextRound(newMultiGame(players, [A, R]))
    expect(upcoming(last)).toBeNull()
    const p = pickNext(last, P)
    expect(names(p)).toEqual(['Aachen', 'Rom', 'Paris'])
    expect(upcoming(p)?.q).toBe('Paris')
    expect(nextRound(p).phase).toBe('turn')
  })

  it('lässt gestellte, aktuelle und schon nächste Fragen in Ruhe', () => {
    const g = nextRound(newMultiGame(players, [A, R, P]))
    for (const x of [A, R, P]) {
      expect(canPickNext(g, x)).toBe(false)
      expect(pickNext(g, x)).toBe(g)
    }
    const fin = nextRound(nextRound(g))
    expect(fin.phase).toBe('final')
    expect(canPickNext(fin, L)).toBe(false)
  })

  it('setzt eine ausgesuchte erste Frage an den Anfang', () => {
    expect(names({ questions: withFirst([A, R, P], P, 3) })).toEqual(['Paris', 'Aachen', 'Rom'])
    expect(names({ questions: withFirst([A, R, P], L, 3) })).toEqual(['Lissabon', 'Aachen', 'Rom'])
    expect(names({ questions: withFirst([A, R], L, 5) })).toEqual(['Lissabon', 'Aachen', 'Rom'])
    expect(names({ questions: withFirst([A, R], L) })).toEqual(['Lissabon', 'Aachen', 'Rom'])
    expect(withFirst([A, R], null, 2)).toEqual([A, R])
    expect(names({ questions: withFirst([], L, 5) })).toEqual(['Lissabon'])
  })
})
