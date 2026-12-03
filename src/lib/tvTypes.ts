import type { LonLat, QType } from './types'

export interface TvPlayer {
  id: string
  name: string
  symbol: number
  score: number
}

export interface TvRow {
  id: string
  km: number
  pts: number
  at: LonLat
  nearest: LonLat | null
}

interface TvBase {
  v: 1
  players: TvPlayer[]
}

export type TvState =
  | (TvBase & { s: 'lobby' })
  | (TvBase & { s: 'question'; n: number; total: number; c: string; q: string; current: string | null; done: string[] })
  | (TvBase & {
      s: 'reveal'
      n: number
      total: number
      c: string
      q: string
      a: string
      i: string
      t: QType
      r: number
      land: string | null
      g: LonLat[][]
      rows: TvRow[]
    })
  | (TvBase & { s: 'final'; winners: string[]; gifts: LonLat[] })
