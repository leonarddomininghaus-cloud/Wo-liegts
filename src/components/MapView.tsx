import { geoCircle, geoNaturalEarth1, geoPath } from 'd3-geo'
import { select } from 'd3-selection'
import 'd3-transition'
import { zoom as d3zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from 'd3-zoom'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Feature, LineString, MultiLineString } from 'geojson'
import type { LonLat, Question } from '../lib/types'
import type { World } from '../lib/world'
import { prefersReducedMotion } from '../lib/util'
import { GiftGlyph, SymbolGlyph, symbolOf } from './Symbols'

const W0 = 1000
const H0 = 520
const projection = geoNaturalEarth1().fitExtent(
  [
    [4, 4],
    [W0 - 4, H0 - 4],
  ],
  { type: 'Sphere' },
)
const path = geoPath(projection)
const SPHERE_D = path({ type: 'Sphere' }) ?? ''

export interface MapPin {
  id: string
  at: LonLat
  symbol: number
  label?: string
}

export interface MapDash {
  from: LonLat
  to: LonLat
}

export interface MapView {
  key: string
  points: LonLat[]
  countryIds: string[]
}

export interface MapProps {
  world: World | null
  interactive?: boolean
  onTap?: (p: LonLat) => void
  pins?: MapPin[]
  target?: Pick<Question, 't' | 'g' | 'land' | 'r'> | null
  /** Ziel-Stützpunkte anzeigen (Editor). */
  showVertices?: boolean
  dashes?: MapDash[]
  gifts?: LonLat[]
  view?: MapView | null
  /** Zoom-Buttons anzeigen. */
  controls?: boolean
  ariaLabel?: string
  /** Vergrößerung von Stecknadeln und Geschenken (z. B. für den Fernseher). */
  markerScale?: number
}

const Countries = memo(function Countries({ world }: { world: World }) {
  const ds = useMemo(() => world.countries.map((c) => ({ id: c.id, d: path(c.feature) ?? '' })), [world])
  return (
    <g className="countries">
      {ds.map((c) => (
        <path key={c.id} d={c.d} />
      ))}
    </g>
  )
})

function largestPolygonBounds(world: World, id: string): [[number, number], [number, number]] | null {
  const c = world.byId.get(id)
  if (!c) return null
  const g = c.feature.geometry
  if (g.type === 'Polygon') return path.bounds(c.feature)
  let best: [[number, number], [number, number]] | null = null
  let bestA = -1
  for (const poly of g.coordinates) {
    const f: Feature = { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: poly } }
    const a = path.area(f)
    if (a > bestA) {
      bestA = a
      best = path.bounds(f)
    }
  }
  return best
}

