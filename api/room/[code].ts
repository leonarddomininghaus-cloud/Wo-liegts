// GET  /api/room/CODE – aktuellen Spielstand abholen (Fernseher und Mitspieler-Handys)
// POST /api/room/CODE – je nach „action“ im JSON:
//   (keine)  Spielstand anlegen bzw. speichern      (Spielleiter, mit Schlüssel)
//   poll     Mitspieler, Tipps und Weiter-Wunsch holen (Spielleiter)
//   kick     Mitspieler entfernen                   (Spielleiter)
//   close    Raum schließen                         (Spielleiter)
//   join     beitreten oder Name/Symbol ändern     (Mitspieler-Handy)
//   guess    Tipp abgeben oder ändern               (Mitspieler-Handy)
//   next     „Nächste Frage“ wünschen               (Mitspieler-Handy)
//   leave    Raum verlassen                         (Mitspieler-Handy)
import { Redis } from '@upstash/redis'

const CODE_RE = /^[ACDEFHJKLMNPRTWXY]{4}$/
const TOKEN_RE = /^[0-9a-f]{32}$/
const PID_RE = /^[0-9a-f]{16}$/
const TTL_SECONDS = 12 * 60 * 60
const MAX_BYTES = 64 * 1024
const MAX_PLAYERS = 8
const SYMBOL_COUNT = 8
const NAME_MAX = 20

const noStore = { 'cache-control': 'no-store' }

type Body = Record<string, unknown>

interface StoredPlayer {
  n: string
  s: number
  tok: string
  t: number
}

function redis(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN
  if (!url || !token) return null
  return new Redis({ url, token, automaticDeserialization: false })
}

function keys(code: string) {
  const p = `room:${code}`
  return {
    token: `${p}:token`,
    state: `${p}:state`,
    multi: `${p}:multi`,
    players: `${p}:players`,
    next: `${p}:next`,
    guesses: (round: number) => `${p}:g:${round}`,
  }
}
type Keys = ReturnType<typeof keys>

function codeFrom(request: Request): string | null {
  const parts = new URL(request.url).pathname.split('/').filter(Boolean)
  const code = (parts[parts.length - 1] ?? '').toUpperCase()
  return CODE_RE.test(code) ? code : null
}

function err(status: number, message: string): Response {
  return Response.json({ error: message }, { status, headers: noStore })
}
const ok = (data: object = { ok: true }) => Response.json(data, { headers: noStore })

// ---------- Prüfungen ----------
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null)
const isRound = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0

function lonLat(v: unknown): [number, number] | null {
  if (!Array.isArray(v) || v.length !== 2) return null
  const [lon, lat] = v as unknown[]
  if (typeof lon !== 'number' || typeof lat !== 'number' || !Number.isFinite(lon) || !Number.isFinite(lat)) return null
  if (Math.abs(lon) > 180 || Math.abs(lat) > 90) return null
  return [Math.round(lon * 1e4) / 1e4, Math.round(lat * 1e4) / 1e4]
}

function cleanName(v: unknown): string {
  if (typeof v !== 'string') return ''
  return v
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NAME_MAX)
}

function parsePlayer(raw: unknown): StoredPlayer | null {
  if (typeof raw !== 'string') return null
  try {
    const p = JSON.parse(raw) as Partial<StoredPlayer>
    if (typeof p.n !== 'string' || typeof p.tok !== 'string' || typeof p.s !== 'number') return null
    return { n: p.n, s: p.s, tok: p.tok, t: typeof p.t === 'number' ? p.t : 0 }
  } catch {
    return null
  }
}

/** HGETALL liefert ohne automatische Deserialisierung eine flache Liste [feld, wert, feld, wert, …]. */
function asHash(v: unknown): Record<string, unknown> {
  if (Array.isArray(v)) {
    const o: Record<string, unknown> = {}
    for (let i = 0; i + 1 < v.length; i += 2) o[String(v[i])] = v[i + 1]
    return o
  }
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : {}
}

async function readBody(request: Request): Promise<Body | Response> {
  const len = Number(request.headers.get('content-length') ?? '0')
  if (len > MAX_BYTES) return err(413, 'Daten zu groß')
  const text = await request.text()
  if (text.length > MAX_BYTES) return err(413, 'Daten zu groß')
  try {
    const body: unknown = JSON.parse(text)
    if (!body || typeof body !== 'object' || Array.isArray(body)) return err(400, 'Ungültige Daten')
    return body as Body
  } catch {
    return err(400, 'Ungültiges JSON')
  }
}

