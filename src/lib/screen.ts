import { useEffect, useState } from 'react'

type Lock = { release: () => Promise<void> }
type WakeNav = Navigator & { wakeLock?: { request: (t: 'screen') => Promise<Lock> } }

/** Hält den Bildschirm wach, solange die Komponente sichtbar ist. */
export function useWakeLock(): void {
  useEffect(() => {
    let lock: Lock | null = null
    const nav = navigator as WakeNav
    const req = () => {
      if (document.visibilityState === 'visible' && nav.wakeLock)
        nav.wakeLock.request('screen').then(
          (l) => (lock = l),
          () => {},
        )
    }
    req()
    document.addEventListener('visibilitychange', req)
    return () => {
      document.removeEventListener('visibilitychange', req)
      void lock?.release().catch(() => {})
    }
  }, [])
}

export function useFullscreen(): [boolean, () => void] {
  const [fs, setFs] = useState(false)
  useEffect(() => {
    const on = () => setFs(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])
  const toggle = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void document.documentElement.requestFullscreen?.().catch(() => {})
  }
  return [fs, toggle]
}
