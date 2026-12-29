import { expect, it } from 'vitest'
import { countFor, describeQuantity, groupByCategory, itemsOfTemplates, percent } from '../src/lib'

it('zeigt 100 % erst, wenn alles eingepackt ist', () => {
  expect(percent(199, 200)).toBe(99)
  expect(percent(200, 200)).toBe(100)
  expect(percent(0, 0)).toBe(0)
})

it('stellt eigene Kategorien hinter die bekannten', () => {
  const groups = groupByCategory([{ category: 'Baby' }, { category: 'Elektronik' }, { category: 'Bad' }])
  expect(groups.map(([c]) => c)).toEqual(['Bad', 'Elektronik', 'Baby'])
})

it('zählt Gegenstände aus mehreren Vorlagen nur einmal', () => {
  const items = ['1', '2', '3'].map((id) => ({ id, name: id, category: 'Bad', perPerson: false, quantity: null, weather: null }))
  const template = (id: string, itemIds: string[], includesAll = false) => ({ id, name: id, includesAll, itemIds })
  const catalog = { items, templates: [template('a', ['1', '2']), template('b', ['2']), template('alles', [], true)] }
  expect(itemsOfTemplates(catalog, ['a', 'b']).map((i) => i.id)).toEqual(['1', '2'])
  expect(itemsOfTemplates(catalog, ['b', 'alles'])).toHaveLength(3)
  expect(itemsOfTemplates(catalog, [])).toHaveLength(0)
})

it('rechnet die Anzahl aus den Reisetagen', () => {
  const rule = { amount: 1, perDays: 1, extra: 1, max: null }
  expect(countFor(rule, 5)).toBe(6)
  expect(countFor({ ...rule, max: 4 }, 5)).toBe(4)
  // Angefangene Zeiträume zählen ganz.
  expect(countFor({ amount: 2, perDays: 3, extra: 0, max: null }, 4)).toBe(4)
  expect(countFor(rule, null)).toBeNull()
  expect(countFor({ amount: 3, perDays: null, extra: 0, max: null }, null)).toBe(3)
  expect(describeQuantity({ ...rule, max: 8 })).toBe('1 je Tag + 1, höchstens 8')
})
