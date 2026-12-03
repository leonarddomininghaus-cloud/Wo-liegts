import { geoArea, geoBounds, geoCentroid, geoContains } from 'd3-geo'
import { feature } from 'topojson-client'
import type { GeometryCollection, Topology } from 'topojson-specification'
import worldUrl from 'world-atlas/countries-50m.json?url'
import namesDe from '../data/countryNames.de.json'
import type { CountryFeature } from './scoring'
import type { LonLat } from './types'

export interface Country {
  id: string
  name: string
  feature: CountryFeature
  bounds: [[number, number], [number, number]]
}

export interface World {
  countries: Country[]
  byId: Map<string, Country>
}

const names = namesDe as Record<string, string>
let cache: Promise<World> | null = null

export function loadWorld(): Promise<World> {
  if (!cache) {
    cache = fetch(worldUrl)
      .then((r) => {
        if (!r.ok) throw new Error('Karte konnte nicht geladen werden')
        return r.json() as Promise<Topology<{ countries: GeometryCollection<{ name: string }> }>>
      })
      .then((topo) => {
        const fc = feature(topo, topo.objects.countries)
        const countries: Country[] = []
        fc.features.forEach((f, idx) => {
          const id = f.id != null ? String(f.id) : `x${idx}`
          const cf = f as unknown as CountryFeature
          countries.push({
            id,
            name: names[id] ?? f.properties?.name ?? 'Unbekannt',
            feature: cf,
            bounds: geoBounds(cf) as [[number, number], [number, number]],
          })
        })
        const byId = new Map(countries.map((c) => [c.id, c]))
        return { countries, byId }
      })
    cache.catch(() => {
      cache = null
    })
  }
  return cache
}

function inBounds(c: Country, [lon, lat]: LonLat): boolean {
  const [[x0, y0], [x1, y1]] = c.bounds
  if (lat < y0 - 0.5 || lat > y1 + 0.5) return false
  if (x0 <= x1) return lon >= x0 - 0.5 && lon <= x1 + 0.5
  return lon >= x0 - 0.5 || lon <= x1 + 0.5 // über die Datumsgrenze
}

export function countryAt(world: World, p: LonLat): Country | undefined {
  return world.countries.find((c) => inBounds(c, p) && geoContains(c.feature, p))
}

/** Ein repräsentativer Punkt (Mitte des größten Teilstücks). */
export function countryLabelPoint(c: Country): LonLat {
  const g = c.feature.geometry
  if (g.type === 'Polygon') return geoCentroid(c.feature) as LonLat
  let best = g.coordinates[0]!
  let bestA = -1
  for (const poly of g.coordinates) {
    const a = geoArea({ type: 'Polygon', coordinates: poly })
    if (a > bestA) {
      bestA = a
      best = poly
    }
  }
  return geoCentroid({ type: 'Polygon', coordinates: best }) as LonLat
}
