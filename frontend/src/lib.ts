import type { Catalog, Item, Quantity, Weather } from './backend/types'

export const CATEGORIES = [
  'Schlafsachen',
  'Bad',
  'Kleider',
  'Essen',
  'Anderes',
  'Sport',
  'Werkzeug',
  'Elektronik',
]

/** Gruppiert nach Kategorie: bekannte in fester Reihenfolge, eigene alphabetisch dahinter. */
export function groupByCategory<T extends { category: string }>(items: T[]): [string, T[]][] {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const group = groups.get(item.category)
    if (group) group.push(item)
    else groups.set(item.category, [item])
  }
  const rank = (c: string) => {
    const i = CATEGORIES.indexOf(c)
    return i < 0 ? CATEGORIES.length : i
  }
  return [...groups].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b, 'de'))
}

/** Gegenstände aller gewählten Vorlagen, jeder nur einmal, in der Reihenfolge des Bestands. */
export function itemsOfTemplates(catalog: Catalog, templateIds: string[]): Item[] {
  const chosen = catalog.templates.filter((t) => templateIds.includes(t.id))
  if (chosen.some((t) => t.includesAll)) return catalog.items
  const ids = new Set(chosen.flatMap((t) => t.itemIds))
  return catalog.items.filter((i) => ids.has(i.id))
}

export const percent = (packed: number, total: number) =>
  total === 0 ? 0 : Math.floor((packed / total) * 100)

/** Zum Beispiel „Mi., 23.12.“, mit Jahr nur, wenn es nicht das laufende ist. */
export function formatDate(seconds: number): string {
  const date = new Date(seconds * 1000)
  const year = date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric'
  return date.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric', year })
}

export const countItems = (n: number) => (n === 1 ? '1 Gegenstand' : `${n} Gegenstände`)

export const countDays = (n: number) => (n === 1 ? '1 Tag' : `${n} Tage`)

/** Wie viel für die Reise nötig ist; null, wenn nichts festgelegt ist oder die Tage fehlen. */
export function countFor(quantity: Quantity | null, days: number | null): number | null {
  if (!quantity) return null
  const { amount, perDays, extra, max } = quantity
  if (perDays === null) return amount
  if (days === null) return null
  return Math.min(Math.ceil(days / perDays) * amount + extra, max ?? Infinity)
}

/** Die Regel in Worten, z. B. „1 je Tag + 1, höchstens 8“. */
export function describeQuantity({ amount, perDays, extra, max }: Quantity): string {
  if (perDays === null) return `${amount} Stück`
  const base = perDays === 1 ? `${amount} je Tag` : `${amount} je ${perDays} Tage`
  return base + (extra ? ` + ${extra}` : '') + (max ? `, höchstens ${max}` : '')
}

export const WEATHER: Record<Weather, string> = { cold: 'Kalt', warm: 'Warm' }

/** Ob etwas beim Wetter der Reise auf die Liste gehört. */
export const fitsWeather = (item: { weather: Weather | null }, weather: Weather | null) =>
  !weather || !item.weather || item.weather === weather
