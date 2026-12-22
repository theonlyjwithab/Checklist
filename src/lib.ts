import type { Catalog, Item } from './backend/types'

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

export const sameName = (a: string, b: string) =>
  a.trim().toLocaleLowerCase('de') === b.trim().toLocaleLowerCase('de')

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' })
