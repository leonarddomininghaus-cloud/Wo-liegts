// GET  /api/room/CODE – aktuellen Anzeigezustand für den Fernseher holen
// POST /api/room/CODE – Anzeigezustand vom Handy speichern
import { Redis } from '@upstash/redis'

const CODE_RE = /^[ACDEFHJKLMNPRTWXY]{4}$/
const TOKEN_RE = /^[0-9a-f]{32}$/
const TTL_SECONDS = 12 * 60 * 60
const MAX_BYTES = 64 * 1024

const noStore = { 'cache-control': 'no-store' }

function redis(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN
  if (!url || !token) return null
  return new Redis({ url, token, automaticDeserialization: false })
}

function codeFrom(request: Request): string | null {
  const parts = new URL(request.url).pathname.split('/').filter(Boolean)
  const code = (parts[parts.length - 1] ?? '').toUpperCase()
  return CODE_RE.test(code) ? code : null
}

function err(status: number, message: string): Response {
  return Response.json({ error: message }, { status, headers: noStore })
}

export async function GET(request: Request): Promise<Response> {
  const code = codeFrom(request)
  if (!code) return err(400, 'Ungültiger Code')
  const db = redis()
  if (!db) return err(503, 'Fernseher-Modus nicht eingerichtet')
  const state = await db.get<string>(`room:${code}:state`)
  if (state == null) return err(404, 'Raum nicht gefunden')
  return new Response(typeof state === 'string' ? state : JSON.stringify(state), {
    headers: { 'content-type': 'application/json; charset=utf-8', ...noStore },
  })
}

export async function POST(request: Request): Promise<Response> {
  const code = codeFrom(request)
  if (!code) return err(400, 'Ungültiger Code')
  const db = redis()
  if (!db) return err(503, 'Fernseher-Modus nicht eingerichtet')

  const len = Number(request.headers.get('content-length') ?? '0')
  if (len > MAX_BYTES) return err(413, 'Daten zu groß')
  const text = await request.text()
  if (text.length > MAX_BYTES) return err(413, 'Daten zu groß')

  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return err(400, 'Ungültiges JSON')
  }
  if (!body || typeof body !== 'object') return err(400, 'Ungültige Daten')
  const { token, create, state } = body as { token?: unknown; create?: unknown; state?: unknown }
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) return err(400, 'Ungültiger Schlüssel')
  if (!state || typeof state !== 'object' || (state as { v?: unknown }).v !== 1) return err(400, 'Ungültiger Zustand')

  const keyToken = `room:${code}:token`
  if (create === true) {
    const ok = await db.set(keyToken, token, { nx: true, ex: TTL_SECONDS })
    if (ok !== 'OK') return err(409, 'Code bereits vergeben')
  } else {
    const stored = await db.get<string>(keyToken)
    if (stored == null) return err(404, 'Raum abgelaufen')
    if (stored !== token) return err(403, 'Falscher Schlüssel')
    await db.expire(keyToken, TTL_SECONDS)
  }
  await db.set(`room:${code}:state`, JSON.stringify(state), { ex: TTL_SECONDS })
  return Response.json({ ok: true }, { headers: noStore })
}
