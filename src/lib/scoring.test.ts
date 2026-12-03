import { describe, expect, it } from 'vitest'
import type { CountryFeature } from './scoring'
import { distanceKm, evaluate, nearestOnLine, pointsFor, samplePolyline } from './scoring'
import type { LonLat } from './types'

const BERLIN: LonLat = [13.405, 52.52]
const PARIS: LonLat = [2.3522, 48.8566]

describe('distanceKm', () => {
  it('ist 0 für denselben Punkt', () => {
    expect(distanceKm(BERLIN, BERLIN)).toBe(0)
  })
  it('Berlin–Paris ≈ 878 km', () => {
    expect(distanceKm(BERLIN, PARIS)).toBeGreaterThan(870)
    expect(distanceKm(BERLIN, PARIS)).toBeLessThan(885)
  })
  it('ein Längengrad am Äquator ≈ 111,2 km (Erdradius 6371)', () => {
    expect(distanceKm([0, 0], [1, 0])).toBeCloseTo((Math.PI * 6371) / 180, 6)
  })
  it('Antipoden ≈ halber Erdumfang', () => {
    expect(distanceKm([0, 0], [180, 0])).toBeCloseTo(Math.PI * 6371, 3)
  })
})

describe('pointsFor', () => {
  it('Volltreffer = 100', () => expect(pointsFor(0)).toBe(100))
  it('1000 km = round(100/e) = 37', () => expect(pointsFor(1000)).toBe(37))
  it('500 km = 61', () => expect(pointsFor(500)).toBe(61))
  it('sehr weit = 0', () => expect(pointsFor(20000)).toBe(0))
  it('negative Werte zählen als 0 km', () => expect(pointsFor(-5)).toBe(100))
})

describe('Linien', () => {
  it('tastet etwa alle 15 km ab', () => {
    const s = samplePolyline([[0, 0], [1, 0]])
    // 111 km → 8 Abschnitte → 9 Punkte
    expect(s.length).toBe(9)
    for (let i = 1; i < s.length; i++) expect(distanceKm(s[i - 1]!, s[i]!)).toBeLessThanOrEqual(15)
  })
  it('Abstand zur Linienmitte wird gefunden', () => {
    const n = nearestOnLine([0.5, 1], [[0, 0], [1, 0]])!
    // genau 1 Breitengrad nördlich der Linie, Abtastfehler < 1 km
    expect(n.km).toBeGreaterThan(111)
    expect(n.km).toBeLessThan(112.5)
  })
})

describe('evaluate', () => {
  const none = () => undefined
  it('Ort: nächster von mehreren Punkten zählt, minus Radius', () => {
    const r = evaluate(BERLIN, { t: 'p', r: 0, land: null, g: [[PARIS], [[13.5, 52.52]]] }, none)
    expect(r.km).toBeCloseTo(distanceKm(BERLIN, [13.5, 52.52]), 6)
    expect(r.nearest).toEqual([13.5, 52.52])
  })
  it('Ort: innerhalb des Radius = Volltreffer', () => {
    const r = evaluate(BERLIN, { t: 'p', r: 900, land: null, g: [[PARIS]] }, none)
    expect(r.km).toBe(0)
    expect(r.points).toBe(100)
  })
  it('Ort: Radius wird abgezogen', () => {
    const r = evaluate([0, 0], { t: 'p', r: 11.19, land: null, g: [[[1, 0]]] }, none)
    expect(r.km).toBeCloseTo(100, 1)
    expect(r.points).toBe(90)
  })
  it('Linie: mehrere Linienzüge', () => {
    const r = evaluate([10, 0.5], { t: 'l', r: 0, land: null, g: [[[0, 0], [1, 0]], [[9, 0], [11, 0]]] }, none)
    expect(r.km).toBeGreaterThan(55)
    expect(r.km).toBeLessThan(56.5)
  })
  const square: CountryFeature = {
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [[[0, 0], [0, 10], [10, 10], [10, 0], [0, 0]]] },
  }
  const getC = (id: string) => (id === '1' ? square : undefined)
  it('Land: Pin im Land = 0 km', () => {
    const r = evaluate([5, 5], { t: 'c', r: 0, land: '1', g: [] }, getC)
    expect(r.km).toBe(0)
    expect(r.points).toBe(100)
  })
  it('Land: außerhalb = Abstand zum Rand', () => {
    const r = evaluate([12, 5], { t: 'c', r: 0, land: '1', g: [] }, getC)
    expect(r.km).toBeGreaterThan(220)
    expect(r.km).toBeLessThan(223)
  })
  it('fehlendes Ziel = 0 Punkte', () => {
    const r = evaluate([0, 0], { t: 'c', r: 0, land: '999', g: [] }, getC)
    expect(r.points).toBe(0)
    expect(r.nearest).toBeNull()
  })
})
