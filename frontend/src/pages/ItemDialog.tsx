import { useState } from 'react'
import { backend } from '../backend'
import type { Catalog, Item } from '../backend/types'
import { CATEGORIES } from '../lib'
import { CategoryField, Chips, Dialog, Field, Form, Segmented } from '../ui'

/** Gegenstand anlegen (item = null) oder bearbeiten. */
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
  onSaved(category: string): void
}) {
  const [name, setName] = useState(item?.name ?? initialName)
  const [category, setCategory] = useState(item?.category ?? initialCategory)
  const [perPerson, setPerPerson] = useState(item?.perPerson ?? false)
  const [templateIds, setTemplateIds] = useState(
    item ? catalog.templates.filter((t) => t.itemIds.includes(item.id)).map((t) => t.id) : initialTemplateIds,
  )
  return (
    <Dialog guard title={item ? 'Gegenstand bearbeiten' : 'Gegenstand anlegen'} onClose={onClose}>
      <Form
        submit={item ? 'Speichern' : 'Anlegen'}
        busyText={item ? 'Speichert …' : 'Legt an …'}
        onSubmit={async () => {
          const input = { name: name.trim(), category: category.trim(), perPerson, templateIds }
          if (item) await backend.updateItem(item.id, input)
          else await backend.addItem(input)
          onSaved(input.category)
        }}
      >
        <Field label="Gegenstand">
          <input
            className="input"
            autoFocus={!item}
            required
            pattern=".*\S.*"
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <CategoryField
          value={category}
          known={[...catalog.items.map((i) => i.category), category].filter(Boolean)}
          onChange={setCategory}
        />
        <div className="field">
          Wer bringt es mit?
          <Segmented<'any' | 'each'>
            label="Wer bringt es mit?"
            options={[
              ['any', 'Egal wer'],
              ['each', 'Jeder'],
            ]}
            value={perPerson ? 'each' : 'any'}
            onChange={(v) => setPerPerson(v === 'each')}
          />
          <span className="small">Zählt auf neuen Packlisten, die du mit anderen teilst.</span>
        </div>
        <Chips
          label="In diesen Vorlagen"
          hint="Bereits gestartete Packlisten ändern sich nicht."
          options={catalog.templates.filter((t) => !t.includesAll)}
          selected={templateIds}
          onChange={setTemplateIds}
        />
      </Form>
    </Dialog>
  )
}
