import {
  type Account,
  AppError,
  type AuditEntry,
  type Catalog,
  type Invite,
  type Item,
  type ListSummary,
  type PackList,
  type Session,
  type Trip,
  type User,
  type Who,
} from './types'

let currentUser: User | null | undefined
let stream: EventSource | undefined
const userListeners = new Set<() => void>()
const listListeners = new Set<() => void>()
const connectionListeners = new Set<() => void>()
let connected = true
let offlineTimer: ReturnType<typeof setTimeout> | undefined

/** Meldet einen Ausfall erst nach zwei Sekunden, kurze Aussetzer bleiben unsichtbar. */
function setConnected(value: boolean) {
  const update = () => {
    offlineTimer = undefined
    if (connected === value) return
    connected = value
    connectionListeners.forEach((cb) => cb())
  }
  if (value) {
    clearTimeout(offlineTimer)
    update()
  } else offlineTimer ??= setTimeout(update, 2000)
}

const listsChanged = () => listListeners.forEach((cb) => cb())

/** Verbindung für Live-Änderungen. Kurze Unterbrechungen überbrückt der Browser selbst. */
function openStream(interrupted = false) {
  const source = new EventSource('/api/events')
  stream = source
  source.onmessage = listsChanged
  source.onopen = () => {
    setConnected(true)
    // Während der Unterbrechung könnten Änderungen gefehlt haben.
    if (interrupted) listsChanged()
    interrupted = false
  }
  source.onerror = () => {
    interrupted = true
    setConnected(false)
    // Bei einer Fehlerantwort gibt der Browser auf: abgemeldet, gesperrt oder Server im Neustart.
    if (source.readyState === EventSource.CLOSED) setTimeout(() => stream === source && void reconnect(source), 1000)
  }
}

async function reconnect(old: EventSource) {
  const status = await fetch('/api/auth/me').then(
    (r) => r.status,
    () => 0,
  )
  if (stream !== old) return
  if (status === 401) setUser(null)
  else if (status === 200) openStream(true)
  else setTimeout(() => stream === old && void reconnect(old), 5000)
}

/** Setzt das angemeldete Konto und öffnet oder schließt die Verbindung für Live-Änderungen. */
function setUser(user: User | null) {
  currentUser = user
  stream?.close()
  stream = undefined
  setConnected(true)
  if (user) openStream()
  userListeners.forEach((cb) => cb())
}

async function call<T = void>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    headers: {
      // Schutz vor Aktionen fremder Webseiten, wird vom Server verlangt.
      'X-Requested-With': 'Packliste',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (response.status === 401 && currentUser) setUser(null)
  if (!response.ok) {
    const detail = await response.json().then(
      (d) => d.detail,
      () => undefined,
    )
    if (typeof detail === 'string') throw new AppError(detail)
    throw new Error(`${method} ${path}: ${response.status}`)
  }
  return response.status === 204 ? (undefined as T) : response.json()
}

const get = <T>(path: string) => call<T>('GET', path)
const post = <T = void>(path: string, body?: unknown) => call<T>('POST', path, body)
const put = (path: string, body?: unknown) => call('PUT', path, body)
const del = (path: string) => call('DELETE', path)

/** Fragt den Server, wer angemeldet ist. Davon hängt alles Weitere ab. */
async function loadUser() {
  const response = await fetch('/api/auth/me')
  if (response.status !== 401 && !response.ok) throw new Error(`Status ${response.status}`)
  setUser(response.ok ? await response.json() : null)
}

const thenLoadUser = async (request: Promise<void>) => {
  await request
  await loadUser()
}

type ItemInput = Omit<Item, 'id'> & { templateIds: string[] }

