import { beforeEach, describe, expect, it } from 'vitest'
import { createLocalBackend, starterCatalog, type Storage } from '../src/backend/local'
import type { Backend } from '../src/backend/types'
import { groupByCategory, itemsOfTemplates, percent } from '../src/lib'

function world() {
  let value: string | null = null
  const subs = new Set<() => void>()
  return (): Backend => {
    let id: string | null = null
    const own = new Set<() => void>()
    const storage: Storage = {
      read: () => value,
      write: (v) => {
        value = v
        subs.forEach((cb) => !own.has(cb) && cb())
      },
      subscribe: (cb) => {
        subs.add(cb)
        own.add(cb)
        return () => subs.delete(cb)
      },
    }
    return createLocalBackend(storage, { get: () => id, set: (v) => (id = v) })
  }
}

let eljo: Backend
let mia: Backend

beforeEach(async () => {
  const device = world()
  eljo = device()
  mia = device()
  await eljo.signUp({ name: 'Eljo', email: 'e@example.org', password: 'x', inviteCode: '' })
  const { code } = await eljo.createInvite('Mia')
  await mia.signUp({ name: 'Mia', email: 'm@example.org', password: 'x', inviteCode: code })
})

const templateId = async (b: Backend, name: string) =>
  (await b.getCatalog()).templates.find((t) => t.name === name)!.id

describe('Startvorlagen', () => {
  it('enthalten die Vorlagen aus dem Sheet plus Turnier und Fahrradausflug', () => {
    const c = starterCatalog()
    const size = Object.fromEntries(c.templates.map((t) => [t.name, itemsOfTemplates(c, [t.id]).length]))
    expect(size).toEqual({
      Alles: 137, Arbeit: 48, AirBnB: 56, Outdoor: 70, 'Outdoor AirBnB': 63, 'Beach AirBnB': 20,
      Afrika: 66, Indoor: 52, Turnier: 52, Fahrradausflug: 29,
    })
  })

  it('gehören jedem Konto einzeln', async () => {
    await eljo.deleteTemplate(await templateId(eljo, 'Arbeit'))
    expect((await eljo.getCatalog()).templates).toHaveLength(9)
    expect((await mia.getCatalog()).templates).toHaveLength(10)
  })
})

describe('Einladungen', () => {
  it('sind für die Registrierung nötig und nur einmal gültig', async () => {
    const used = (await eljo.getInvites())[0]
    expect(used.usedBy).toBe('Mia')
    const input = { name: 'X', email: 'x@example.org', password: 'x' }
    await expect(mia.signUp({ ...input, inviteCode: used.code })).rejects.toThrow('nicht gültig')
    await expect(mia.signUp({ ...input, inviteCode: '' })).rejects.toThrow('nicht gültig')
  })

  it('kann nur der Admin anlegen', async () => {
    await expect(mia.createInvite('')).rejects.toThrow('Admin')
  })
})

describe('Packlisten', () => {
  it('fassen mehrere Vorlagen ohne Doppelte zusammen', async () => {
    const ids = [await templateId(eljo, 'Turnier'), await templateId(eljo, 'Fahrradausflug')]
    const list = await eljo.getList(await eljo.createList({ title: 'Test', templateIds: ids }))
    const names = list.items.map((i) => i.name)
    expect(new Set(names).size).toBe(names.length)
    expect(names).toEqual(expect.arrayContaining(['Scheiben', 'Flickzeug']))
  })

  it('bleiben unverändert, wenn sich die Vorlage ändert', async () => {
    const t = await templateId(eljo, 'Indoor')
    const id = await eljo.createList({ title: 'Test', templateIds: [t] })
    await eljo.deleteTemplate(t)
    expect((await eljo.getList(id)).total).toBe(52)
  })

  it('werden gemeinsam abgehakt', async () => {
    const id = await eljo.createList({ title: 'Test', templateIds: [await templateId(eljo, 'Indoor')] })
    await expect(mia.getList(id)).rejects.toThrow()
    expect(await mia.joinList(await eljo.getShareToken(id))).toBe(id)

    let notified = 0
    eljo.onListsChanged(() => notified++)
    const item = (await mia.getList(id)).items[0]
    await mia.setChecked(id, item.id, true)
    expect(notified).toBe(1)
    const seen = await eljo.getList(id)
    expect(seen.packed).toBe(1)
    expect(seen.items[0].checkedBy).toBe('Mia')

    await eljo.resetList(id)
    expect((await mia.getList(id)).packed).toBe(0)
  })

  it('sperren entfernte Personen aus, auch über den alten Link', async () => {
    const id = await eljo.createList({ title: 'Test', templateIds: [] })
    const token = await eljo.getShareToken(id)
    await mia.joinList(token)
    await expect(mia.deleteList(id)).rejects.toThrow('erstellt')
    const member = (await eljo.getList(id)).members.find((m) => !m.isOwner)!
    await eljo.removeMember(id, member.id)
    await expect(mia.getList(id)).rejects.toThrow()
    await expect(mia.joinList(token)).rejects.toThrow('nicht mehr gültig')
  })
})

describe('Hilfsfunktionen', () => {
  it('zeigt 100 % erst, wenn alles eingepackt ist', () => {
    expect(percent(199, 200)).toBe(99)
    expect(percent(200, 200)).toBe(100)
    expect(percent(0, 0)).toBe(0)
  })

  it('stellt eigene Kategorien hinter die bekannten', () => {
    const groups = groupByCategory([{ category: 'Baby' }, { category: 'Elektronik' }, { category: 'Bad' }])
    expect(groups.map(([c]) => c)).toEqual(['Bad', 'Elektronik', 'Baby'])
  })
})
