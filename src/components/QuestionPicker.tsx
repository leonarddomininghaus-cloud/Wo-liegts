import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { categoriesOf } from '../lib/questions'
import type { Question } from '../lib/types'

/** Hinweis an einer Frage in der Liste, z. B. „schon gestellt“. */
export interface PickStatus {
  label: string
  /** Frage lässt sich nicht wählen. */
  disabled?: boolean
  tone?: 'muted' | 'gold'
}

interface Props {
  title: string
  note?: ReactNode
  /** Alle wählbaren Fragen (aus allen Kategorien). */
  questions: Question[]
  status?: (q: Question) => PickStatus | null
  onPick: (q: Question) => void
  onClose: () => void
}

/** Für die Suche: Groß/klein, Akzente und ß egal. */
const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ß/g, 'ss')
    .toLowerCase()

/** Vollbild-Liste zum Aussuchen einer Frage – nur auf dem Spielleiter-Gerät. */
export function QuestionPicker({ title, note, questions, status, onPick, onClose }: Props) {
  const [query, setQuery] = useState('')
  const [cat, setCat] = useState('') // '' = alle Kategorien
  const dialog = useRef<HTMLDivElement>(null)

  const cats = useMemo(() => categoriesOf(questions), [questions])
  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const q of questions) m.set(q.c, (m.get(q.c) ?? 0) + 1)
    return m
  }, [questions])
  const index = useMemo(() => questions.map((q, i) => ({ q, i, text: norm(`${q.q} ${q.a} ${q.c}`) })), [questions])

  const words = norm(query).split(/\s+/).filter(Boolean)
  const shown = index.filter(({ q, text }) => (!cat || q.c === cat) && words.every((w) => text.includes(w)))
  const groups = cats
    .map((c) => ({ c, items: shown.filter((x) => x.q.c === c) }))
    .filter((grp) => grp.items.length > 0)

  // Nur beim Öffnen fokussieren – der Spielleiter-Bildschirm rendert ständig neu (Tipps kommen rein)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    dialog.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="picker-backdrop" role="presentation" onClick={onClose}>
      <div
        ref={dialog}
        className="picker"
        role="dialog"
        aria-modal="true"
        aria-labelledby="picker-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="picker-head">
          <div className="row between">
            <h2 id="picker-title">{title}</h2>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Schließen">
              ×
            </button>
          </div>
          {note && <p className="hint picker-note">{note}</p>}
          <input
            type="search"
            className="text-input"
            placeholder="Suchen: Frage, Antwort …"
            aria-label="Fragen durchsuchen"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            enterKeyHint="search"
          />
          <select className="text-input" aria-label="Kategorie" value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">Alle Kategorien ({questions.length})</option>
            {cats.map((c) => (
              <option key={c} value={c}>
                {c} ({counts.get(c) ?? 0})
              </option>
            ))}
          </select>
        </div>
        <div className="picker-list">
          {groups.length === 0 ? (
            <p className="hint">Keine passende Frage gefunden.</p>
          ) : (
            groups.map(({ c, items }) => (
              <section key={c} className="cat-group">
                <h3>{c}</h3>
                <ul>
                  {items.map(({ q, i }) => {
                    const st = status?.(q) ?? null
                    return (
                      <li key={i}>
                        <button type="button" className="q-item pick-item" disabled={!!st?.disabled} onClick={() => onPick(q)}>
                          <span className="pick-body">
                            <span className="pick-q">{q.q}</span>
                            <span className="pick-a">{q.a}</span>
                          </span>
                          {st && <span className={`badge ${st.tone ?? 'muted'}`}>{st.label}</span>}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </section>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
