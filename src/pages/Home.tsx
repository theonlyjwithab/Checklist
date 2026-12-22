import { useState } from 'react'
import { backend } from '../backend'
import type { ListSummary } from '../backend/types'
import { go, useData } from '../hooks'
import { formatDate, itemsOfTemplates } from '../lib'
import { Dialog, Field, Form, Notice, Progress } from '../ui'

export function Home() {
  const { data: lists, error } = useData(() => backend.getLists(), [], true)
  const [creating, setCreating] = useState(false)
  return (
    <>
      <header className="page-head">
        <h1>Packlisten</h1>
        <button className="primary" onClick={() => setCreating(true)}>
          Neue Packliste
        </button>
      </header>
      {error && <Notice>{error}</Notice>}
      {lists?.length === 0 && (
        <p className="empty">
          Noch nichts zu packen. Starte eine Packliste aus einer deiner Vorlagen, zum Beispiel für das nächste Turnier.
        </p>
      )}
      <ul className="tags">
        {lists?.map((l) => (
          <li key={l.id}>
            <Tag list={l} />
          </li>
        ))}
      </ul>
      {creating && <NewList onClose={() => setCreating(false)} />}
    </>
  )
}

function Tag({ list }: { list: ListSummary }) {
  const others = list.members.length - 1
  const done = list.total > 0 && list.packed === list.total
  return (
    <a className={`tag${done ? ' done' : ''}`} href={`#/liste/${list.id}`}>
      <h2>{list.title}</h2>
      <p>
        {[list.templateNames.join(' + '), formatDate(list.createdAt), others > 0 && `mit ${others === 1 ? list.members.find((m) => !m.isOwner)!.name : `${others} anderen`} geteilt`]
          .filter(Boolean)
          .join(', ')}
      </p>
      <Progress packed={list.packed} total={list.total} />
      <p className="count">{done ? 'Alles eingepackt' : `${list.packed} von ${list.total} eingepackt`}</p>
    </a>
  )
}

function NewList({ onClose }: { onClose(): void }) {
  const { data: catalog, error } = useData(() => backend.getCatalog(), [])
  const [title, setTitle] = useState('')
  const [chosen, setChosen] = useState<string[]>([])
  const count = catalog ? itemsOfTemplates(catalog, chosen).length : 0
  return (
    <Dialog title="Neue Packliste" onClose={onClose}>
      <Form
        submit="Packliste starten"
        disabled={!catalog}
        onSubmit={async () => go(`liste/${await backend.createList({ title, templateIds: chosen })}`)}
      >
        <Field label="Anlass">
          <input autoFocus required maxLength={80} placeholder="z. B. Turnier in Köln" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <fieldset>
          <legend>Vorlagen</legend>
          <div className="chips">
            {catalog?.templates.map((t) => (
              <label key={t.id} className="chip">
                <input
                  type="checkbox"
                  checked={chosen.includes(t.id)}
                  onChange={(e) =>
                    setChosen(e.target.checked ? [...chosen, t.id] : chosen.filter((c) => c !== t.id))
                  }
                />
                <span>{t.name}</span>
              </label>
            ))}
          </div>
          <small>
            {chosen.length === 0
              ? 'Du kannst mehrere kombinieren. Ohne Vorlage startet die Liste leer.'
              : `${count} Gegenstände, Doppelte zählen nur einmal.`}
          </small>
        </fieldset>
        {error && <Notice>{error}</Notice>}
      </Form>
    </Dialog>
  )
}
