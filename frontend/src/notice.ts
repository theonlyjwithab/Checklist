import { useSyncExternalStore } from 'react'

/** Bestätigung über der Seite, verschwindet nach drei Sekunden. */
let text: string | undefined
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

function set(next: string | undefined) {
  text = next
  listeners.forEach((cb) => cb())
}

export function notify(message: string) {
  clearTimeout(timer)
  set(message)
  timer = setTimeout(() => set(undefined), 3000)
}

export const useNotice = () =>
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => void listeners.delete(cb)
    },
    () => text,
  )
