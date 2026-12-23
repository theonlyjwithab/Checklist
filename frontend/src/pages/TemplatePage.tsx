import { useState } from 'react'
import { backend } from '../backend'
import type { Item, Template } from '../backend/types'
import { errorText, useData } from '../hooks'
import { countItems, groupByCategory } from '../lib'
import { go, leaveTo, replace } from '../navigation'
import { notify } from '../notice'
import { Card, ConfirmDialog, Dialog, Empty, ErrorState, Field, Form, Loading, PageHeader } from '../ui'
import { ItemDialog } from './ItemDialog'

/** Öffnet sich zum Lesen; geändert wird erst nach „Bearbeiten“. */
export function TemplatePage({ id, editing }: { id: string; editing: boolean }) {
  const { data: catalog, setData, error, reload } = useData(() => backend.getCatalog(), [])
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<'item' | 'rename' | 'delete' | null>(null)
  const [failed, setFailed] = useState<string>()

  const template = catalog?.templates.find((t) => t.id === id)
  if (!catalog || !template)
    return (
      <>
        <PageHeader title="Vorlage" back="vorlagen" />
        {catalog || error ? <ErrorState>{error ?? 'Diese Vorlage gibt es nicht mehr.'}</ErrorState> : <Loading />}
      </>
    )

  const included = new Set(template.includesAll ? catalog.items.map((i) => i.id) : template.itemIds)
  const query = search.trim().toLocaleLowerCase('de')
  const picking = editing && !template.includesAll
  const visible = picking
    ? catalog.items.filter((i) => i.name.toLocaleLowerCase('de').includes(query))
    : catalog.items.filter((i) => included.has(i.id))
  const close = () => setOpen(null)
  const saved = () => {
    close()
    notify('Gespeichert.')
    void reload()
  }

  async function toggle(item: Item) {
    const add = !included.has(item.id)
    setFailed(undefined)
    setData(
      (c) =>
        c && {
          ...c,
          templates: c.templates.map((t) =>
            t.id === id ? { ...t, itemIds: add ? [...t.itemIds, item.id] : t.itemIds.filter((i) => i !== item.id) } : t,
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
      <PageHeader title={template.name} back={editing ? `vorlage/${id}` : 'vorlagen'}>
        {editing ? (
          <button className="button primary" onClick={() => replace(`vorlage/${id}`)}>
            Fertig
          </button>
        ) : (
          <button className="button primary" onClick={() => go(`vorlage/${id}/bearbeiten`)}>
            Bearbeiten
          </button>
        )}
      </PageHeader>
      {(failed || error) && <div className="banner warn" role="alert">{failed ?? error}</div>}
      <div className="muted">
        {template.includesAll
          ? `Enthält immer alle ${countItems(catalog.items.length)}.`
          : `${countItems(included.size)}${editing ? '. Tippe an, was hineingehört. Änderungen gelten sofort.' : ''}`}
      </div>

      {editing && (
        <Card title="Diese Vorlage">
          <div className="form-actions">
            <button className="button" onClick={() => setOpen('rename')}>
              Umbenennen
            </button>
            <button className="button danger" onClick={() => setOpen('delete')}>
              Vorlage löschen
            </button>
          </div>
        </Card>
      )}
      {picking && (
        <section className="card form">
          <Field label="Suchen">
            <input className="input" type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
          </Field>
          <div className="form-actions">
            <button className="button" onClick={() => setOpen('item')}>
              Gegenstand anlegen
            </button>
          </div>
        </section>
      )}
      {visible.length === 0 && (
        <Empty>
          {picking
            ? `Kein Gegenstand passt zu „${search.trim()}“. Über „Gegenstand anlegen“ kommt er dazu.`
            : 'Noch nichts in dieser Vorlage. Über „Bearbeiten“ wählst du, was hineingehört.'}
        </Empty>
      )}

      <div className="columns">
        {groupByCategory(visible).map(([category, items]) => (
          <Card
            key={category}
            title={category}
            aside={
              <span className="tag">
                {picking ? `${items.filter((i) => included.has(i.id)).length} von ${items.length}` : items.length}
              </span>
            }
          >
            <ul className={`list${picking ? ' checks' : ''}`}>
              {items.map((item) =>
                picking ? (
                  <li key={item.id} className="check pick">
                    <label>
                      <input type="checkbox" checked={included.has(item.id)} onChange={() => toggle(item)} />
                      <span>{item.name}</span>
                    </label>
                  </li>
                ) : (
                  <li key={item.id} className="list-row">
                    {item.name}
                  </li>
                ),
              )}
            </ul>
          </Card>
        ))}
      </div>

      {open === 'item' && (
        <ItemDialog
          item={null}
          initialName={search.trim()}
          initialTemplateIds={[template.id]}
          catalog={catalog}
          onClose={close}
          onSaved={() => {
            setSearch('')
            saved()
          }}
        />
      )}
      {open === 'rename' && <RenameTemplate template={template} onClose={close} onSaved={saved} />}
      {open === 'delete' && (
        <ConfirmDialog
          title="Vorlage löschen?"
          text={`„${template.name}“ wird gelöscht. Die Gegenstände und bereits gestartete Packlisten bleiben.`}
          action="Vorlage löschen"
          busyText="Löscht …"
          onClose={close}
          onConfirm={async () => {
            await backend.deleteTemplate(id)
            leaveTo('vorlagen')
            notify('Vorlage gelöscht.')
          }}
        />
      )}
    </>
  )
}

function RenameTemplate({ template, onClose, onSaved }: { template: Template; onClose(): void; onSaved(): void }) {
  const [name, setName] = useState(template.name)
  return (
    <Dialog guard title="Vorlage umbenennen" onClose={onClose}>
      <Form
        submit="Speichern"
        onSubmit={async () => {
          await backend.renameTemplate(template.id, name)
          onSaved()
        }}
      >
        <Field label="Name">
          <input
            className="input"
            autoFocus
            required
            pattern=".*\S.*"
            maxLength={40}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
      </Form>
    </Dialog>
  )
}
