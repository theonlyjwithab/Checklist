export type Role = 'admin' | 'user'

export interface User {
  id: string
  name: string
  role: Role
}

/** Gegenstand aus dem persönlichen Bestand, aus dem Vorlagen zusammengestellt werden. */
export interface Item {
  id: string
  name: string
  category: string
  /** Auf geteilten Packlisten bringt das jeder selbst mit. */
  perPerson: boolean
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
  /** Was jeder selbst mitbringt und was dieser Person zugeteilt ist. */
  ownTotal: number
  ownPacked: number
}

/** Wer etwas mitbringt. Ohne Angabe packt es irgendwer für alle ein. */
export interface Who {
  /** Jeder hakt nur für sich ab. Sonst gilt ein Haken für alle. */
  perPerson: boolean
  personId: string | null
}

export interface ListItem extends Who {
  id: string
  name: string
  category: string
  /** Aus Sicht der angemeldeten Person. */
  checked: boolean
  /** Namen aller, die den Gegenstand eingepackt haben. */
  checkedBy: string[]
}

export interface ListSummary {
  id: string
  title: string
  templateNames: string[]
  /** Unix-Zeit in Sekunden, wie alle Zeitangaben vom Server. */
  createdAt: number
  total: number
  packed: number
  members: Member[]
}

export interface PackList extends ListSummary {
  items: ListItem[]
}

export interface Session {
  id: string
  device: string
  createdAt: number
  current: boolean
}

export interface Invite {
  id: string
  note: string
  expiresAt: number
}

export interface Account {
  id: string
  name: string
  role: Role
  status: 'active' | 'disabled'
  createdAt: number
}

export interface AuditEntry {
  id: string
  at: number
  actor: string
  action: string
  target: string
}

/** Fehler, dessen Text direkt angezeigt werden darf. */
export class AppError extends Error {}
