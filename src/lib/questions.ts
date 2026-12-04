import defaults from '../data/questions.json'
import retired from '../data/retiredQuestions.json'
import type { LonLat, QType, Question, StoredQuestion } from './types'

const KEY = 'woliegts.questions.v1'

export const LIMITS = {
  c: 40,
  q: 300,
  a: 160,
  i: 600,
  questions: 1000,
  pointsPerQuestion: 5000,
  /** Höchster gespeicherter Radius (der Regler im Editor geht bis 800). */
  rMax: 2000,
}

export function newId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
}

function str(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : ''
}

function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

function lonLat(v: unknown): LonLat | null {
  if (!Array.isArray(v) || v.length < 2) return null
  const [lon, lat] = v as unknown[]
  if (!isNum(lon) || !isNum(lat)) return null
  if (lon < -180 || lon > 180 || lat < -90 || lat > 90) return null
  return [Math.round(lon * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5]
}

export interface Validation {
  ok: Question[]
  errors: string[]
}

/** Prüft beliebige (importierte) Daten und gibt nur gültige Fragen zurück. */
export function validateQuestions(data: unknown): Validation {
  const errors: string[] = []
  const ok: Question[] = []
  const list = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray((data as { questions?: unknown }).questions)
      ? (data as { questions: unknown[] }).questions
      : null
  if (!list) return { ok, errors: ['Erwartet wird eine Liste von Fragen (JSON-Array).'] }
  list.slice(0, LIMITS.questions).forEach((raw, idx) => {
    const n = idx + 1
    if (!raw || typeof raw !== 'object') {
      errors.push(`Frage ${n}: kein Objekt`)
      return
    }
    const o = raw as Record<string, unknown>
    const t = o.t
    if (t !== 'p' && t !== 'l' && t !== 'c') {
      errors.push(`Frage ${n}: Typ „t“ muss "p", "l" oder "c" sein`)
      return
    }
    const q = str(o.q, LIMITS.q)
    if (!q) {
      errors.push(`Frage ${n}: Fragetext fehlt`)
      return
    }
    let r = isNum(o.r) ? o.r : 0
    r = Math.min(LIMITS.rMax, Math.max(0, Math.round(r)))
    let land: string | null = null
    if (o.land != null) {
      const l = String(o.land).trim()
      if (/^\d{1,3}$/.test(l)) land = l.padStart(3, '0')
      else if (/^x\d{1,3}$/.test(l)) land = l
      else errors.push(`Frage ${n}: ungültige Länder-ID ignoriert`)
    }
    const g: LonLat[][] = []
    let count = 0
    let bad = 0
    if (Array.isArray(o.g)) {
      for (const part of o.g) {
        if (!Array.isArray(part)) {
          bad++
          continue
        }
        const pts: LonLat[] = []
        for (const p of part) {
          const ll = lonLat(p)
          if (!ll) {
            bad++
            continue
          }
          if (count >= LIMITS.pointsPerQuestion) break
          pts.push(ll)
          count++
        }
        if (pts.length === 0) continue
        if (t === 'p') pts.forEach((p) => g.push([p]))
        else g.push(pts)
      }
    }
    if (bad > 0) errors.push(`Frage ${n}: ${bad} ungültige Koordinate(n) entfernt`)
    ok.push({
      c: str(o.c, LIMITS.c) || 'Allgemein',
      q,
      a: str(o.a, LIMITS.a),
      i: str(o.i, LIMITS.i),
      r,
      t: t as QType,
      land: t === 'c' ? land : null,
      g: t === 'c' ? [] : g,
    })
  })
  if (list.length > LIMITS.questions) errors.push(`Nur die ersten ${LIMITS.questions} Fragen wurden übernommen`)
  return { ok, errors }
}

export function isComplete(q: Question): boolean {
  if (!q.q.trim() || !q.a.trim()) return false
  if (q.t === 'c') return !!q.land
  if (q.t === 'p') return q.g.some((l) => l.length > 0)
  return q.g.some((l) => l.length >= 2)
}

export function withIds(qs: Question[]): StoredQuestion[] {
  return qs.map((q) => ({ ...q, id: newId() }))
}

export function stripIds(qs: StoredQuestion[]): Question[] {
  return qs.map(({ c, q, a, i, r, t, land, g }) => ({ c, q, a, i, r, t, land, g }))
}

export function defaultQuestions(): StoredQuestion[] {
  return withIds(validateQuestions(defaults).ok)
}

const SEEN_KEY = 'woliegts.defaultsSeen.v1'
/** So viele Standardfragen gab es, bevor neue Standardfragen automatisch ergänzt wurden.
 *  Die ersten Einträge in questions.json bleiben deshalb in dieser Reihenfolge stehen. */
export const LEGACY_DEFAULTS = 91

const qKey = (q: Pick<Question, 'c' | 'q'>) => `${q.c}\u0000${q.q}`

/** Hängt Standardfragen an, die dieses Gerät noch nie angeboten bekommen hat.
 *  Eigene Fragen bleiben unverändert, gelöschte Standardfragen kommen nicht zurück.
 *  seen = Schlüssel aller schon angebotenen Standardfragen (null beim ersten Mal). */
export function mergeNewDefaults(
  stored: Question[],
  defaults: Question[],
  seen: string[] | null,
): { questions: Question[]; seen: string[]; added: number } {
  const known = new Set(seen ?? [...stored, ...defaults.slice(0, LEGACY_DEFAULTS)].map(qKey))
  const have = new Set(stored.map(qKey))
  const add = defaults.filter((q) => !known.has(qKey(q)) && !have.has(qKey(q)))
  for (const q of defaults) known.add(qKey(q))
  return { questions: add.length ? [...stored, ...add] : stored, seen: [...known], added: add.length }
}

const sig = ({ c, q, a, i, r, t, land, g }: Question) => JSON.stringify([c, q, a, i, r, t, land, g])

/** Standardfragen, die aus questions.json entfernt wurden (z. B. weil sie doppelt waren).
 *  Unveränderte Kopien davon fliegen beim Laden auch aus dem Gerätespeicher; selbst
 *  bearbeitete Kopien bleiben erhalten. */
export const RETIRED_DEFAULTS: Question[] = validateQuestions(retired).ok

export function dropRetired(stored: Question[], gone: Question[] = RETIRED_DEFAULTS): Question[] {
  const drop = new Set(gone.map(sig))
  const kept = stored.filter((q) => !drop.has(sig(q)))
  return kept.length === stored.length ? stored : kept
}

function loadSeen(): string[] | null {
  try {
    const s: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) ?? 'null')
    return Array.isArray(s) ? s.filter((x): x is string => typeof x === 'string') : null
  } catch {
    return null
  }
}

function saveSeen(seen: string[]): void {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen))
  } catch {
    /* Speicher voll o. ä. */
  }
}

export function loadQuestions(): StoredQuestion[] {
  const defs = validateQuestions(defaults).ok
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const stored = dropRetired(validateQuestions(JSON.parse(raw)).ok)
      const m = mergeNewDefaults(stored, defs, loadSeen())
      saveSeen(m.seen)
      return withIds(m.questions)
    }
  } catch {
    /* ignorieren */
  }
  saveSeen(defs.map(qKey))
  return withIds(defs)
}

export function saveQuestions(qs: StoredQuestion[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(stripIds(qs)))
  } catch {
    /* Speicher voll o. ä. */
  }
}

export function categoriesOf(qs: Question[]): string[] {
  return [...new Set(qs.map((q) => q.c))].sort((a, b) => a.localeCompare(b, 'de'))
}
