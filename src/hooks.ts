import { useCallback, useEffect, useRef, useState } from 'react'
import { backend } from './backend'
import { AppError, type User } from './backend/types'

export function errorText(e: unknown): string {
  if (e instanceof AppError) return e.message
  console.error(e)
  return 'Das hat nicht geklappt. Prüfe deine Verbindung und versuche es noch einmal.'
}

/** Aktuelle Route aus dem Hash, z. B. ['liste', '123'] für #/liste/123. */
export function useRoute(): string[] {
  const read = () => location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent)
  const [route, setRoute] = useState(read)
  useEffect(() => {
    const listener = () => {
      setRoute(read())
      scrollTo(0, 0)
    }
    addEventListener('hashchange', listener)
    return () => removeEventListener('hashchange', listener)
  }, [])
  return route
}

export const go = (path: string) => {
  location.hash = `#/${path}`
}

export const linkTo = (path: string) => `${location.origin}${location.pathname}#/${path}`

/** undefined, solange noch unbekannt ist, ob jemand angemeldet ist. */
export function useUser() {
  const [user, setUser] = useState<User | null>()
  useEffect(() => backend.onUser(setUser), [])
  return user
}

/** Lädt Daten; mit live = true auch neu, sobald sich Listen ändern oder die App wieder sichtbar wird. */
export function useData<T>(load: () => Promise<T>, deps: unknown[], live = false) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState<string>()
  const latest = useRef(0)

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reload = useCallback(async () => {
    const run = ++latest.current
    try {
      const result = await load()
      // Eine langsamere ältere Antwort darf eine neuere nicht überschreiben.
      if (run === latest.current) {
        setData(result)
        setError(undefined)
      }
    } catch (e) {
      if (run === latest.current) setError(errorText(e))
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
