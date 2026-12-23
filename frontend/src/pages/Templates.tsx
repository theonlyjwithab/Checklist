import { useState } from 'react'
import { backend } from '../backend'
import type { Catalog } from '../backend/types'
import { useData } from '../hooks'
import { countItems, itemsOfTemplates } from '../lib'
import { go } from '../navigation'
import { Card, Dialog, Empty, ErrorState, Field, Form, Icon, Loading, PageHeader } from '../ui'

export function Templates() {
  const { data: catalog, error } = useData(() => backend.getCatalog(), [])
  const [creating, setCreating] = useState(false)
  return (
    <>
      <PageHeader title="Vorlagen">
        <button className="button primary" disabled={!catalog} onClick={() => setCreating(true)}>
          Vorlage anlegen
        </button>
      </PageHeader>
      {!catalog && (error ? <ErrorState>{error}</ErrorState> : <Loading />)}
      {catalog?.templates.length === 0 && (
        <Empty>Noch keine Vorlage. Lege eine an und wähle, was hineingehört.</Empty>
      )}
      {catalog && catalog.templates.length > 0 && (
        <Card title="Meine Vorlagen">
          <ul className="list">
            {catalog.templates.map((t) => (
              <li key={t.id}>
                <a className="list-row" href={`#/vorlage/${t.id}`}>
                  <Icon name="template" />
                  <span className="list-main">
                    <span className="name">{t.name}</span>
                    <span className="muted small">{countItems(itemsOfTemplates(catalog, [t.id]).length)}</span>
                  </span>
                  <span className="muted" aria-hidden="true">
                    ›
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {creating && catalog && <NewTemplate catalog={catalog} onClose={() => setCreating(false)} />}
    </>
  )
}

function NewTemplate({ catalog, onClose }: { catalog: Catalog; onClose(): void }) {
  const [name, setName] = useState('')
  const [base, setBase] = useState('')
  return (
    <Dialog guard title="Vorlage anlegen" onClose={onClose}>
      <Form
        submit="Anlegen"
        busyText="Legt an …"
        onSubmit={async () => go(`vorlage/${await backend.createTemplate({ name, baseId: base || null })}/bearbeiten`)}
      >
        <Field label="Name">
          <input
            className="input"
            autoFocus
            required
            pattern=".*\S.*"
            maxLength={40}
            placeholder="z. B. Skiurlaub"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label="Grundlage">
          <select className="input" value={base} onChange={(e) => setBase(e.target.value)}>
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
