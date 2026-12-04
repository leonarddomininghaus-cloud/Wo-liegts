import type { TvState } from './tvTypes'

/** Gut unterscheidbare Großbuchstaben (ohne B, G, I, O, Q, S, U, V, Z). */
export const CODE_ALPHABET = 'ACDEFHJKLMNPRTWXY'
export const CODE_RE = new RegExp(`^[${CODE_ALPHABET}]{4}$`)

export function randomCode(): string {
  const a = new Uint32Array(4)
  crypto.getRandomValues(a)
  return Array.from(a, (x) => CODE_ALPHABET[x % CODE_ALPHABET.length]).join('')
}

export function randomToken(): string {
  const a = new Uint8Array(16)
  crypto.getRandomValues(a)
  return Array.from(a, (x) => x.toString(16).padStart(2, '0')).join('')
}

export function normalizeCode(s: string): string {
  return s.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4)
}

export type TvAvailability = 'checking' | 'ok' | 'missing' | 'offline'

export async function checkTv(): Promise<TvAvailability> {
  try {
    const r = await fetch('/api/status', { cache: 'no-store' })
    if (!r.ok) return 'missing'
    const j = (await r.json()) as { tv?: boolean }
    return j.tv ? 'ok' : 'missing'
  } catch {
    return navigator.onLine === false ? 'offline' : 'missing'
  }
}

export interface TvRoom {
  code: string
  token: string
}

/** Legt einen neuen Raum an (Code wird bei Kollision neu gewürfelt).
 *  multi = Mitspiel-Raum, in den Handys per Code beitreten können. */
export async function createRoom(initial: TvState, multi = false): Promise<TvRoom> {
  for (let i = 0; i < 6; i++) {
    const room = { code: randomCode(), token: randomToken() }
    const r = await fetch(`/api/room/${room.code}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: room.token, create: true, multi, state: initial }),
    })
    if (r.ok) return room
    if (r.status !== 409) throw new Error(`Raum konnte nicht angelegt werden (${r.status})`)
  }
  throw new Error('Kein freier Raumcode gefunden')
}

export async function pushState(room: TvRoom, state: TvState): Promise<void> {
  const r = await fetch(`/api/room/${room.code}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token: room.token, state }),
  })
  if (!r.ok) throw new Error(`Senden fehlgeschlagen (${r.status})`)
}

export async function fetchState(code: string, signal?: AbortSignal): Promise<TvState | null> {
  const r = await fetch(`/api/room/${code}`, { cache: 'no-store', signal })
  if (r.status === 404) return null
  if (!r.ok) throw new Error(`Fehler ${r.status}`)
  return (await r.json()) as TvState
}
