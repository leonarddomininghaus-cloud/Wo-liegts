import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'

interface Ask {
  message: string
  ok: string
  cancel: string
  danger: boolean
  resolve: (v: boolean) => void
}

type AskFn = (message: string, opts?: { ok?: string; cancel?: string; danger?: boolean }) => Promise<boolean>

const Ctx = createContext<AskFn>(() => Promise.resolve(false))

export function useConfirm(): AskFn {
  return useContext(Ctx)
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [ask, setAsk] = useState<Ask | null>(null)
  const okRef = useRef<HTMLButtonElement>(null)
  const fn = useCallback<AskFn>(
    (message, opts) =>
      new Promise<boolean>((resolve) =>
        setAsk({ message, ok: opts?.ok ?? 'Ja', cancel: opts?.cancel ?? 'Abbrechen', danger: !!opts?.danger, resolve }),
      ),
    [],
  )
  const close = (v: boolean) => {
    ask?.resolve(v)
    setAsk(null)
  }
  useEffect(() => {
    if (!ask) return
    okRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  return (
    <Ctx.Provider value={fn}>
      {children}
      {ask && (
        <div className="modal-backdrop" role="presentation" onClick={() => close(false)}>
          <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="confirm-msg" onClick={(e) => e.stopPropagation()}>
            <p id="confirm-msg">{ask.message}</p>
            <div className="row end">
              <button type="button" className="btn secondary" onClick={() => close(false)}>
                {ask.cancel}
              </button>
              <button type="button" ref={okRef} className={`btn ${ask.danger ? 'danger' : 'primary'}`} onClick={() => close(true)}>
                {ask.ok}
              </button>
            </div>
          </div>
        </div>
      )}
    </Ctx.Provider>
  )
}
