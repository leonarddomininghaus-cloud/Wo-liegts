export type LonLat = [number, number]
export type QType = 'p' | 'l' | 'c'

/** Frage im Austauschformat (questions.json, Export/Import). */
export interface Question {
  c: string
  q: string
  a: string
  i: string
  r: number
  t: QType
  land: string | null
  g: LonLat[][]
}

/** Frage mit interner ID (nur im Editor / localStorage). */
export interface StoredQuestion extends Question {
  id: string
}

export interface Player {
  id: string
  name: string
  symbol: number
}
