import { expect, it } from 'vitest'
import { groupByCategory, itemsOfTemplates, percent } from '../src/lib'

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
  const items = ['1', '2', '3'].map((id) => ({ id, name: id, category: 'Bad', perPerson: false }))
  const template = (id: string, itemIds: string[], includesAll = false) => ({ id, name: id, includesAll, itemIds })
  const catalog = { items, templates: [template('a', ['1', '2']), template('b', ['2']), template('alles', [], true)] }
  expect(itemsOfTemplates(catalog, ['a', 'b']).map((i) => i.id)).toEqual(['1', '2'])
  expect(itemsOfTemplates(catalog, ['b', 'alles'])).toHaveLength(3)
  expect(itemsOfTemplates(catalog, [])).toHaveLength(0)
})