// ---------- GET ----------
export async function GET(request: Request): Promise<Response> {
  const code = codeFrom(request)
  if (!code) return err(400, 'Ungültiger Code')
  const db = redis()
  if (!db) return err(503, 'Raum-Funktion nicht eingerichtet')
  const state = await db.get<string>(keys(code).state)
  if (state == null) return err(404, 'Raum nicht gefunden')
  return new Response(typeof state === 'string' ? state : JSON.stringify(state), {
    headers: { 'content-type': 'application/json; charset=utf-8', ...noStore },
  })
}

// ---------- POST ----------
export async function POST(request: Request): Promise<Response> {
  const code = codeFrom(request)
  if (!code) return err(400, 'Ungültiger Code')
  const db = redis()
  if (!db) return err(503, 'Raum-Funktion nicht eingerichtet')
  const body = await readBody(request)
  if (body instanceof Response) return body
  const k = keys(code)

  switch (body.action ?? 'state') {
    case 'state':
      return saveState(db, k, body)
    case 'poll':
      return poll(db, k, body)
    case 'kick':
      return kick(db, k, body)
    case 'close':
      return close(db, k, body)
    case 'join':
      return join(db, k, body)
    case 'guess':
      return guess(db, k, body)
    case 'next':
      return next(db, k, body)
    case 'leave':
      return leave(db, k, body)
    default:
      return err(400, 'Unbekannte Aktion')
  }
}

// ---------- Spielleiter ----------
async function saveState(db: Redis, k: Keys, body: Body): Promise<Response> {
  const token = str(body.token)
  if (!token || !TOKEN_RE.test(token)) return err(400, 'Ungültiger Schlüssel')
  const state = body.state
  if (!state || typeof state !== 'object' || (state as { v?: unknown }).v !== 1) return err(400, 'Ungültiger Zustand')

  if (body.create === true) {
    const res = await db.set(k.token, token, { nx: true, ex: TTL_SECONDS })
    if (res !== 'OK') return err(409, 'Code bereits vergeben')
    const p = db.pipeline()
    if (body.multi === true) p.set(k.multi, '1', { ex: TTL_SECONDS })
    p.set(k.state, JSON.stringify(state), { ex: TTL_SECONDS })
    await p.exec()
    return ok()
  }

  const stored = await db.get<string>(k.token)
  if (stored == null) return err(404, 'Raum abgelaufen')
  if (stored !== token) return err(403, 'Falscher Schlüssel')
  const p = db.pipeline()
  p.expire(k.token, TTL_SECONDS)
  p.expire(k.multi, TTL_SECONDS)
  p.expire(k.players, TTL_SECONDS)
  p.set(k.state, JSON.stringify(state), { ex: TTL_SECONDS })
  await p.exec()
  return ok()
}

async function poll(db: Redis, k: Keys, body: Body): Promise<Response> {
  const token = str(body.token)
  if (!token || !TOKEN_RE.test(token)) return err(400, 'Ungültiger Schlüssel')
  const round = isRound(body.k) ? body.k : null
  const wantNext = body.next === true

  const p = db.pipeline()
  p.get(k.token)
  p.hgetall(k.players)
  if (round) p.hgetall(k.guesses(round))
  if (wantNext) p.get(k.next)
  const res = (await p.exec()) as unknown[]

  if (res[0] == null) return err(404, 'Raum abgelaufen')
  if (res[0] !== token) return err(403, 'Falscher Schlüssel')

  const players = Object.entries(asHash(res[1]))
    .map(([id, raw]) => {
      const pl = parsePlayer(raw)
      return pl && PID_RE.test(id) ? { id, name: pl.n, symbol: pl.s, t: pl.t } : null
    })
    .filter((x) => x !== null)

  const guesses: Record<string, [number, number]> = {}
  if (round) {
    for (const [id, raw] of Object.entries(asHash(res[2]))) {
      try {
        const at = lonLat(typeof raw === 'string' ? JSON.parse(raw) : raw)
        if (at && PID_RE.test(id)) guesses[id] = at
      } catch {
        /* ungültigen Tipp ignorieren */
      }
    }
  }

  let nextRound: number | null = null
  if (wantNext) {
    const n = Number(res[round ? 3 : 2])
    nextRound = isRound(n) ? n : null
  }
  return ok({ players, guesses, next: nextRound })
}

async function kick(db: Redis, k: Keys, body: Body): Promise<Response> {
  const token = str(body.token)
  const pid = str(body.pid)
  if (!token || !TOKEN_RE.test(token)) return err(400, 'Ungültiger Schlüssel')
  if (!pid || !PID_RE.test(pid)) return err(400, 'Ungültiger Mitspieler')
  const stored = await db.get<string>(k.token)
  if (stored == null) return err(404, 'Raum abgelaufen')
  if (stored !== token) return err(403, 'Falscher Schlüssel')
  await db.hdel(k.players, pid)
  return ok()
}

