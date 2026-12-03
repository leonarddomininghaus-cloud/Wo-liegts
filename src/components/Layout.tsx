import type { ReactNode } from 'react'

export function Header({ right, small = false }: { right?: ReactNode; small?: boolean }) {
  return (
    <header className={`santa-header${small ? ' small' : ''}`}>
      <div className="santa-header-inner">
        <h1 className="logo">
          Wo liegt’s<span className="q">?</span>
        </h1>
        {right && <div className="header-right">{right}</div>}
      </div>
      <div className="fur" aria-hidden="true" />
    </header>
  )
}

export function Shell({
  panel,
  map,
  headerRight,
  tallPanel = false,
}: {
  panel: ReactNode
  map: ReactNode
  headerRight?: ReactNode
  tallPanel?: boolean
}) {
  return (
    <div className="app">
      <Header right={headerRight} small />
      <main className={`layout${tallPanel ? ' tall-panel' : ''}`}>
        <aside className="panel">{panel}</aside>
        <section className="map-area" aria-label="Karte">
          {map}
        </section>
      </main>
    </div>
  )
}
