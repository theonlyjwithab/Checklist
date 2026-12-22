import { useState } from 'react'
import { backend } from '../backend'
import type { Catalog } from '../backend/types'
import { go, useData } from '../hooks'
import { itemsOfTemplates } from '../lib'
import { Dialog, Field, Form, Notice } from '../ui'

export function Templates() {
  const { data: catalog, error } = useData(() => backend.getCatalog(), [])
  const [creating, setCreating] = useState(false)
  return (
    <>
      <header className="page-head">
        <h1>Vorlagen</h1>
        <button className="primary" disabled={!catalog} onClick={() => setCreating(true)}>
          Neue Vorlage
        </button>
      </header>
      {error && <Notice>{error}</Notice>}
      <ul className="rows">
        {catalog?.templates.map((t) => (
          <li key={t.id}>
            <a href={`#/vorlage/${t.id}`}>
              <span>{t.name}</span>
              <small>{itemsOfTemplates(catalog, [t.id]).length} Gegenstände</small>
            </a>
          </li>
        ))}
      </ul>
      {creating && catalog && <NewTemplate catalog={catalog} onClose={() => setCreating(false)} />}
    </>
  )
}

function NewTemplate({ catalog, onClose }: { catalog: Catalog; onClose(): void }) {
  const [name, setName] = useState('')
  const [base, setBase] = useState('')
  return (
    <Dialog title="Neue Vorlage" onClose={onClose}>
      <Form
        submit="Vorlage anlegen"
        onSubmit={async () => {
          const itemIds = itemsOfTemplates(catalog, [base]).map((i) => i.id)
          go(`vorlage/${await backend.createTemplate({ name, itemIds })}`)
        }}
      >
        <Field label="Name">
          <input autoFocus required pattern=".*\S.*" maxLength={40} placeholder="z. B. Skiurlaub" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Grundlage">
          <select value={base} onChange={(e) => setBase(e.target.value)}>
            <option value="">Leere Vorlage</option>
            {catalog.templates.map((t) => (
              <option key={t.id} value={t.id}>
                Kopie von {t.name}
              </option>
            ))}
          </select>
        </Field>
      </Form>
    </Dialog>
  )
}
