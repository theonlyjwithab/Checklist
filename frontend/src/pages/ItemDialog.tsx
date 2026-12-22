import { useState } from 'react'
import { backend } from '../backend'
import type { Catalog, Item } from '../backend/types'
import { CATEGORIES } from '../lib'
import { CategoryField, ConfirmDialog, Dialog, Field, Form } from '../ui'

/** Gegenstand anlegen (item = null) oder bearbeiten und löschen. */
export function ItemDialog({
  item,
  initialName = '',
  initialCategory = CATEGORIES[0],
  initialTemplateIds = [],
  catalog,
  onClose,
  onSaved,
}: {
  item: Item | null
  /** Vorbelegung für einen neuen Gegenstand. */
  initialName?: string
  initialCategory?: string
  initialTemplateIds?: string[]
  catalog: Catalog
  onClose(): void
  onSaved(category?: string): void
}) {
  const [name, setName] = useState(item?.name ?? initialName)
  const [category, setCategory] = useState(item?.category ?? initialCategory)
  const [templateIds, setTemplateIds] = useState(
    item ? catalog.templates.filter((t) => t.itemIds.includes(item.id)).map((t) => t.id) : initialTemplateIds,
  )
  const [deleting, setDeleting] = useState(false)

  if (item && deleting)
    return (
      <ConfirmDialog
        title="Gegenstand löschen?"
        text={`„${item.name}“ verschwindet aus allen deinen Vorlagen. Bereits gestartete Packlisten bleiben, wie sie sind.`}
        action="Gegenstand löschen"
        onClose={onClose}
        onConfirm={async () => {
          await backend.deleteItem(item.id)
          onSaved()
        }}
      />
    )
  return (
    <Dialog title={item ? 'Gegenstand bearbeiten' : 'Neuer Gegenstand'} onClose={onClose}>
      <Form
        submit={item ? 'Speichern' : 'Hinzufügen'}
        onSubmit={async () => {
          const input = { name: name.trim(), category: category.trim(), templateIds }
          if (item) await backend.updateItem(item.id, input)
          else await backend.addItem(input)
          onSaved(input.category)
        }}
      >
        <Field label="Gegenstand">
          <input autoFocus={!item} required pattern=".*\S.*" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <CategoryField
          value={category}
          known={[...catalog.items.map((i) => i.category), category].filter(Boolean)}
          onChange={setCategory}
        />
        <fieldset>
          <legend>In diesen Vorlagen</legend>
          <div className="chips">
            {catalog.templates
              .filter((t) => !t.includesAll)
              .map((t) => (
                <label key={t.id} className="chip">
                  <input
                    type="checkbox"
                    checked={templateIds.includes(t.id)}
                    onChange={(e) =>
                      setTemplateIds(e.target.checked ? [...templateIds, t.id] : templateIds.filter((i) => i !== t.id))
                    }
                  />
                  <span>{t.name}</span>
                </label>
              ))}
          </div>
          <small>Bereits gestartete Packlisten ändern sich nicht.</small>
        </fieldset>
      </Form>
      {item && (
        <button className="quiet danger" onClick={() => setDeleting(true)}>
          Gegenstand löschen
        </button>
      )}
    </Dialog>
  )
}
