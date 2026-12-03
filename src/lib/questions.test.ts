import { describe, expect, it } from 'vitest'
import defaults from '../data/questions.json'
import { isComplete, validateQuestions } from './questions'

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
