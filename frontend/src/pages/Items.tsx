import { useState } from 'react'
import { backend } from '../backend'
import type { Item } from '../backend/types'
import { useData } from '../hooks'
import { groupByCategory } from '../lib'
import { Notice } from '../ui'
import { ItemDialog } from './ItemDialog'

/** Der ganze Bestand an Gegenständen, unabhängig von einzelnen Vorlagen. */
export function Items() {
  const { data: catalog, error, reload } = useData(() => backend.getCatalog(), [])
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<Item | 'new' | null>(null)
  // Beim Anlegen mehrerer Gegenstände bleibt die zuletzt gewählte Kategorie stehen.
  const [lastCategory, setLastCategory] = useState<string>()

  const query = search.trim().toLocaleLowerCase('de')
  const visible = catalog?.items.filter((i) => i.name.toLocaleLowerCase('de').includes(query)) ?? []
  const uses = new Map<string, number>()
  for (const t of catalog?.templates ?? []) for (const id of t.itemIds) uses.set(id, (uses.get(id) ?? 0) + 1)

  const all = catalog?.templates.find((t) => t.includesAll)
  const none = all ? `nur in ${all.name}` : 'in keiner Vorlage'

  return (
    <>
      <header className="page-head">
        <h1>Gegenstände</h1>
        <button className="primary" disabled={!catalog} onClick={() => setOpen('new')}>
          Neuer Gegenstand
        </button>
      </header>
      {error && <Notice>{error}</Notice>}
      <div className="status">
        <input
          type="search"
          placeholder={catalog ? `${catalog.items.length} Gegenstände durchsuchen` : 'Suchen'}
          aria-label="Gegenstand suchen"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      {catalog && visible.length === 0 && (
        <p className="empty">
          {query ? `Kein Gegenstand passt zu „${search.trim()}“. Über „Neuer Gegenstand“ legst du ihn an.` : 'Noch keine Gegenstände.'}
        </p>
      )}
      <div className="categories">
        {groupByCategory(visible).map(([category, items]) => (
          <section key={category}>
            <h2>
              {category} <span>{items.length}</span>
            </h2>
            <ul>
              {items.map((item) => {
                const count = uses.get(item.id) ?? 0
                return (
                  <li key={item.id} className="item">
                    <button className="edit" aria-label={`${item.name} bearbeiten`} onClick={() => setOpen(item)}>
                      <span>{item.name}</span>
                      <small>{count === 0 ? none : count === 1 ? '1 Vorlage' : `${count} Vorlagen`}</small>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
      {open && catalog && (
        <ItemDialog
          item={open === 'new' ? null : open}
          initialName={search.trim()}
          initialCategory={lastCategory}
          catalog={catalog}
          onClose={() => setOpen(null)}
          onSaved={(category) => {
            if (open === 'new') {
              setLastCategory(category)
              setSearch('')
            }
            setOpen(null)
            void reload()
          }}
        />
      )}
    </>
  )
}