async function close(db: Redis, k: Keys, body: Body): Promise<Response> {
  const token = str(body.token)
  if (!token || !TOKEN_RE.test(token)) return err(400, 'Ungültiger Schlüssel')
  const stored = await db.get<string>(k.token)
  if (stored == null) return ok() // schon weg
  if (stored !== token) return err(403, 'Falscher Schlüssel')
  await db.del(k.token, k.state, k.multi, k.players, k.next)
  return ok()
}

// ---------- Mitspieler ----------
function playerAuth(body: Body): { pid: string; ptok: string } | Response {
  const pid = str(body.pid)
  const ptok = str(body.ptok)
  if (!pid || !PID_RE.test(pid) || !ptok || !TOKEN_RE.test(ptok)) return err(400, 'Ungültige Gerätekennung')
  return { pid, ptok }
}

async function knownPlayer(db: Redis, k: Keys, pid: string, ptok: string): Promise<StoredPlayer | Response> {
  const pl = parsePlayer(await db.hget(k.players, pid))
  if (!pl) return err(404, 'Du bist nicht (mehr) in diesem Raum')
  if (pl.tok !== ptok) return err(403, 'Falsche Gerätekennung')
  return pl
}

async function join(db: Redis, k: Keys, body: Body): Promise<Response> {
  const auth = playerAuth(body)
  if (auth instanceof Response) return auth
  const name = cleanName(body.name)
  if (!name) return err(400, 'Bitte gib deinen Namen ein.')
  const symbol = body.symbol
  if (typeof symbol !== 'number' || !Number.isInteger(symbol) || symbol < 0 || symbol >= SYMBOL_COUNT) {
    return err(400, 'Ungültiges Symbol')
  }

  const p = db.pipeline()
  p.get(k.token)
  p.get(k.multi)
  p.hget(k.players, auth.pid)
  p.hlen(k.players)
  const [tok, multi, existing, count] = (await p.exec()) as unknown[]

  if (tok == null) return err(404, 'Diesen Raum gibt es nicht (mehr). Bitte den Code prüfen.')
  if (multi == null) return err(409, 'Dieser Code gehört zu einem Fernseher, nicht zu einem Mitspiel-Raum.')
  const prev = parsePlayer(existing)
  if (prev && prev.tok !== auth.ptok) return err(403, 'Falsche Gerätekennung')
  if (!prev && Number(count) >= MAX_PLAYERS) return err(409, `Der Raum ist voll (höchstens ${MAX_PLAYERS} Mitspieler).`)

  const rec: StoredPlayer = { n: name, s: symbol, tok: auth.ptok, t: prev?.t || Date.now() }
  const w = db.pipeline()
  w.hset(k.players, { [auth.pid]: JSON.stringify(rec) })
  w.expire(k.players, TTL_SECONDS)
  await w.exec()
  return ok()
}

async function guess(db: Redis, k: Keys, body: Body): Promise<Response> {
  const auth = playerAuth(body)
  if (auth instanceof Response) return auth
  if (!isRound(body.k)) return err(400, 'Ungültige Frage')
  const at = lonLat(body.at)
  if (!at) return err(400, 'Ungültiger Ort')
  const pl = await knownPlayer(db, k, auth.pid, auth.ptok)
  if (pl instanceof Response) return pl
  const key = k.guesses(body.k)
  const w = db.pipeline()
  w.hset(key, { [auth.pid]: JSON.stringify(at) })
  w.expire(key, TTL_SECONDS)
  await w.exec()
  return ok()
}

async function next(db: Redis, k: Keys, body: Body): Promise<Response> {
  const auth = playerAuth(body)
  if (auth instanceof Response) return auth
  if (!isRound(body.k)) return err(400, 'Ungültige Frage')
  const pl = await knownPlayer(db, k, auth.pid, auth.ptok)
  if (pl instanceof Response) return pl
  await db.set(k.next, String(body.k), { ex: TTL_SECONDS })
  return ok()
}

async function leave(db: Redis, k: Keys, body: Body): Promise<Response> {
  const auth = playerAuth(body)
  if (auth instanceof Response) return auth
  const pl = parsePlayer(await db.hget(k.players, auth.pid))
  if (pl && pl.tok === auth.ptok) await db.hdel(k.players, auth.pid)
  return ok()
}
