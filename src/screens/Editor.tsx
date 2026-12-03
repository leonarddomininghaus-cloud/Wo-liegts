import { useMemo, useState } from 'react'
import { useConfirm } from '../components/Confirm'
import { Shell } from '../components/Layout'
import { MapCanvas, type MapView } from '../components/MapView'
import {
  categoriesOf,
  defaultQuestions,
  isComplete,
  LIMITS,
  newId,
  stripIds,
  validateQuestions,
  withIds,
} from '../lib/questions'
import type { LonLat, QType, StoredQuestion } from '../lib/types'
import { countryAt, type World } from '../lib/world'

interface Props {
  world: World | null
  questions: StoredQuestion[]
  setQuestions: (q: StoredQuestion[]) => void
  onBack: () => void
}

const fragen = (n: number) => `${n} ${n === 1 ? 'Frage' : 'Fragen'}`

const TYPE_LABEL: Record<QType, string> = { p: 'Ort', l: 'Linie', c: 'Land' }

export function EditorScreen({ world, questions, setQuestions, onBack }: Props) {
  const ask = useConfirm()
  const [selId, setSelId] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [exportText, setExportText] = useState<string | null>(null)
  const sel = questions.find((q) => q.id === selId) ?? null
  const cats = useMemo(() => categoriesOf(questions), [questions])

  const update = (patch: Partial<StoredQuestion>) => {
    if (!sel) return
    setQuestions(questions.map((q) => (q.id === sel.id ? { ...q, ...patch } : q)))
  }

  const addQuestion = () => {
    const q: StoredQuestion = { id: newId(), c: sel?.c ?? cats[0] ?? 'Allgemein', q: '', a: '', i: '', r: 0, t: 'p', land: null, g: [] }
    setQuestions([...questions, q])
    setSelId(q.id)
  }

  const onTap = (p: LonLat) => {
    if (!sel) return
    setMsg(null)
    if (sel.t === 'p') update({ g: [...sel.g, [p]] })
    else if (sel.t === 'l') {
      if (sel.g.length === 0) update({ g: [[p]] })
      else update({ g: [...sel.g.slice(0, -1), [...sel.g[sel.g.length - 1]!, p]] })
    } else if (world) {
      const c = countryAt(world, p)
      if (c) update({ land: c.id })
      else setMsg('Dort ist kein Land – tippe auf ein Land.')
    }
  }

  const removeLast = () => {
    if (!sel) return
    if (sel.t === 'c') return update({ land: null })
    if (sel.t === 'p') return update({ g: sel.g.slice(0, -1) })
    const lines = sel.g.map((l) => l.slice())
    // leere Linien am Ende entfernen
    while (lines.length && lines[lines.length - 1]!.length === 0) lines.pop()
    const last = lines[lines.length - 1]
    if (last) {
      last.pop()
      if (last.length === 0) lines.pop()
    }
    update({ g: lines })
  }

  const newLine = () => {
    if (!sel || sel.t !== 'l') return
    const last = sel.g[sel.g.length - 1]
    if (!last || last.length === 0) return
    update({ g: [...sel.g, []] })
  }

  const setType = (t: QType) => {
    if (!sel || sel.t === t) return
    if (t === 'c') update({ t, g: [], land: sel.land })
    else if (t === 'p') update({ t, g: sel.t === 'l' ? sel.g.flat().map((p) => [p]) : sel.g, land: null })
    else update({ t, g: sel.t === 'p' && sel.g.length ? [sel.g.flat()] : sel.g, land: null })
  }

  const del = async () => {
    if (!sel) return
    if (await ask(`Frage „${sel.q || 'ohne Text'}“ wirklich löschen?`, { ok: 'Löschen', danger: true })) {
      setQuestions(questions.filter((q) => q.id !== sel.id))
      setSelId(null)
    }
  }

  const exportJson = async () => {
    const text = JSON.stringify(stripIds(questions), null, 1)
    try {
      if (!navigator.clipboard) throw new Error('keine Zwischenablage')
      await Promise.race([
        navigator.clipboard.writeText(text),
        new Promise((_, rej) => setTimeout(() => rej(new Error('Zeitüberschreitung')), 3000)),
      ])
      setExportText(null)
      setMsg(`${fragen(questions.length)} als JSON in die Zwischenablage kopiert.`)
    } catch {
      setExportText(text)
      setMsg('Automatisches Kopieren ist hier nicht möglich – bitte den Text unten markieren und kopieren.')
    }
  }

  const restore = async () => {
    if (await ask('Alle Fragen durch die Standardfragen ersetzen? Eigene Änderungen gehen verloren.', { ok: 'Wiederherstellen', danger: true })) {
      setQuestions(defaultQuestions())
      setSelId(null)
      setMsg('Standardfragen wiederhergestellt.')
    }
  }

  const view: MapView | null = useMemo(() => {
    if (!sel) return null
    const pts = sel.t === 'c' ? [] : sel.g.flat()
    const cs = sel.t === 'c' && sel.land ? [sel.land] : []
    return pts.length || cs.length ? { key: `edit-${sel.id}`, points: pts, countryIds: cs } : null
  }, [sel?.id, sel?.t])

  const panel = sel ? (
    <div className="editor-form">
      <div className="row between">
        <button type="button" className="btn secondary" onClick={() => setSelId(null)}>
          ← Zur Liste
        </button>
        <button type="button" className="btn danger" onClick={del}>
          Löschen
        </button>
      </div>
      <label className="field">
        <span>Frage</span>
        <textarea className="text-input" rows={2} maxLength={LIMITS.q} value={sel.q} onChange={(e) => update({ q: e.target.value })} />
      </label>
      <label className="field">
        <span>Antwort</span>
        <input className="text-input" maxLength={LIMITS.a} value={sel.a} onChange={(e) => update({ a: e.target.value })} />
      </label>
      <label className="field">
        <span>Info (optional)</span>
        <textarea className="text-input" rows={2} maxLength={LIMITS.i} value={sel.i} onChange={(e) => update({ i: e.target.value })} />
      </label>
      <label className="field">
        <span>Kategorie</span>
        <input className="text-input" list="cat-list" maxLength={LIMITS.c} value={sel.c} onChange={(e) => update({ c: e.target.value })} />
        <datalist id="cat-list">
          {cats.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </label>
      <div className="field">
        <span>Typ</span>
        <div className="segmented" role="radiogroup" aria-label="Typ">
          {(['p', 'l', 'c'] as QType[]).map((t) => (
            <button key={t} type="button" role="radio" aria-checked={sel.t === t} className={sel.t === t ? 'on' : ''} onClick={() => setType(t)}>
              {TYPE_LABEL[t]}
            </button>
          ))}
        </div>
      </div>
      <div className="target-box">
        <p className="hint">
          {sel.t === 'p' && 'Tippe auf die Karte, um einen Ort zu setzen. Mehrere Orte zählen alle als richtig.'}
          {sel.t === 'l' && 'Tippe die Punkte der Linie nacheinander an. „Neue Linie“ beginnt einen weiteren Linienzug.'}
          {sel.t === 'c' && 'Tippe auf ein Land.'}
        </p>
        <p className="target-status">
          Ziel:{' '}
          {sel.t === 'c'
            ? sel.land
              ? (world?.byId.get(sel.land)?.name ?? `Land ${sel.land}`)
              : '–'
            : sel.t === 'p'
              ? `${sel.g.length} ${sel.g.length === 1 ? 'Ort' : 'Orte'}`
              : `${sel.g.filter((l) => l.length).length} Linie(n), ${sel.g.flat().length} Punkte`}
          {!isComplete(sel) && <span className="badge warn">Ziel fehlt</span>}
        </p>
        <div className="row gap-s wrap">
          {sel.t === 'l' && (
            <button type="button" className="btn secondary small" onClick={newLine}>
              Neue Linie
            </button>
          )}
          {sel.t !== 'c' && (
            <button type="button" className="btn secondary small" onClick={removeLast}>
              Letzten Punkt weg
            </button>
          )}
          <button type="button" className="btn secondary small" onClick={() => update({ g: [], land: null })}>
            Ziel löschen
          </button>
        </div>
        <label className="field">
          <span>
            Volltreffer-Radius: <strong>{sel.r} km</strong>
          </span>
          <input type="range" min={0} max={800} step={5} value={Math.min(sel.r, 800)} onChange={(e) => update({ r: Number(e.target.value) })} />
          {sel.r > 800 && <span className="hint">Importierter Radius über 800 km – der Regler setzt ihn auf höchstens 800 km.</span>}
        </label>
      </div>
      {msg && (
        <p className="status" role="status">
          {msg}
        </p>
      )}
    </div>
  ) : (
    <div className="editor-list">
      <div className="row between">
        <button type="button" className="btn secondary" onClick={onBack}>
          ← Zurück
        </button>
        <button type="button" className="btn primary" onClick={addQuestion}>
          + Neue Frage
        </button>
      </div>
      <h2>Fragen ({questions.length})</h2>
      {cats.map((c) => (
        <section key={c} className="cat-group">
          <h3>{c}</h3>
          <ul>
            {questions
              .filter((q) => q.c === c)
              .map((q) => (
                <li key={q.id}>
                  <button type="button" className="q-item" onClick={() => setSelId(q.id)}>
                    <span className="q-type">{TYPE_LABEL[q.t]}</span>
                    <span className="q-text">{q.q || <em>(ohne Text)</em>}</span>
                    {!isComplete(q) && <span className="badge warn">Ziel fehlt</span>}
                  </button>
                </li>
              ))}
          </ul>
        </section>
      ))}
      <section className="card">
        <h3>Austausch</h3>
        <div className="row gap-s wrap">
          <button type="button" className="btn secondary" onClick={exportJson}>
            Export (Zwischenablage)
          </button>
          <button type="button" className="btn secondary" onClick={() => setImportOpen((v) => !v)} aria-expanded={importOpen}>
            Import …
          </button>
        </div>
        {importOpen && (
          <ImportBox
            onImport={async (text, mode) => {
              let data: unknown
              try {
                data = JSON.parse(text)
              } catch {
                setMsg('Das ist kein gültiges JSON.')
                return
              }
              const v = validateQuestions(data)
              if (v.ok.length === 0) {
                setMsg(`Keine gültigen Fragen gefunden. ${v.errors.slice(0, 3).join(' · ')}`)
                return
              }
              if (mode === 'replace') {
                if (!(await ask(`Alle ${questions.length} Fragen durch ${v.ok.length} importierte ersetzen?`, { ok: 'Ersetzen', danger: true }))) return
                setQuestions(withIds(v.ok))
              } else {
                setQuestions([...questions, ...withIds(v.ok)])
              }
              const more = v.errors.length ? ` Hinweise: ${v.errors.slice(0, 4).join(' · ')}${v.errors.length > 4 ? ' …' : ''}` : ''
              setMsg(`${fragen(v.ok.length)} ${mode === 'replace' ? 'übernommen' : 'hinzugefügt'}.${more}`)
              setImportOpen(false)
            }}
          />
        )}
        {exportText !== null && (
          <textarea
            className="text-input mono"
            rows={6}
            readOnly
            value={exportText}
            aria-label="Exportierte Fragen (JSON)"
            onFocus={(e) => e.currentTarget.select()}
          />
        )}
        <button type="button" className="btn secondary wide" onClick={restore}>
          Standardfragen wiederherstellen
        </button>
        {msg && (
          <p className="status" role="status">
            {msg}
          </p>
        )}
      </section>
    </div>
  )

  return (
    <Shell
      tallPanel={!sel}
      panel={panel}
      map={
        <MapCanvas
          world={world}
          interactive
          onTap={sel ? onTap : undefined}
          target={sel}
          showVertices
          view={view}
          ariaLabel={sel ? 'Karte – tippe, um das Ziel zu setzen' : 'Weltkarte'}
        />
      }
    />
  )
}

function ImportBox({ onImport }: { onImport: (text: string, mode: 'add' | 'replace') => void }) {
  const [text, setText] = useState('')
  return (
    <div className="import-box">
      <label className="field">
        <span>JSON einfügen</span>
        <textarea className="text-input mono" rows={6} value={text} onChange={(e) => setText(e.target.value.slice(0, 2_000_000))} placeholder='[{"c":"…","q":"…","a":"…","i":"","r":0,"t":"p","land":null,"g":[[[13.4,52.5]]]}]' />
      </label>
      <label className="field">
        <span>… oder Datei wählen</span>
        <input
          type="file"
          accept="application/json,.json"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            if (f && f.size < 2_000_000) setText(await f.text())
          }}
        />
      </label>
      <div className="row gap-s wrap">
        <button type="button" className="btn primary" disabled={!text.trim()} onClick={() => onImport(text, 'add')}>
          Hinzufügen
        </button>
        <button type="button" className="btn danger" disabled={!text.trim()} onClick={() => onImport(text, 'replace')}>
          Alle ersetzen
        </button>
      </div>
    </div>
  )
}
