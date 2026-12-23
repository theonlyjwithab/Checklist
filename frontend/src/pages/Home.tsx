import { useState } from 'react'
import { backend } from '../backend'
import type { ListSummary } from '../backend/types'
import { useData } from '../hooks'
import { countItems, formatDate, itemsOfTemplates } from '../lib'
import { go } from '../navigation'
import { Card, Chips, Dialog, Empty, ErrorState, Field, Form, Icon, Loading, PageHeader, Progress } from '../ui'

const isDone = (l: ListSummary) => l.total > 0 && l.packed === l.total

export function Home() {
  const { data: lists, error } = useData(() => backend.getLists(), [], true)
  const [creating, setCreating] = useState(false)
  const open = lists?.filter((l) => !isDone(l)) ?? []
  const done = lists?.filter(isDone) ?? []
  return (
    <>
      <PageHeader title="Packlisten">
        <button className="button primary" onClick={() => setCreating(true)}>
          Packliste starten
        </button>
      </PageHeader>
      {!lists && (error ? <ErrorState>{error}</ErrorState> : <Loading />)}
      {lists?.length === 0 && (
        <Empty>Noch nichts zu packen. Starte eine Packliste aus einer deiner Vorlagen, zum Beispiel für das nächste Turnier.</Empty>
      )}
      {open.length > 0 && (
        <Card title="Zu packen">
          <Lists lists={open} />
        </Card>
      )}
      {done.length > 0 && (
        <Card title="Fertig gepackt">
          <Lists lists={done} />
        </Card>
      )}
      {creating && <NewList onClose={() => setCreating(false)} />}
    </>
  )
}

function Lists({ lists }: { lists: ListSummary[] }) {
  return (
    <ul className="list">
      {lists.map((l) => {
        const others = l.members.length - 1
        return (
          <li key={l.id}>
            <a className="list-row" href={`#/liste/${l.id}`}>
              <Icon name="bag" />
              <span className="list-main">
                <span className="name">{l.title}</span>
                <span className="muted small">
                  {[
                    formatDate(l.createdAt),
                    l.templateNames.join(' + '),
                    others === 1 ? 'zu zweit' : others > 1 && `zu ${others + 1}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                {!isDone(l) && <Progress packed={l.packed} total={l.total} />}
              </span>
              <span className={`tag${isDone(l) ? ' ok' : ''}`}>
                {isDone(l) ? 'gepackt' : `${l.packed}/${l.total}`}
              </span>
              <span className="muted" aria-hidden="true">
                ›
              </span>
            </a>
          </li>
        )
      })}
    </ul>
  )
}

function NewList({ onClose }: { onClose(): void }) {
  const { data: catalog, error } = useData(() => backend.getCatalog(), [])
  const [title, setTitle] = useState('')
  const [chosen, setChosen] = useState<string[]>([])
  const count = catalog ? itemsOfTemplates(catalog, chosen).length : 0
  return (
    <Dialog guard title="Packliste starten" onClose={onClose}>
      <Form
        submit="Starten"
        busyText="Startet …"
        disabled={!catalog}
        onSubmit={async () => go(`liste/${await backend.createList({ title, templateIds: chosen })}`)}
      >
        <Field label="Anlass">
          <input
            className="input"
            autoFocus
            required
            pattern=".*\S.*"
            maxLength={80}
            placeholder="z. B. Turnier in Köln"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>
        <Chips
          label="Vorlagen"
          options={catalog?.templates ?? []}
          selected={chosen}
          onChange={setChosen}
          hint={
            chosen.length === 0
              ? 'Du kannst mehrere kombinieren. Ohne Vorlage startet die Liste leer.'
              : `${countItems(count)}, Doppelte zählen nur einmal.`
          }
        />
        {error && <div className="form-error">{error}</div>}
      </Form>
    </Dialog>
  )
}
