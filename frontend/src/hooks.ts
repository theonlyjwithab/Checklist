import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { backend } from './backend'
import { AppError } from './backend/types'

export function errorText(e: unknown): string {
  if (e instanceof AppError) return e.message
  console.error(e)
  return 'Das hat nicht geklappt. Prüfe deine Verbindung und versuche es noch einmal.'
}

/** undefined, solange noch unbekannt ist, ob jemand angemeldet ist. */
export const useUser = () => useSyncExternalStore(backend.onUser, backend.user)
export const useConnected = () => useSyncExternalStore(backend.onConnection, backend.connected)

/** Lädt Daten; mit live = true auch neu, sobald sich Listen ändern oder die App wieder sichtbar wird. */
export function useData<T>(load: () => Promise<T>, deps: unknown[], live = false) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState<string>()
  const latest = useRef(0)

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reload = useCallback(async () => {
    const run = ++latest.current
    const root = document.documentElement
    const slow = setTimeout(() => root.toggleAttribute('data-stale', true), 400)
    try {
      const result = await load()
      // Eine langsamere ältere Antwort darf eine neuere nicht überschreiben.
      if (run === latest.current) {
        setData(result)
        setError(undefined)
      }
    } catch (e) {
      if (run === latest.current) setError(errorText(e))
    } finally {
      clearTimeout(slow)
      if (run === latest.current) root.removeAttribute('data-stale')
    }
  }, deps)

  useEffect(() => {
    void reload()
    if (!live) return
    const visible = () => document.visibilityState === 'visible' && void reload()
    document.addEventListener('visibilitychange', visible)
    const stop = backend.onListsChanged(() => void reload())
    return () => {
      stop()
      document.removeEventListener('visibilitychange', visible)
    }
  }, [reload, live])

  return { data, setData, error, reload }
}
