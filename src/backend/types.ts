export interface User {
  id: string
  name: string
  email: string
  /** Darf andere einladen. */
  isAdmin: boolean
}

/** Gegenstand aus dem persönlichen Bestand, aus dem Vorlagen zusammengestellt werden. */
export interface Item {
  id: string
  name: string
  category: string
}

export interface Template {
  id: string
  name: string
  /** Enthält immer den ganzen Bestand (die Vorlage „Alles“). */
  includesAll: boolean
  itemIds: string[]
}

export interface Catalog {
  items: Item[]
  templates: Template[]
}

export interface Member {
  id: string
  name: string
  isOwner: boolean
}

export interface ListItem {
  id: string
  name: string
  category: string
  checked: boolean
  /** Name der Person, die den Gegenstand eingepackt hat. */
  checkedBy: string | null
}

export interface ListSummary {
  id: string
  title: string
  templateNames: string[]
  createdAt: string
  total: number
  packed: number
  members: Member[]
}

export interface PackList extends ListSummary {
  items: ListItem[]
}

export interface Invite {
  code: string
  note: string
  createdAt: string
  usedBy: string | null
}

export interface SignUpInput {
  name: string
  email: string
  password: string
  inviteCode: string
}

/** Fehler, dessen Text direkt angezeigt werden darf. */
export class AppError extends Error {}

export interface Backend {
  onUser(cb: (user: User | null) => void): () => void
  signIn(email: string, password: string): Promise<void>
  signUp(input: SignUpInput): Promise<void>
  signOut(): Promise<void>

  getCatalog(): Promise<Catalog>
  addItem(input: { name: string; category: string; templateIds: string[] }): Promise<Item>
  updateItem(id: string, input: { name: string; category: string }): Promise<void>
  deleteItem(id: string): Promise<void>
  createTemplate(input: { name: string; itemIds: string[] }): Promise<string>
  renameTemplate(id: string, name: string): Promise<void>
  deleteTemplate(id: string): Promise<void>
  setTemplateItem(templateId: string, itemId: string, included: boolean): Promise<void>

  getLists(): Promise<ListSummary[]>
  getList(id: string): Promise<PackList>
  createList(input: { title: string; templateIds: string[] }): Promise<string>
  renameList(id: string, title: string): Promise<void>
  /** Alle Haken entfernen. */
  resetList(id: string): Promise<void>
  /** Löscht die Liste für alle (nur Besitzer). */
  deleteList(id: string): Promise<void>
  leaveList(id: string): Promise<void>
  setChecked(listId: string, itemId: string, checked: boolean): Promise<void>
  addListItem(listId: string, input: { name: string; category: string }): Promise<void>
  removeListItem(listId: string, itemId: string): Promise<void>
  /** Geheimer Schlüssel für den Teilen-Link. */
  getShareToken(listId: string): Promise<string>
  /** Tritt einer geteilten Liste bei und liefert deren ID. */
  joinList(token: string): Promise<string>
  removeMember(listId: string, userId: string): Promise<void>
  /** Meldet Änderungen an Listen, auch von anderen Personen. */
  onListsChanged(cb: () => void): () => void

  getInvites(): Promise<Invite[]>
  createInvite(note: string): Promise<Invite>
  deleteInvite(code: string): Promise<void>
}
