import seed from '../data/startvorlagen.json'
import { itemsOfTemplates, sameName } from '../lib'
import {
  AppError,
  type Backend,
  type Catalog,
  type Invite,
  type ListSummary,
  type PackList,
  type User,
} from './types'

/**
 * Backend für Entwicklung und Tests: Alle Daten liegen im Browser, Passwörter werden
 * weder geprüft noch gespeichert. Nicht für den echten Betrieb gedacht.
 */

interface StoredList {
  id: string
  title: string
  templateNames: string[]
  createdAt: string
  ownerId: string
  memberIds: string[]
  shareToken: string
  items: { id: string; name: string; category: string; checkedBy: string | null }[]
}

interface Data {
  users: User[]
  catalogs: Record<string, Catalog>
  lists: StoredList[]
  invites: Invite[]
}

export interface Storage {
  read(): string | null
  write(value: string): void
  /** Meldet Änderungen aus anderen Tabs bzw. Sitzungen. */
  subscribe(cb: () => void): () => void
}

const newId = () => crypto.randomUUID()

export function starterCatalog(): Catalog {
  const items = seed.items.map((i) => ({ id: newId(), name: i.name, category: i.category }))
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

export function createLocalBackend(
  storage: Storage,
  session: { get(): string | null; set(id: string | null): void },
): Backend {
  const load = (): Data =>
    JSON.parse(storage.read() ?? 'null') ?? { users: [], catalogs: {}, lists: [], invites: [] }

  const userListeners = new Set<(u: User | null) => void>()
  const listListeners = new Set<() => void>()

  const currentUser = (data = load()) => data.users.find((u) => u.id === session.get()) ?? null
  const emitUser = () => userListeners.forEach((cb) => cb(currentUser()))

  function change<T>(fn: (data: Data, me: User) => T): Promise<T> {
    return run((data, me) => {
      const result = fn(data, me)
      storage.write(JSON.stringify(data))
      listListeners.forEach((cb) => cb())
      return result
    })
  }

  async function run<T>(fn: (data: Data, me: User) => T): Promise<T> {
    const data = load()
    const me = currentUser(data)
    if (!me) throw new AppError('Bitte melde dich an.')
    return fn(data, me)
  }

  function findList(data: Data, me: User, id: string) {
    const list = data.lists.find((l) => l.id === id && l.memberIds.includes(me.id))
    if (!list) throw new AppError('Diese Packliste gibt es nicht mehr.')
    return list
  }

  function ownList(data: Data, me: User, id: string) {
    const list = findList(data, me, id)
    if (list.ownerId !== me.id) throw new AppError('Das darf nur, wer die Liste erstellt hat.')
    return list
  }

  function findTemplate(data: Data, me: User, id: string) {
    const template = data.catalogs[me.id].templates.find((t) => t.id === id)
    if (!template) throw new AppError('Diese Vorlage gibt es nicht mehr.')
    return template
  }

  const adminOnly = (me: User) => {
    if (!me.isAdmin) throw new AppError('Einladen darf nur der Admin.')
  }

  const summary = (data: Data, l: StoredList): ListSummary => ({
    id: l.id,
    title: l.title,
    templateNames: l.templateNames,
    createdAt: l.createdAt,
    total: l.items.length,
    packed: l.items.filter((i) => i.checkedBy).length,
    members: l.memberIds.map((id) => ({
      id,
      name: data.users.find((u) => u.id === id)?.name ?? '?',
      isOwner: id === l.ownerId,
    })),
  })

  const uniqueItem = (catalog: Catalog, name: string, category: string, exceptId?: string) => {
    if (catalog.items.some((i) => i.id !== exceptId && i.category === category && sameName(i.name, name)))
      throw new AppError(`„${name}“ gibt es in ${category} schon.`)
  }

  storage.subscribe(() => listListeners.forEach((cb) => cb()))

  return {
    onUser(cb) {
      userListeners.add(cb)
      cb(currentUser())
      return () => userListeners.delete(cb)
    },
    async signIn(email) {
      const user = load().users.find((u) => sameName(u.email, email))
      if (!user) throw new AppError('E-Mail oder Passwort stimmt nicht.')
      session.set(user.id)
      emitUser()
    },
    async signUp({ name, email, inviteCode }) {
      const data = load()
      const first = data.users.length === 0
      const invite = data.invites.find((i) => i.code === inviteCode.trim() && !i.usedBy)
      if (!first && !invite) throw new AppError('Dieser Einladungscode ist nicht gültig.')
      if (data.users.some((u) => sameName(u.email, email)))
        throw new AppError('Für diese E-Mail gibt es schon ein Konto.')
      const user: User = { id: newId(), name: name.trim(), email: email.trim(), isAdmin: first }
      if (invite) invite.usedBy = user.name
      data.users.push(user)
      data.catalogs[user.id] = starterCatalog()
      storage.write(JSON.stringify(data))
      session.set(user.id)
      emitUser()
    },
    async signOut() {
      session.set(null)
      emitUser()
    },

    getCatalog: () => run((data, me) => data.catalogs[me.id]),
    addItem: ({ name, category, templateIds }) =>
      change((data, me) => {
        const catalog = data.catalogs[me.id]
        uniqueItem(catalog, name, category)
        const item = { id: newId(), name: name.trim(), category }
        catalog.items.push(item)
        for (const t of catalog.templates)
          if (templateIds.includes(t.id) && !t.includesAll) t.itemIds.push(item.id)
        return item
      }),
    updateItem: (id, { name, category }) =>
      change((data, me) => {
        const catalog = data.catalogs[me.id]
        uniqueItem(catalog, name, category, id)
        const item = catalog.items.find((i) => i.id === id)
        if (item) Object.assign(item, { name: name.trim(), category })
      }),
    deleteItem: (id) =>
      change((data, me) => {
        const catalog = data.catalogs[me.id]
        catalog.items = catalog.items.filter((i) => i.id !== id)
        for (const t of catalog.templates) t.itemIds = t.itemIds.filter((i) => i !== id)
      }),
    createTemplate: ({ name, itemIds }) =>
      change((data, me) => {
        const template = { id: newId(), name: name.trim(), includesAll: false, itemIds: [...itemIds] }
        data.catalogs[me.id].templates.push(template)
        return template.id
      }),
    renameTemplate: (id, name) =>
      change((data, me) => {
        findTemplate(data, me, id).name = name.trim()
      }),
    deleteTemplate: (id) =>
      change((data, me) => {
        const catalog = data.catalogs[me.id]
        catalog.templates = catalog.templates.filter((t) => t.id !== id)
      }),
    setTemplateItem: (templateId, itemId, included) =>
      change((data, me) => {
        const t = findTemplate(data, me, templateId)
        t.itemIds = t.itemIds.filter((i) => i !== itemId)
        if (included) t.itemIds.push(itemId)
      }),

    getLists: () =>
      run((data, me) =>
        data.lists
          .filter((l) => l.memberIds.includes(me.id))
          .map((l) => summary(data, l))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      ),
    getList: (id) =>
      run((data, me): PackList => {
        const list = findList(data, me, id)
        return {
          ...summary(data, list),
          items: list.items.map((i) => ({
            id: i.id,
            name: i.name,
            category: i.category,
            checked: i.checkedBy !== null,
            checkedBy: data.users.find((u) => u.id === i.checkedBy)?.name ?? null,
          })),
        }
      }),
    createList: ({ title, templateIds }) =>
      change((data, me) => {
        const catalog = data.catalogs[me.id]
        const list: StoredList = {
          id: newId(),
          title: title.trim(),
          templateNames: catalog.templates.filter((t) => templateIds.includes(t.id)).map((t) => t.name),
          createdAt: new Date().toISOString(),
          ownerId: me.id,
          memberIds: [me.id],
          shareToken: newId(),
          items: itemsOfTemplates(catalog, templateIds).map((i) => ({
            id: newId(),
            name: i.name,
            category: i.category,
            checkedBy: null,
          })),
        }
        data.lists.push(list)
        return list.id
      }),
    renameList: (id, title) =>
      change((data, me) => {
        findList(data, me, id).title = title.trim()
      }),
    resetList: (id) =>
      change((data, me) => {
        for (const item of findList(data, me, id).items) item.checkedBy = null
      }),
    deleteList: (id) =>
      change((data, me) => {
        ownList(data, me, id)
        data.lists = data.lists.filter((l) => l.id !== id)
      }),
    leaveList: (id) =>
      change((data, me) => {
        const list = findList(data, me, id)
        if (list.ownerId === me.id) throw new AppError('Deine eigene Liste kannst du nur löschen.')
        list.memberIds = list.memberIds.filter((m) => m !== me.id)
      }),
    setChecked: (listId, itemId, checked) =>
      change((data, me) => {
        const item = findList(data, me, listId).items.find((i) => i.id === itemId)
        if (item) item.checkedBy = checked ? me.id : null
      }),
    addListItem: (listId, { name, category }) =>
      change((data, me) => {
        const list = findList(data, me, listId)
        if (list.items.some((i) => i.category === category && sameName(i.name, name)))
          throw new AppError(`„${name}“ steht schon auf der Liste.`)
        list.items.push({ id: newId(), name: name.trim(), category, checkedBy: null })
      }),
    removeListItem: (listId, itemId) =>
      change((data, me) => {
        const list = findList(data, me, listId)
        list.items = list.items.filter((i) => i.id !== itemId)
      }),
    getShareToken: (id) => run((data, me) => findList(data, me, id).shareToken),
    joinList: (token) =>
      change((data, me) => {
        const list = data.lists.find((l) => l.shareToken === token)
        if (!list) throw new AppError('Dieser Link ist nicht mehr gültig.')
        if (!list.memberIds.includes(me.id)) list.memberIds.push(me.id)
        return list.id
      }),
    removeMember: (listId, userId) =>
      change((data, me) => {
        const list = ownList(data, me, listId)
        if (userId === list.ownerId) return
        list.memberIds = list.memberIds.filter((m) => m !== userId)
        // Neuer Link, damit die entfernte Person nicht wieder beitreten kann.
        list.shareToken = newId()
      }),
    onListsChanged(cb) {
      listListeners.add(cb)
      return () => listListeners.delete(cb)
    },

    getInvites: () =>
      run((data, me) => {
        adminOnly(me)
        return [...data.invites].reverse()
      }),
    createInvite: (note) =>
      change((data, me) => {
        adminOnly(me)
        const invite: Invite = {
          code: newId(),
          note: note.trim(),
          createdAt: new Date().toISOString(),
          usedBy: null,
        }
        data.invites.push(invite)
        return invite
      }),
    deleteInvite: (code) =>
      change((data, me) => {
        adminOnly(me)
        data.invites = data.invites.filter((i) => i.code !== code)
      }),
  }
}

export function browserBackend(): Backend {
  const KEY = 'packliste-demo'
  return createLocalBackend(
    {
      read: () => localStorage.getItem(KEY),
      write: (v) => localStorage.setItem(KEY, v),
      subscribe(cb) {
        const listener = (e: StorageEvent) => e.key === KEY && cb()
        addEventListener('storage', listener)
        return () => removeEventListener('storage', listener)
      },
    },
    {
      // Pro Tab, damit sich zwei Personen in zwei Tabs nachstellen lassen.
      get: () => sessionStorage.getItem(KEY),
      set: (id) => (id ? sessionStorage.setItem(KEY, id) : sessionStorage.removeItem(KEY)),
    },
  )
}
