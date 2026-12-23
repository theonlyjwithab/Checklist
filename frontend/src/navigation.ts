import { useEffect, useState } from 'react'

/**
 * Seiten stehen im Hash, z. B. #/liste/123. Eine neue Seite beginnt oben,
 * „Zurück“ behält die alte Position.
 */

const read = () => location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent)

const positions = new Map<number, number>()
/** Wie viele Seiten in der App schon hinter der aktuellen liegen. */
let depth = 0
let replacing = false

const savedDepth = (): number | undefined => history.state?.depth
const stamp = () => history.replaceState({ depth }, '')

function restore(y: number) {
  const end = Date.now() + 1500
  const step = () => {
    // Warten, bis die Daten geladen sind und die Seite wieder lang genug ist.
    const ready = document.documentElement.scrollHeight - innerHeight >= y
    if (ready || Date.now() > end) scrollTo(0, y)
    else requestAnimationFrame(step)
  }
  // Zwei Bilder später steht die neue Seite, vorher würde noch die alte verschoben.
  requestAnimationFrame(() => requestAnimationFrame(step))
}

export function startNavigation() {
  history.scrollRestoration = 'manual'
  depth = savedDepth() ?? 0
  stamp()
  addEventListener('scroll', () => positions.set(depth, scrollY), { passive: true })
  addEventListener('hashchange', () => {
    const known = savedDepth()
    if (known !== undefined) {
      depth = known
      restore(positions.get(depth) ?? 0)
      return
    }
    if (!replacing) depth++
    replacing = false
    stamp()
    scrollTo(0, 0)
  })
}

export function useRoute(): string[] {
  const [route, setRoute] = useState(read)
  useEffect(() => {
    const listener = () => setRoute(read())
    addEventListener('hashchange', listener)
    return () => removeEventListener('hashchange', listener)
  }, [])
  return route
}

export const go = (path: string) => {
  location.hash = `#/${path}`
}

/** Wechselt die Seite, ohne dass „Zurück“ zur jetzigen führt. */
export const replace = (path: string) => {
  if (location.hash === `#/${path}`) return
  replacing = true
  location.replace(`#/${path}`)
}

/** Eine Seite zurück; wer direkt über einen Link kam, landet auf der übergeordneten. */
export const goBack = (parent: string) => (depth > 0 ? history.back() : replace(parent))

/** Verlässt das Bearbeiten von etwas Gelöschtem, ohne dass „Zurück“ dorthin führt. */
export const leaveTo = (path: string) => {
  if (depth === 0) return replace(path)
  addEventListener('hashchange', () => replace(path), { once: true })
  history.back()
}

export const linkTo = (path: string) => `${location.origin}${location.pathname}#/${path}`

/** Auf Unterseiten geht Wischen nach rechts zurück. */
export function useSwipeBack(parent: string | undefined) {
  useEffect(() => {
    if (parent === undefined) return
    let start: Touch | undefined
    const down = (e: TouchEvent) => {
      const busy = (e.target as Element).closest('dialog, input, select, .segmented')
      start = e.touches.length === 1 && !busy ? e.touches[0] : undefined
    }
    const up = (e: TouchEvent) => {
      if (!start) return
      const end = e.changedTouches[0]
      const right = end.clientX - start.clientX
      if (right > 90 && Math.abs(end.clientY - start.clientY) < right / 3) goBack(parent)
      start = undefined
    }
    document.addEventListener('touchstart', down, { passive: true })
    document.addEventListener('touchend', up)
    return () => {
      document.removeEventListener('touchstart', down)
      document.removeEventListener('touchend', up)
    }
  }, [parent])
}
