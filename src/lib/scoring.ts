import { geoContains, geoDistance, geoInterpolate } from 'd3-geo'
import type { Feature, MultiPolygon, Polygon, Position } from 'geojson'
import type { LonLat, Question } from './types'

export const EARTH_RADIUS_KM = 6371
export const LINE_STEP_KM = 15

export type CountryFeature = Feature<Polygon | MultiPolygon>

export interface Nearest {
  /** Abstand in km (ohne Abzug des Radius). */
  km: number
  /** Nächster Punkt des Ziels. */
  point: LonLat
}

export interface Result {
  /** Gewertete Entfernung in km (nach Abzug von r, mindestens 0). */
  km: number
  points: number
  /** Nächster richtiger Punkt (für die gestrichelte Linie). */
  nearest: LonLat | null
}

/** Großkreis-Abstand in km. */
export function distanceKm(a: LonLat, b: LonLat): number {
  return geoDistance(a, b) * EARTH_RADIUS_KM
}

export function pointsFor(km: number): number {
  return Math.round(100 * Math.exp(-Math.max(0, km) / 1000))
}

function better(best: Nearest | null, pin: LonLat, p: LonLat): Nearest {
  const km = distanceKm(pin, p)
  return best === null || km < best.km ? { km, point: p } : best
}

export function nearestOnPoints(pin: LonLat, pts: LonLat[]): Nearest | null {
  let best: Nearest | null = null
  for (const p of pts) best = better(best, pin, p)
  return best
}

/** Tastet einen Linienzug entlang des Großkreises etwa alle `stepKm` ab. */
export function samplePolyline(line: LonLat[], stepKm = LINE_STEP_KM): LonLat[] {
  if (line.length === 0) return []
  const out: LonLat[] = [line[0]!]
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!
    const b = line[i]!
    const len = distanceKm(a, b)
    const n = Math.max(1, Math.ceil(len / stepKm))
    const interp = geoInterpolate(a, b)
    for (let k = 1; k <= n; k++) out.push(interp(k / n) as LonLat)
  }
  return out
}

export function nearestOnLine(pin: LonLat, line: LonLat[], stepKm = LINE_STEP_KM): Nearest | null {
  return nearestOnPoints(pin, samplePolyline(line, stepKm))
}

function rings(f: CountryFeature): Position[][] {
  const g = f.geometry
  if (g.type === 'Polygon') return g.coordinates
  return g.coordinates.flat()
}

export function nearestOnCountry(pin: LonLat, f: CountryFeature, stepKm = LINE_STEP_KM): Nearest | null {
  if (geoContains(f, pin)) return { km: 0, point: pin }
  let best: Nearest | null = null
  for (const ring of rings(f)) {
    const line = ring.map((p) => [p[0]!, p[1]!] as LonLat)
    const n = nearestOnLine(pin, line, stepKm)
    if (n && (best === null || n.km < best.km)) best = n
  }
  return best
}

export function nearestOnTarget(
  pin: LonLat,
  q: Pick<Question, 't' | 'g' | 'land'>,
  getCountry: (id: string) => CountryFeature | undefined,
): Nearest | null {
  if (q.t === 'c') {
    const f = q.land ? getCountry(q.land) : undefined
    return f ? nearestOnCountry(pin, f) : null
  }
  if (q.t === 'p') return nearestOnPoints(pin, q.g.flat())
  let best: Nearest | null = null
  for (const line of q.g) {
    const n = line.length === 1 ? nearestOnPoints(pin, line) : nearestOnLine(pin, line)
    if (n && (best === null || n.km < best.km)) best = n
  }
  return best
}

export function evaluate(
  pin: LonLat,
  q: Pick<Question, 't' | 'g' | 'land' | 'r'>,
  getCountry: (id: string) => CountryFeature | undefined,
): Result {
  const n = nearestOnTarget(pin, q, getCountry)
  if (!n) return { km: Number.POSITIVE_INFINITY, points: 0, nearest: null }
  const km = Math.max(0, n.km - Math.max(0, q.r))
  return { km, points: pointsFor(km), nearest: n.point }
}