export function MapCanvas({
  world,
  interactive = true,
  onTap,
  pins = [],
  target = null,
  showVertices = false,
  dashes = [],
  gifts = [],
  view = null,
  controls = true,
  ariaLabel = 'Weltkarte',
  markerScale = 1,
}: MapProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null)
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 })
  const [t, setT] = useState<ZoomTransform>(zoomIdentity)
  const tapRef = useRef<{ id: number; x: number; y: number; time: number; multi: boolean } | null>(null)
  const onTapRef = useRef(onTap)
  onTapRef.current = onTap

  // Größe beobachten
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect()
      setSize((s) => (Math.abs(s.w - r.width) < 1 && Math.abs(s.h - r.height) < 1 ? s : { w: r.width, h: r.height }))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const baseK = size.w > 0 ? Math.min(size.w / W0, size.h / H0) : 1

  const worldTransform = useCallback((): ZoomTransform => {
    const k = baseK
    return zoomIdentity.translate((size.w - W0 * k) / 2, (size.h - H0 * k) / 2).scale(k)
  }, [baseK, size.w, size.h])

  const viewTransform = useCallback(
    (v: MapView | null): ZoomTransform => {
      if (!v || !world) return worldTransform()
      let x0 = Infinity
      let y0 = Infinity
      let x1 = -Infinity
      let y1 = -Infinity
      const add = (x: number, y: number) => {
        x0 = Math.min(x0, x)
        y0 = Math.min(y0, y)
        x1 = Math.max(x1, x)
        y1 = Math.max(y1, y)
      }
      for (const p of v.points) {
        const xy = projection(p)
        if (xy) add(xy[0], xy[1])
      }
      for (const id of v.countryIds) {
        const b = largestPolygonBounds(world, id)
        if (b) {
          add(b[0][0], b[0][1])
          add(b[1][0], b[1][1])
        }
      }
      if (!Number.isFinite(x0)) return worldTransform()
      const padL = Math.min(50, size.w * 0.1)
      const padR = Math.min(controls && interactive ? 78 : 50, size.w * 0.18)
      const padTop = Math.min(70 * markerScale, size.h * 0.2)
      const padBottom = Math.min(36, size.h * 0.1)
      const bw = Math.max(x1 - x0, 1e-6)
      const bh = Math.max(y1 - y0, 1e-6)
      let k = Math.min((size.w - padL - padR) / bw, (size.h - padTop - padBottom) / bh)
      k = Math.max(baseK, Math.min(k, baseK * 10))
      const cx = (x0 + x1) / 2
      const cy = (y0 + y1) / 2
      const sy = padTop + (size.h - padTop - padBottom) / 2
      const sx = padL + (size.w - padL - padR) / 2
      return zoomIdentity.translate(sx - cx * k, sy - cy * k).scale(k)
    },
    [world, worldTransform, size.w, size.h, baseK, controls, interactive, markerScale],
  )

  // d3-zoom einrichten
  useEffect(() => {
    const svg = svgRef.current
    if (!svg || size.w === 0) return
    const z = d3zoom<SVGSVGElement, unknown>()
      .scaleExtent([baseK * 0.9, baseK * 60])
      .extent([
        [0, 0],
        [size.w, size.h],
      ])
      .translateExtent([
        [-W0 * 0.25, -H0 * 0.25],
        [W0 * 1.25, H0 * 1.25],
      ])
      .on('zoom', (e: { transform: ZoomTransform }) => setT(e.transform))
    zoomRef.current = z
    const sel = select(svg)
    if (interactive) {
      sel.call(z).on('dblclick.zoom', null)
    } else {
      sel.on('.zoom', null)
    }
    return () => {
      sel.on('.zoom', null)
    }
  }, [size.w, size.h, baseK, interactive])

  // Ansicht anwenden (bei Größenänderung ohne Animation)
  const viewKey = view?.key ?? 'world'
  const lastViewKey = useRef<string>('')
  const lastSize = useRef<string>('')
  useEffect(() => {
    const svg = svgRef.current
    const z = zoomRef.current
    if (!svg || !z || size.w === 0 || !world) return
    const sizeKey = `${size.w}x${size.h}`
    const animate = lastViewKey.current !== '' && lastSize.current === sizeKey && !prefersReducedMotion()
    lastViewKey.current = viewKey
    lastSize.current = sizeKey
    const tr = viewTransform(view)
    const sel = select(svg)
    if (animate) sel.transition().duration(750).call(z.transform, tr)
    else sel.call(z.transform, tr)
  }, [viewKey, size.w, size.h, world, viewTransform])

  const zoomBy = (f: number) => {
    const svg = svgRef.current
    const z = zoomRef.current
    if (!svg || !z) return
    const sel = select(svg)
    if (prefersReducedMotion()) sel.call(z.scaleBy, f)
    else sel.transition().duration(250).call(z.scaleBy, f)
  }
  const zoomWorld = () => {
    const svg = svgRef.current
    const z = zoomRef.current
    if (!svg || !z) return
    const sel = select(svg)
    if (prefersReducedMotion()) sel.call(z.transform, worldTransform())
    else sel.transition().duration(450).call(z.transform, worldTransform())
  }

  // Tippen erkennen (nur echtes Tippen, kein Ziehen/Pinch)
  const onPointerDown = (e: React.PointerEvent) => {
    if (!interactive) return
    if (!e.isPrimary || (tapRef.current && tapRef.current.id !== e.pointerId)) {
      if (tapRef.current) tapRef.current.multi = true
      return
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return
    tapRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY, time: performance.now(), multi: false }
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const tp = tapRef.current
    if (!tp || tp.id !== e.pointerId) return
    if (Math.hypot(e.clientX - tp.x, e.clientY - tp.y) > 8) tapRef.current = null
  }
  const onPointerUp = (e: React.PointerEvent) => {
    const tp = tapRef.current
    if (!tp || tp.id !== e.pointerId) return
    tapRef.current = null
    if (tp.multi || performance.now() - tp.time > 800) return
    const svg = svgRef.current
    if (!svg || !onTapRef.current) return
    const r = svg.getBoundingClientRect()
    const [bx, by] = t.invert([e.clientX - r.left, e.clientY - r.top])
    const ll = projection.invert?.([bx, by])
    if (!ll) return
    const back = projection(ll)
    if (!back || Math.hypot(back[0] - bx, back[1] - by) > 0.5) return
    if (Math.abs(ll[0]) > 180 || Math.abs(ll[1]) > 90) return
    onTapRef.current([Math.round(ll[0] * 1e4) / 1e4, Math.round(ll[1] * 1e4) / 1e4])
  }
  const onPointerCancel = () => {
    tapRef.current = null
  }

  // Ziel-Geometrie (Gold)
  const targetEls = useMemo(() => {
    if (!target) return null
    if (target.t === 'c') {
      const c = target.land && world ? world.byId.get(target.land) : undefined
      return c ? <path className="target-country" d={path(c.feature) ?? ''} vectorEffect="non-scaling-stroke" /> : null
    }
    if (target.t === 'l') {
      const lines = target.g.filter((l) => l.length >= 2)
      const ml: MultiLineString = { type: 'MultiLineString', coordinates: lines }
      const d = lines.length ? (path(ml) ?? '') : ''
      return d ? (
        <g>
          <path className="target-line-under" d={d} vectorEffect="non-scaling-stroke" />
          <path className="target-line" d={d} vectorEffect="non-scaling-stroke" />
        </g>
      ) : null
    }
    // Ort: Volltreffer-Kreise
    if (target.r <= 0) return null
    return (
      <g>
        {target.g.flat().map((p, i) => (
          <path
            key={i}
            className="target-circle"
            d={path(geoCircle().center(p).radius(target.r / 111.195).precision(4)()) ?? ''}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </g>
    )
  }, [target, world])

  const dashEls = useMemo(
    () =>
      dashes.map((d, i) => {
        const ls: LineString = { type: 'LineString', coordinates: [d.from, d.to] }
        return <path key={i} className="dash" d={path(ls) ?? ''} vectorEffect="non-scaling-stroke" />
      }),
    [dashes],
  )

  const toScreen = (p: LonLat): [number, number] | null => {
    const xy = projection(p)
    return xy ? t.apply(xy) : null
  }

  const allGifts: LonLat[] = [...gifts, ...(target && target.t === 'p' ? target.g.flat() : [])]
  const vertices: LonLat[] = showVertices && target && target.t === 'l' ? target.g.flat() : []
  const lastVertex = showVertices && target && target.t === 'l' ? target.g[target.g.length - 1]?.slice(-1)[0] : undefined

  return (
    <div className={`map-wrap${interactive ? ' interactive' : ''}`} ref={wrapRef}>
      <svg
        ref={svgRef}
        className="map"
        width={size.w}
        height={size.h}
        role="img"
        aria-label={ariaLabel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
      >
        <rect className="sea-bg" width={size.w} height={size.h} />
        {world && (
          <g transform={t.toString()}>
            <path className="sphere" d={SPHERE_D} vectorEffect="non-scaling-stroke" />
            <Countries world={world} />
            {targetEls}
            {dashEls}
          </g>
        )}
        <g className="screen-layer">
          {vertices.map((p, i) => {
            const s = toScreen(p)
            return s ? <circle key={i} className="vertex" cx={s[0]} cy={s[1]} r={5} /> : null
          })}
          {lastVertex &&
            (() => {
              const s = toScreen(lastVertex)
              return s ? <circle className="vertex last" cx={s[0]} cy={s[1]} r={8} /> : null
            })()}
          {allGifts.map((p, i) => {
            const s = toScreen(p)
            return s ? (
              <g key={`g${i}`} transform={`translate(${s[0]} ${s[1] - 12 * markerScale})`}>
                <GiftGlyph size={30 * markerScale} />
              </g>
            ) : null
          })}
          {pins.map((p) => {
            const s = toScreen(p.at)
            if (!s) return null
            const col = symbolOf(p.symbol).color
            return (
              <g key={`${p.id}:${p.at[0]}:${p.at[1]}`} transform={`translate(${s[0]} ${s[1]}) scale(${markerScale})`}>
                <g className="pin">
                  <ellipse cx="0" cy="0" rx="5" ry="2" fill="rgba(36,20,22,.35)" />
                  <path
                    d="M0 0 C-3 -9 -15 -17 -15 -30 A15 15 0 1 1 15 -30 C15 -17 3 -9 0 0Z"
                    fill={col}
                    stroke="#fff"
                    strokeWidth="2.5"
                  />
                  <circle cx="0" cy="-30" r="12" fill="#fff" />
                  <g transform="translate(0 -30)">
                    <SymbolGlyph symbol={p.symbol} size={21} />
                  </g>
                  {p.label && (
                    <text className="pin-label" x="0" y="14" textAnchor="middle">
                      {p.label}
                    </text>
                  )}
                </g>
              </g>
            )
          })}
        </g>
      </svg>
      {!world && <div className="map-loading">Karte wird geladen …</div>}
      {controls && interactive && world && (
        <div className="zoom-controls">
          <button type="button" onClick={() => zoomBy(1.8)} aria-label="Hineinzoomen">
            +
          </button>
          <button type="button" onClick={() => zoomBy(1 / 1.8)} aria-label="Herauszoomen">
            −
          </button>
          <button type="button" className="world-btn" onClick={zoomWorld} aria-label="Ganze Welt zeigen">
            Welt
          </button>
        </div>
      )}
    </div>
  )
}
