// Mitspiel-Raum: Handys treten per Raumcode bei und tippen auf dem eigenen Gerät.
import type { TvRoom } from './tv'
import type { LonLat } from './types'

/** Gespeicherte Sitzung eines Mitspieler-Handys (localStorage). */
export const K_PLAYER_SESSION = 'woliegts.player.v1'

/** Mitspieler, wie der Server ihn kennt (Reihenfolge nach Beitrittszeit t). */
export interface ServerPlayer {
  id: string
  name: string
  symbol: number
  t: number
}

export interface PollResult {
  players: ServerPlayer[]
  guesses: Record<string, LonLat>
  next: number | null
}

/** Sitzung eines Mitspieler-Handys (bleibt nach Neuladen erhalten). */
export interface PlayerSession {
  code: string
  pid: string
  ptok: string
  name: string
  symbol: number
  /** Zeitpunkt des letzten Beitritts (ms), für die Wartezeit auf den Spielleiter. */
  at: number
}

export class RoomError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

function hex(bytes: number): string {
  const a = new Uint8Array(bytes)
  crypto.getRandomValues(a)
  return Array.from(a, (x) => x.toString(16).padStart(2, '0')).join('')
}
export const randomPid = () => hex(8)
export const randomPlayerToken = () => hex(16)

async function post<T>(code: string, body: object, signal?: AbortSignal): Promise<T> {
  let r: Response
  try {
    r = await fetch(`/api/room/${code}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
      signal,
    })
  } catch {
    throw new RoomError(0, 'Keine Verbindung – bitte Internet prüfen.')
  }
  let data: unknown = null
  try {
    data = await r.json()
  } catch {
    /* leer */
  }
  if (!r.ok) {
    const msg = data && typeof data === 'object' && 'error' in data ? String((data as { error: unknown }).error) : ''
    throw new RoomError(r.status, msg || `Fehler ${r.status}`)
  }
  return data as T
}

// ---------- Spielleiter ----------
export function pollRoom(room: TvRoom, k: number | null, wantNext: boolean, signal?: AbortSignal): Promise<PollResult> {
  return post<PollResult>(room.code, { action: 'poll', token: room.token, k: k ?? undefined, next: wantNext }, signal)
}

export async function kickPlayer(room: TvRoom, pid: string): Promise<void> {
  await post(room.code, { action: 'kick', token: room.token, pid })
}

/** Raum schließen: Mitspieler-Handys sehen danach „Raum geschlossen“. */
export async function closeRoom(room: TvRoom): Promise<void> {
  await post(room.code, { action: 'close', token: room.token })
}

// ---------- Mitspieler ----------
const auth = (s: PlayerSession) => ({ pid: s.pid, ptok: s.ptok })

export async function joinRoom(s: PlayerSession): Promise<void> {
  await post(s.code, { action: 'join', ...auth(s), name: s.name, symbol: s.symbol })
}

export async function sendGuess(s: PlayerSession, k: number, at: LonLat): Promise<void> {
  await post(s.code, { action: 'guess', ...auth(s), k, at })
}

export async function askNext(s: PlayerSession, k: number): Promise<void> {
  await post(s.code, { action: 'next', ...auth(s), k })
}

export async function leaveRoom(s: PlayerSession): Promise<void> {
  await post(s.code, { action: 'leave', ...auth(s) })
}
