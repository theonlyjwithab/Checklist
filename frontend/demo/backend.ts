/**
 * Ersatz für src/backend in der anklickbaren Vorschau: läuft ganz im Browser, ohne Server.
 * Passwörter werden weder geprüft noch gespeichert. Nicht für den echten Betrieb.
 */
import seed from '../../backend/packliste/startvorlagen.json'
import type { backend as realBackend } from '../src/backend/index'
import {
  type Account,
  AppError,
  type AuditEntry,
  type Catalog,
  type Invite,
  type Item,
  type ListItem,
  type ListSummary,
  type PackList,
  type Trip,
  type User,
  type Weather,
} from '../src/backend/types'
import { fitsWeather, itemsOfTemplates } from '../src/lib'

type StoredItem = Omit<ListItem, 'checked' | 'checkedBy'> & { weather: Weather | null; by: string[] }
interface StoredList extends Trip {
  id: string
  templateNames: string[]
  createdAt: number
  ownerId: string
  memberIds: string[]
  items: StoredItem[]
}
interface Data {
  accounts: Account[]
  catalogs: Record<string, Catalog>
  lists: StoredList[]
  invites: Invite[]
  audit: AuditEntry[]
  me: string | null
}

const KEY = 'packliste-vorschau'
const now = () => Math.floor(Date.now() / 1000)
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`
const same = (a: string, b: string) => a.trim().toLocaleLowerCase('de') === b.trim().toLocaleLowerCase('de')

/** Mengenregel und Wetter, wie sie der Server für diesen Gegenstand vorgibt. */
function preset(item: { name: string; category: string }): Pick<Item, 'quantity' | 'weather'> {
  const found = seed.items.find((s) => s.category === item.category && s.name === item.name)
  return { quantity: found?.quantity ?? null, weather: (found?.weather as Weather | undefined) ?? null }
}

function starterCatalog(): Catalog {
  const items = seed.items.map((i) => ({ id: newId(), name: i.name, category: i.category, perPerson: i.perPerson, ...preset(i) }))
  return {
    items,
    templates: [
      { id: newId(), name: 'Alles', includesAll: true, itemIds: [] },
      ...seed.templates.map((name) => ({
        id: newId(),
        name,
        includesAll: false,
        itemIds: items.filter((_, n) => seed.items[n].templates.includes(name)).map((i) => i.id),
      })),
    ],
  }
}

function startList(catalog: Catalog, ownerId: string, trip: Trip, templateIds: string[]): StoredList {
  return {
    id: newId(),
    ...trip,
    templateNames: catalog.templates.filter((t) => templateIds.includes(t.id)).map((t) => t.name),
    createdAt: now(),
    ownerId,
    memberIds: [ownerId],
    items: itemsOfTemplates(catalog, templateIds).map((i) => ({ ...i, id: newId(), personId: null, by: [] })),
  }
}

function sample(): Data {
  const accounts: Account[] = [
    { id: 'eljo', name: 'Eljo', role: 'admin', status: 'active', createdAt: now() },
    { id: 'mia', name: 'Mia', role: 'user', status: 'active', createdAt: now() },
  ]
  const catalogs = { eljo: starterCatalog(), mia: starterCatalog() }
  const template = (name: string) => catalogs.eljo.templates.filter((t) => t.name === name).map((t) => t.id)
  const bike = startList(catalogs.eljo, 'eljo', { title: 'Radtour am Sonntag', days: 1, weather: null }, template('Fahrradausflug'))
  const cup = startList(catalogs.eljo, 'eljo', { title: 'Turnier in Köln', days: 3, weather: 'warm' }, template('Turnier'))
  cup.memberIds.push('mia')
  cup.items.forEach((item, n) => {
    if (n % 4 < 2 && n < 30) item.by = [n % 4 === 0 ? 'eljo' : 'mia']
  })
  for (const item of cup.items) if (['Powerbank', 'Erste-Hilfe-Set'].includes(item.name)) Object.assign(item, { personId: 'mia', by: [] })
  return { accounts, catalogs, lists: [bike, cup], invites: [], audit: [], me: 'eljo' }
}

/** Vorschauen, die mit einer älteren Fassung gespeichert wurden. */
function upgrade(old: Data): Data {
  const own = (item: Item) =>
    item.perPerson ?? seed.items.some((s) => s.perPerson && s.category === item.category && s.name === item.name)
  for (const c of Object.values(old.catalogs)) for (const i of c.items) {
    i.perPerson = own(i)
    Object.assign(i, { ...preset(i), ...i })
  }
  for (const l of old.lists) {
    l.days ??= null
    l.weather ??= null
  }
  for (const i of old.lists.flatMap((l) => l.items)) {
    i.perPerson = own(i)
    i.personId ??= null
    Object.assign(i, { ...preset(i), ...i })
    i.by = ([] as (string | null)[]).concat(i.by).filter((id) => id !== null)
  }
  return old
}

let data: Data
try {
  const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null')
  data = saved ? upgrade(saved) : sample()
} catch {
  data = sample()
}

const userListeners = new Set<() => void>()
const listListeners = new Set<() => void>()
let user: User | null | undefined

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(data))
  } catch {
    // Ohne Speicher gilt der Stand nur bis zum Neuladen.
  }
}

function setMe(id: string | null) {
  data.me = id
  const account = data.accounts.find((a) => a.id === id)
  user = account ? { id: account.id, name: account.name, role: account.role } : null
  save()
  userListeners.forEach((cb) => cb())
}

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value))
const read = async <T>(fn: () => T): Promise<T> => copy(fn())
async function write<T>(fn: () => T): Promise<T> {
  const result = fn()
  save()
  listListeners.forEach((cb) => cb())
  return result
}

const log = (action: string, target: string) =>
  data.audit.unshift({ id: newId(), at: now(), actor: user!.name, action, target })
const nameOf = (id: string | null) => data.accounts.find((a) => a.id === id)?.name ?? null
const catalog = () => data.catalogs[user!.id]

function template(id: string) {
  const found = catalog().templates.find((t) => t.id === id)
  if (!found) throw new AppError('Diese Vorlage gibt es nicht mehr.')
  return found
}

function list(id: string) {
  const found = data.lists.find((l) => l.id === id && l.memberIds.includes(user!.id))
  if (!found) throw new AppError('Diese Packliste gibt es nicht mehr.')
  return found
}

function checkUnique(name: string, category: string, except?: string) {
  if (catalog().items.some((i) => i.id !== except && i.category === category && same(i.name, name)))
    throw new AppError(`„${name}“ gibt es in ${category} schon.`)
}

function putInTemplates(itemId: string, templateIds: string[]) {
  for (const t of catalog().templates) {
    t.itemIds = t.itemIds.filter((i) => i !== itemId)
    if (templateIds.includes(t.id) && !t.includesAll) t.itemIds.push(itemId)
  }
}

const isChecked = (i: StoredItem) => (i.perPerson ? i.by.includes(user!.id) : i.by.length > 0)

const visible = (l: StoredList) => l.items.filter((i) => fitsWeather(i, l.weather))

const summary = (l: StoredList): ListSummary => ({
  id: l.id,
  title: l.title,
  templateNames: l.templateNames,
  createdAt: l.createdAt,
  days: l.days,
  weather: l.weather,
  total: visible(l).length,
  packed: visible(l).filter(isChecked).length,
  members: l.memberIds.map((id) => ({
    id,
    name: nameOf(id) ?? '?',
    isOwner: id === l.ownerId,
    ownTotal: visible(l).filter((i) => i.perPerson || i.personId === id).length,
    ownPacked: visible(l).filter((i) => (i.perPerson ? i.by.includes(id) : i.personId === id && i.by.length > 0)).length,
  })),
})

const notHere = async (): Promise<never> => {
  throw new AppError('Das geht erst in der echten App.')
}

export const backend: typeof realBackend = {
  user: () => user,
  onUser(cb) {
    userListeners.add(cb)
    return () => void userListeners.delete(cb)
  },
  onListsChanged(cb) {
    listListeners.add(cb)
    return () => void listListeners.delete(cb)
  },

  connected: () => true,
  onConnection: () => () => {},

  loadUser: async () => setMe(data.me),
  async signIn(name) {
    const account = data.accounts.find((a) => same(a.name, name))
    if (!account) throw new AppError('In der Vorschau gibt es nur Eljo und Mia.')
    if (account.status === 'disabled') throw new AppError('Dein Konto ist gesperrt. Wende dich an den Admin.')
    setMe(account.id)
  },
  signUp: notHere,
  resetPassword: notHere,
  signOut: async () => setMe(null),
  changePassword: notHere,
  getSessions: async () => [{ id: '1', device: 'Vorschau', createdAt: now(), current: true }],
  signOutOthers: async () => {},
  deleteAccount: notHere,

  getInvites: () => read(() => data.invites),
  createInvite: (note) =>
    write(() => {
      data.invites.unshift({ id: newId(), note: note.trim(), expiresAt: now() + 7 * 86400 })
      log('Einladung erstellt', note.trim())
      return 'nur-ein-beispiel'
    }),
  deleteInvite: (id) =>
    write(() => {
      const invite = data.invites.find((i) => i.id === id)
      data.invites = data.invites.filter((i) => i.id !== id)
      if (invite) log('Einladung zurückgezogen', invite.note)
    }),
  getAccounts: () => read(() => data.accounts),
  changeAccount: (id, change) =>
    write(() => {
      const account = data.accounts.find((a) => a.id === id)!
      Object.assign(account, change)
      if (change.status) log(change.status === 'disabled' ? 'Gesperrt' : 'Entsperrt', account.name)
      if (change.role) log(change.role === 'admin' ? 'Zum Admin gemacht' : 'Admin entzogen', account.name)
    }),
  createReset: (id) =>
    write(() => {
      log('Passwort-Link erstellt', nameOf(id)!)
      return 'nur-ein-beispiel'
    }),
  getAudit: () => read(() => data.audit),

  getCatalog: () => read(catalog),
  addItem: ({ name, category, perPerson, quantity, weather, templateIds }) =>
    write(() => {
      checkUnique(name, category)
      const id = newId()
      catalog().items.push({ id, name, category, perPerson, quantity, weather })
      putInTemplates(id, templateIds)
    }),
  updateItem: (id, { name, category, perPerson, quantity, weather, templateIds }) =>
    write(() => {
      checkUnique(name, category, id)
      Object.assign(catalog().items.find((i) => i.id === id)!, { name, category, perPerson, quantity, weather })
      putInTemplates(id, templateIds)
    }),
  deleteItem: (id) =>
    write(() => {
      catalog().items = catalog().items.filter((i) => i.id !== id)
      for (const t of catalog().templates) t.itemIds = t.itemIds.filter((i) => i !== id)
    }),
  createTemplate: ({ name, baseId }) =>
    write(() => {
      const itemIds = baseId ? itemsOfTemplates(catalog(), [baseId]).map((i) => i.id) : []
      const created = { id: newId(), name: name.trim(), includesAll: false, itemIds }
      catalog().templates.push(created)
      return created.id
    }),
  renameTemplate: (id, name) => write(() => void (template(id).name = name.trim())),
  deleteTemplate: (id) =>
    write(() => void (catalog().templates = catalog().templates.filter((t) => t.id !== id))),
  setTemplateItem: (templateId, itemId, included) =>
    write(() => {
      const t = template(templateId)
      t.itemIds = t.itemIds.filter((i) => i !== itemId)
      if (included) t.itemIds.push(itemId)
    }),

  getLists: () =>
    read(() =>
      data.lists
        .filter((l) => l.memberIds.includes(user!.id))
        .map(summary)
        .reverse(),
    ),
  getList: (id) =>
    read((): PackList => {
      const l = list(id)
      const items = visible(l).map((i) => {
        const { by, weather: _, ...rest } = i
        return { ...rest, checked: isChecked(i), checkedBy: by.map((id) => nameOf(id) ?? '?') }
      })
      return { ...summary(l), items }
    }),
  createList: ({ title, days, weather, templateIds }) =>
    write(() => {
      const created = startList(catalog(), user!.id, { title: title.trim(), days, weather }, templateIds)
      data.lists.push(created)
      return created.id
    }),
  updateList: (id, { title, days, weather }) =>
    write(() => void Object.assign(list(id), { title: title.trim(), days, weather })),
  resetList: (id) => write(() => list(id).items.forEach((i) => void (i.by = []))),
  deleteList: (id) => write(() => void (data.lists = data.lists.filter((l) => l !== list(id)))),
  setChecked: (listId, itemId, checked) =>
    write(() => {
      const item = list(listId).items.find((i) => i.id === itemId)
      if (!item) return
      const others = item.perPerson ? item.by.filter((id) => id !== user!.id) : []
      item.by = checked ? [...others, user!.id] : others
    }),
  setWho: (listId, itemIds, who) =>
    write(() => {
      for (const item of list(listId).items) {
        if (!itemIds.includes(item.id)) continue
        Object.assign(item, who)
        if (!who.perPerson) item.by = item.by.slice(0, 1)
      }
    }),
  addListItem: (listId, { name, category, quantity, perPerson, personId }) =>
    write(() => {
      const { items, weather } = list(listId)
      const existing = items.find((i) => i.category === category && same(i.name, name))
      if (existing && !fitsWeather(existing, weather)) {
        existing.weather = null
        return
      }
      if (existing) throw new AppError(`„${name}“ steht schon auf der Liste.`)
      items.push({ id: newId(), name, category, quantity, weather: null, perPerson, personId, by: [] })
    }),
  removeListItem: (listId, itemId) =>
    write(() => {
      const l = list(listId)
      l.items = l.items.filter((i) => i.id !== itemId)
    }),
  getShareToken: async () => 'nur-ein-beispiel',
  joinList: notHere,
  removeMember: (listId, userId) =>
    write(() => {
      const l = list(listId)
      l.memberIds = l.memberIds.filter((m) => m !== userId)
      for (const i of l.items) {
        if (i.perPerson) i.by = i.by.filter((b) => b !== userId)
        if (i.personId === userId) i.personId = null
      }
    }),
}

/** Für die Leiste über der Vorschau. */
export const demo = {
  switchTo: (id: string) => setMe(id),
  restart() {
    data = sample()
    setMe('eljo')
    listListeners.forEach((cb) => cb())
  },
}