export const backend = {
  user: () => currentUser,
  onUser(cb: () => void) {
    userListeners.add(cb)
    return () => void userListeners.delete(cb)
  },
  onListsChanged(cb: () => void) {
    listListeners.add(cb)
    return () => void listListeners.delete(cb)
  },

  connected: () => connected,
  onConnection(cb: () => void) {
    connectionListeners.add(cb)
    return () => void connectionListeners.delete(cb)
  },

  loadUser,
  signIn: (name: string, password: string) => thenLoadUser(post('/auth/login', { name, password })),
  signUp: (input: { code: string; name: string; password: string }) => thenLoadUser(post('/auth/signup', input)),
  resetPassword: (input: { code: string; password: string }) => thenLoadUser(post('/auth/reset', input)),
  signOut: () => post('/auth/logout').then(() => setUser(null)),
  changePassword: (old: string, next: string) => post('/auth/password', { old, new: next }),
  getSessions: () => get<Session[]>('/auth/sessions'),
  signOutOthers: () => post('/auth/logout-others'),
  deleteAccount: (password: string) => post('/auth/delete-account', { password }).then(() => setUser(null)),

  getInvites: () => get<Invite[]>('/admin/invites'),
  createInvite: (note: string) => post<{ code: string }>('/admin/invites', { note }).then((r) => r.code),
  deleteInvite: (id: string) => del(`/admin/invites/${id}`),
  getAccounts: () => get<Account[]>('/admin/accounts'),
  changeAccount: (id: string, change: Partial<Pick<Account, 'role' | 'status'>>) =>
    call('PATCH', `/admin/accounts/${id}`, change),
  createReset: (id: string) => post<{ code: string }>(`/admin/accounts/${id}/reset`).then((r) => r.code),
  getAudit: () => get<AuditEntry[]>('/admin/audit'),

  getCatalog: () => get<Catalog>('/catalog'),
  addItem: (input: ItemInput) => post('/items', input),
  updateItem: (id: string, input: ItemInput) => put(`/items/${id}`, input),
  deleteItem: (id: string) => del(`/items/${id}`),
  createTemplate: (input: { name: string; baseId: string | null }) =>
    post<{ id: string }>('/templates', input).then((r) => r.id),
  renameTemplate: (id: string, name: string) => put(`/templates/${id}`, { name }),
  deleteTemplate: (id: string) => del(`/templates/${id}`),
  setTemplateItem: (templateId: string, itemId: string, included: boolean) =>
    (included ? put : del)(`/templates/${templateId}/items/${itemId}`),

  getLists: () => get<ListSummary[]>('/lists'),
  getList: (id: string) => get<PackList>(`/lists/${id}`),
  createList: (input: Trip & { templateIds: string[] }) =>
    post<{ id: string }>('/lists', input).then((r) => r.id),
  updateList: (id: string, input: Trip) => put(`/lists/${id}`, input),
  /** Alle Haken entfernen. */
  resetList: (id: string) => post(`/lists/${id}/reset`),
  /** Löscht die Liste für alle (nur Besitzer). */
  deleteList: (id: string) => del(`/lists/${id}`),
  setChecked: (listId: string, itemId: string, checked: boolean) =>
    put(`/lists/${listId}/items/${itemId}`, { checked }),
  setWho: (listId: string, itemIds: string[], who: Who) => put(`/lists/${listId}/who`, { itemIds, ...who }),
  addListItem: (listId: string, input: Pick<Item, 'name' | 'category' | 'quantity'> & Who) =>
    post(`/lists/${listId}/items`, input),
  removeListItem: (listId: string, itemId: string) => del(`/lists/${listId}/items/${itemId}`),
  /** Geheimer Schlüssel für den Teilen-Link. */
  getShareToken: (listId: string) => get<{ token: string }>(`/lists/${listId}/share`).then((r) => r.token),
  joinList: (token: string) => post<{ id: string }>('/lists/join', { token }).then((r) => r.id),
  /** Als Besitzer jemanden entfernen oder sich selbst austragen. */
  removeMember: (listId: string, userId: string) => del(`/lists/${listId}/members/${userId}`),
}
