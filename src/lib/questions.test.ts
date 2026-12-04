import { describe, expect, it } from 'vitest'
import defaults from '../data/questions.json'
import { isComplete, LEGACY_DEFAULTS, mergeNewDefaults, validateQuestions } from './questions'
import type { Question } from './types'

describe('Standard-Fragenkatalog', () => {
  it('lässt sich ohne Fehler und unverändert laden', () => {
    const v = validateQuestions(defaults)
    expect(v.errors).toEqual([])
    expect(v.ok.length).toBe((defaults as unknown[]).length)
    expect(v.ok).toEqual(defaults)
  })
  it('alle Fragen haben ein Ziel', () => {
    expect(validateQuestions(defaults).ok.every(isComplete)).toBe(true)
  })
})

describe('Fragenkatalog-Inhalt', () => {
  const qs = validateQuestions(defaults).ok
  it('enthält keine doppelten Fragen', () => {
    const keys = qs.map((q) => `${q.c}|${q.q}`)
    expect(new Set(keys).size).toBe(keys.length)
  })
  it('hat mindestens 50 Fragen je Kategorie (außer Weihnachtsfeier)', () => {
    const count = new Map<string, number>()
    for (const q of qs) count.set(q.c, (count.get(q.c) ?? 0) + 1)
    for (const [c, n] of count) if (c !== 'Weihnachtsfeier') expect(n, c).toBeGreaterThanOrEqual(50)
  })
})

describe('Neue Standardfragen nachladen', () => {
  const defs = validateQuestions(defaults).ok
  const own: Question = { c: 'Eigene Fragen', q: 'Wo wohnt Oma?', a: 'Iserlohn', i: '', r: 10, t: 'p', land: null, g: [[[7.7, 51.37]]] }

  it('ergänzt beim ersten Mal nur die neuen Fragen – eigene bleiben, gelöschte alte kommen nicht zurück', () => {
    const legacy = defs.slice(0, LEGACY_DEFAULTS)
    const stored = [...legacy.slice(1), own] // eine alte Standardfrage wurde gelöscht
    const m = mergeNewDefaults(stored, defs, null)
    expect(m.added).toBe(defs.length - LEGACY_DEFAULTS)
    expect(m.questions.slice(0, stored.length)).toEqual(stored)
    expect(m.questions).not.toContainEqual(legacy[0])
    expect(m.questions).toHaveLength(stored.length + m.added)
  })

  it('ergänzt danach nichts mehr, auch wenn neue Fragen gelöscht wurden', () => {
    const first = mergeNewDefaults(defs.slice(0, LEGACY_DEFAULTS), defs, null)
    const trimmed = first.questions.slice(0, -5) // fünf neue Fragen gelöscht
    const again = mergeNewDefaults(trimmed, defs, first.seen)
    expect(again.added).toBe(0)
    expect(again.questions).toBe(trimmed)
  })

  it('bringt spätere neue Standardfragen trotzdem mit', () => {
    const first = mergeNewDefaults(defs, defs, null)
    const later = [...defs, { ...own, c: 'Neu', q: 'Eine ganz neue Frage?' }]
    const m = mergeNewDefaults(first.questions, later, first.seen)
    expect(m.added).toBe(1)
    expect(m.questions.at(-1)?.q).toBe('Eine ganz neue Frage?')
  })
})
