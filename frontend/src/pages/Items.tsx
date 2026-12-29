import { useState } from 'react'
import { backend } from '../backend'
import type { Item } from '../backend/types'
import { useData } from '../hooks'
import { describeQuantity, groupByCategory, WEATHER } from '../lib'
import { notify } from '../notice'
import { Card, ConfirmDialog, Empty, ErrorState, Field, IconButton, Loading, PageHeader } from '../ui'
import { ItemDialog } from './ItemDialog'

/** Der ganze Bestand an Gegenständen, unabhängig von einzelnen Vorlagen. */
export function Items() {
  const { data: catalog, error, reload } = useData(() => backend.getCatalog(), [])
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Item | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Item | null>(null)
  // Beim Anlegen mehrerer Gegenstände bleibt die zuletzt gewählte Kategorie stehen.
  const [lastCategory, setLastCategory] = useState<string>()

  const query = search.trim().toLocaleLowerCase('de')
  const visible = catalog?.items.filter((i) => i.name.toLocaleLowerCase('de').includes(query)) ?? []
  const details = (item: Item) =>
    [
      item.quantity && describeQuantity(item.quantity),
      item.weather && `nur ${WEATHER[item.weather].toLowerCase()}`,
      item.perPerson && 'bringt jeder mit',
      usedIn(item),
    ]
      .filter(Boolean)
      .join(' · ')
  const usedIn = (item: Item) =>
    catalog?.templates
      .filter((t) => t.itemIds.includes(item.id))
      .map((t) => t.name)
      .join(' · ') || 'in keiner eigenen Vorlage'

  return (
    <>
      <PageHeader title="Gegenstände">
        <button className="button primary" disabled={!catalog} onClick={() => setEditing('new')}>
          Anlegen
        </button>
      </PageHeader>
      {!catalog && (error ? <ErrorState>{error}</ErrorState> : <Loading />)}
      {catalog && (
        <section className="card">
          <Field label={`In ${catalog.items.length} Gegenständen suchen`}>
            <input className="input" type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
          </Field>
        </section>
      )}
      {catalog && visible.length === 0 && (
        <Empty>
          {query
            ? `Kein Gegenstand passt zu „${search.trim()}“. Über „Anlegen“ kommt er dazu.`
            : 'Noch keine Gegenstände. Lege den ersten an und wähle seine Vorlagen.'}
        </Empty>
      )}
      <div className="columns">
        {groupByCategory(visible).map(([category, items]) => (
          <Card key={category} title={category} aside={<span className="tag">{items.length}</span>}>
            <ul className="list">
              {items.map((item) => (
                <li key={item.id} className="list-row">
                  <span className="list-main">
                    <span className="name">{item.name}</span>
                    <span className="muted small">{details(item)}</span>
                  </span>
                  <span className="row-actions">
                    <IconButton icon="edit" label={`${item.name} bearbeiten`} onClick={() => setEditing(item)} />
                    <IconButton danger icon="trash" label={`${item.name} löschen`} onClick={() => setDeleting(item)} />
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>

      {editing && catalog && (
        <ItemDialog
          item={editing === 'new' ? null : editing}
          initialName={search.trim()}
          initialCategory={lastCategory}
          catalog={catalog}
          onClose={() => setEditing(null)}
          onSaved={(category) => {
            if (editing === 'new') {
              setLastCategory(category)
              setSearch('')
            }
            setEditing(null)
            notify(editing === 'new' ? 'Gegenstand angelegt.' : 'Gespeichert.')
            void reload()
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title="Gegenstand löschen?"
          text={`„${deleting.name}“ verschwindet aus allen deinen Vorlagen. Bereits gestartete Packlisten bleiben, wie sie sind.`}
          action="Gegenstand löschen"
          busyText="Löscht …"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await backend.deleteItem(deleting.id)
            setDeleting(null)
            notify(`„${deleting.name}“ gelöscht.`)
            void reload()
          }}
        />
      )}
    </>
  )
}
