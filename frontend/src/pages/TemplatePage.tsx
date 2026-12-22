import { useState } from 'react'
import { backend } from '../backend'
import type { Item, Template } from '../backend/types'
import { errorText, go, useData } from '../hooks'
import { groupByCategory } from '../lib'
import { ConfirmDialog, Dialog, Field, Form, Notice } from '../ui'
import { ItemDialog } from './ItemDialog'

export function TemplatePage({ id }: { id: string }) {
  const { data: catalog, setData, error, reload } = useData(() => backend.getCatalog(), [])
  const [search, setSearch] = useState('')
  const [onlyIncluded, setOnlyIncluded] = useState(false)
  const [editItem, setEditItem] = useState<Item | 'new' | null>(null)
  const [open, setOpen] = useState<'rename' | 'delete' | null>(null)
  const [failed, setFailed] = useState<string>()

  if (!catalog) return error ? <Notice>{error}</Notice> : null
  const template = catalog.templates.find((t) => t.id === id)
  if (!template)
    return (
      <>
        <Notice>Diese Vorlage gibt es nicht mehr.</Notice>
        <button onClick={() => go('vorlagen')}>Zu den Vorlagen</button>
      </>
    )

  const included = new Set(template.includesAll ? catalog.items.map((i) => i.id) : template.itemIds)
  const query = search.trim().toLocaleLowerCase('de')
  const visible = catalog.items.filter(
    (i) => (!onlyIncluded || included.has(i.id)) && i.name.toLocaleLowerCase('de').includes(query),
  )

  async function toggle(item: Item) {
    const add = !included.has(item.id)
    setFailed(undefined)
    setData(
      (c) =>
        c && {
          ...c,
          templates: c.templates.map((t) =>
            t.id === id
              ? { ...t, itemIds: add ? [...t.itemIds, item.id] : t.itemIds.filter((i) => i !== item.id) }
              : t,
          ),
        },
    )
    try {
      await backend.setTemplateItem(id, item.id, add)
    } catch (e) {
      setFailed(errorText(e))
      void reload()
    }
  }

  return (
    <>
      <header className="page-head">
        <h1>{template.name}</h1>
        <button className="primary" onClick={() => setEditItem('new')}>
          Neuer Gegenstand
        </button>
      </header>
      <p className="lead">
        {template.includesAll
          ? `Enthält immer alle ${catalog.items.length} Gegenstände.`
          : `${included.size} Gegenstände. Tippe an, was in diese Vorlage gehört.`}
      </p>

      <div className="status">
        <div className="status-line">
          <input type="search" placeholder="Suchen" aria-label="Gegenstand suchen" value={search} onChange={(e) => setSearch(e.target.value)} />
          {!template.includesAll && (
            <label className="switch">
              <input type="checkbox" checked={onlyIncluded} onChange={(e) => setOnlyIncluded(e.target.checked)} />
              Nur Enthaltenes
            </label>
          )}
        </div>
      </div>

      {(failed || error) && <Notice>{failed ?? error}</Notice>}
      {visible.length === 0 && (
        <p className="empty">{query ? `Kein Gegenstand passt zu „${search.trim()}“.` : 'Noch nichts in dieser Vorlage.'}</p>
      )}

      <div className="categories">
        {groupByCategory(visible).map(([category, items]) => (
          <section key={category}>
            <h2>
              {category} <span>{items.filter((i) => included.has(i.id)).length} dabei</span>
            </h2>
            <ul>
              {items.map((item) => (
                <li key={item.id} className="item pick">
                  <label>
                    <input
                      type="checkbox"
                      checked={included.has(item.id)}
                      disabled={template.includesAll}
                      onChange={() => toggle(item)}
                    />
                    <span>{item.name}</span>
                  </label>
                  <button className="quiet" aria-label={`${item.name} bearbeiten`} onClick={() => setEditItem(item)}>
                    Bearbeiten
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <div className="actions">
        <button onClick={() => setOpen('rename')}>Vorlage umbenennen</button>
        <button className="danger" onClick={() => setOpen('delete')}>
          Vorlage löschen
        </button>
      </div>

      {editItem && (
        <ItemDialog
          item={editItem === 'new' ? null : editItem}
          initialName={search.trim()}
          initialTemplateIds={[template.id]}
          catalog={catalog}
          onClose={() => setEditItem(null)}
          onSaved={() => {
            setEditItem(null)
            void reload()
          }}
        />
      )}
      {open === 'rename' && (
        <RenameTemplate
          template={template}
          onClose={() => setOpen(null)}
          onSaved={() => {
            setOpen(null)
            void reload()
          }}
        />
      )}
      {open === 'delete' && (
        <ConfirmDialog
          title="Vorlage löschen?"
          text={`„${template.name}“ wird gelöscht. Die Gegenstände und bereits gestartete Packlisten bleiben.`}
          action="Vorlage löschen"
          onClose={() => setOpen(null)}
          onConfirm={async () => {
            await backend.deleteTemplate(id)
            go('vorlagen')
          }}
        />
      )}
    </>
  )
}

function RenameTemplate({ template, onClose, onSaved }: { template: Template; onClose(): void; onSaved(): void }) {
  const [name, setName] = useState(template.name)
  return (
    <Dialog title="Vorlage umbenennen" onClose={onClose}>
      <Form
        submit="Speichern"
        onSubmit={async () => {
          await backend.renameTemplate(template.id, name)
          onSaved()
        }}
      >
        <Field label="Name">
          <input autoFocus required pattern=".*\S.*" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
      </Form>
    </Dialog>
  )
}
