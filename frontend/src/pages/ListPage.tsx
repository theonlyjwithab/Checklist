import { useState } from 'react'
import { backend } from '../backend'
import type { ListItem, PackList, User } from '../backend/types'
import { errorText, useData } from '../hooks'
import { CATEGORIES, countItems, groupByCategory, percent } from '../lib'
import { go, linkTo, replace } from '../navigation'
import { notify } from '../notice'
import {
  AskButton,
  Card,
  CategoryField,
  ConfirmDialog,
  Dialog,
  DialogDone,
  Empty,
  ErrorState,
  Field,
  Form,
  Icon,
  Loading,
  PageHeader,
  Progress,
  Segmented,
  ShareLink,
  WhoBringsField,
} from '../ui'

type Open = 'add' | 'share' | 'rename' | 'reset' | 'delete' | null

export function ListPage({ id, user }: { id: string; user: User }) {
  const { data: list, setData, error, reload } = useData(() => backend.getList(id), [id], true)
  const [open, setOpen] = useState<Open>(null)
  const [view, setView] = useState<'all' | 'open'>('all')
  const [editing, setEditing] = useState(false)
  const [failed, setFailed] = useState<string>()

  if (!list)
    return (
      <>
        <PageHeader title="Packliste" back="" />
        {error ? <ErrorState>{error}</ErrorState> : <Loading />}
      </>
    )

  const packed = list.items.filter((i) => i.checked).length
  const total = list.items.length
  const done = total > 0 && packed === total
  const isOwner = list.members.some((m) => m.isOwner && m.id === user.id)
  const people = list.members.length
  const shared = people > 1
  const untouched = list.items.every((i) => !i.checked && i.checkedBy.length === 0)
  const close = () => setOpen(null)

  /** Sofort anzeigen, bei einem Fehler den echten Stand neu laden. */
  async function apply(next: (items: ListItem[]) => ListItem[], save: () => Promise<void>) {
    setFailed(undefined)
    setData((l) => l && { ...l, items: next(l.items) })
    try {
      await save()
    } catch (e) {
      setFailed(errorText(e))
      void reload()
    }
  }

  const toggle = (item: ListItem) => {
    const others = item.perPerson ? item.checkedBy.filter((name) => name !== user.name) : []
    const checkedBy = item.checked ? others : [...others, user.name]
    return apply(
      (items) => items.map((i) => (i.id === item.id ? { ...i, checked: !item.checked, checkedBy } : i)),
      () => backend.setChecked(id, item.id, !item.checked),
    )
  }
  const remove = (item: ListItem) =>
    apply(
      (items) => items.filter((i) => i.id !== item.id),
      () => backend.removeListItem(id, item.id),
    )
  const removeMember = (userId: string) => {
    setFailed(undefined)
    backend.removeMember(id, userId).catch((e) => setFailed(errorText(e)))
  }

  return (
    <>
      <PageHeader title={list.title} back="">
        <button className="button primary" onClick={() => setOpen('add')}>
          Hinzufügen
        </button>
      </PageHeader>
      {(failed || error) && <div className="banner warn" role="alert">{failed ?? error}</div>}
      {done && <div className="banner ok">Alles eingepackt. Gute Reise!</div>}

      <section className="card summary">
        <div className="summary-line">
          <div>
            <span className="hero-number">{percent(packed, total)} %</span>
            <span className="muted small">
              {packed} von {total} eingepackt
            </span>
          </div>
          <Segmented<'all' | 'open'>
            label="Anzeige"
            options={[
              ['all', 'Alle'],
              ['open', 'Offen'],
            ]}
            value={view}
            onChange={setView}
          />
        </div>
        <Progress packed={packed} total={total} />
      </section>

      {total === 0 && <Empty>Noch nichts auf der Liste. Über „Hinzufügen“ kommt der erste Gegenstand dazu.</Empty>}
      {view === 'open' && done && <Empty>Nichts mehr offen.</Empty>}

      <div className="columns">
        {groupByCategory(list.items).map(([category, items]) => {
          const visible = view === 'open' ? items.filter((i) => !i.checked) : items
          if (visible.length === 0) return null
          const left = items.filter((i) => !i.checked).length
          return (
            <Card
              key={category}
              title={category}
              aside={<span className={`tag${left ? '' : ' ok'}`}>{left ? `${left} offen` : 'fertig'}</span>}
            >
              <ul className="list checks">
                {visible.map((item) => (
                  <li key={item.id} className={`check${item.checked ? ' done' : ''}`}>
                    <label>
                      <input type="checkbox" checked={item.checked} onChange={() => toggle(item)} />
                      <span>{item.name}</span>
                      {shared && (item.perPerson || item.checked) && (
                        <small className={`small${item.checked ? '' : ' muted'}`}>
                          {item.perPerson ? `jeder · ${item.checkedBy.length}/${people}` : item.checkedBy[0]}
                        </small>
                      )}
                    </label>
                    {editing && (
                      <AskButton label={`${item.name} entfernen`} question="Entfernen?" onConfirm={() => remove(item)} />
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          )
        })}
      </div>

      <Card
        title="Gemeinsam packen"
        aside={
          <button className="button small" onClick={() => setOpen('share')}>
            Teilen
          </button>
        }
      >
        <ul className="list">
          {list.members.map((m) => (
            <li key={m.id} className="list-row">
              <Icon name="user" />
              <span className="list-main">
                <span className="name">{m.id === user.id ? `${m.name} (du)` : m.name}</span>
                {shared && list.ownTotal > 0 && (
                  <span className="muted small">
                    eigene Sachen · {m.ownPacked} von {list.ownTotal} eingepackt
                  </span>
                )}
              </span>
              {m.isOwner && <span className="tag">hat die Liste erstellt</span>}
              {isOwner && !m.isOwner && (
                <AskButton label={`${m.name} entfernen`} question="Entfernen?" onConfirm={() => removeMember(m.id)} />
              )}
            </li>
          ))}
        </ul>
        <div className="form-actions">
          <button className="button" onClick={() => go(`liste/${id}/aufteilen`)}>
            Wer bringt was mit?
          </button>
        </div>
      </Card>

      <Card title="Diese Liste">
        <div className="form-actions">
          <button className="button" onClick={() => setOpen('rename')}>
            Umbenennen
          </button>
          <button className="button" aria-pressed={editing} onClick={() => setEditing(!editing)}>
            {editing ? 'Entfernen beenden' : 'Gegenstände entfernen'}
          </button>
          <button className="button" onClick={() => setOpen('reset')} disabled={untouched}>
            Neu beginnen
          </button>
          <button className="button danger" onClick={() => setOpen('delete')}>
            {isOwner ? 'Liste löschen' : 'Liste verlassen'}
          </button>
        </div>
      </Card>

      {open === 'add' && <AddItem list={list} onClose={close} />}
      {open === 'share' && <Share list={list} onClose={close} />}
      {open === 'rename' && <Rename list={list} onClose={close} />}
      {open === 'reset' && (
        <ConfirmDialog
          title="Neu beginnen?"
          text={`Alle Haken werden entfernt${shared ? ', auch die der anderen' : ''}. Die Gegenstände bleiben.`}
          action="Haken entfernen"
          onClose={close}
          onConfirm={async () => {
            await backend.resetList(id)
            close()
            notify('Haken entfernt.')
          }}
        />
      )}
      {open === 'delete' && (
        <ConfirmDialog
          title={isOwner ? 'Liste löschen?' : 'Liste verlassen?'}
          text={
            isOwner
              ? `„${list.title}“ wird endgültig gelöscht${shared ? ', auch für alle anderen' : ''}. Deine Vorlagen bleiben.`
              : 'Du brauchst danach wieder einen Link, um sie zu öffnen.'
          }
          action={isOwner ? 'Liste löschen' : 'Liste verlassen'}
          busyText={isOwner ? 'Löscht …' : 'Verlässt …'}
          onClose={close}
          onConfirm={async () => {
            await (isOwner ? backend.deleteList(id) : backend.removeMember(id, user.id))
            replace('')
            notify(isOwner ? 'Packliste gelöscht.' : 'Packliste verlassen.')
          }}
        />
      )}
    </>
  )
}

function AddItem({ list, onClose }: { list: PackList; onClose(): void }) {
  const [name, setName] = useState('')
  const [category, setCategory] = useState(CATEGORIES[0])
  const [perPerson, setPerPerson] = useState(false)
  return (
    <Dialog guard title="Gegenstand hinzufügen" onClose={onClose}>
      <Form
        submit="Hinzufügen"
        busyText="Fügt hinzu …"
        onSubmit={async () => {
          await backend.addListItem(list.id, { name: name.trim(), category: category.trim(), perPerson })
          onClose()
          notify(`„${name.trim()}“ hinzugefügt.`)
        }}
      >
        <Field label="Gegenstand" hint="Kommt nur auf diese Liste, nicht in die Vorlage.">
          <input
            className="input"
            autoFocus
            required
            pattern=".*\S.*"
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <CategoryField value={category} known={list.items.map((i) => i.category)} onChange={setCategory} />
        {list.members.length > 1 && (
          <WhoBringsField
            value={perPerson}
            hint="Bei „Jeder selbst“ hakt jeder nur für sich ab."
            onChange={setPerPerson}
          />
        )}
      </Form>
    </Dialog>
  )
}

function Rename({ list, onClose }: { list: PackList; onClose(): void }) {
  const [title, setTitle] = useState(list.title)
  return (
    <Dialog guard title="Umbenennen" onClose={onClose}>
      <Form
        submit="Speichern"
        onSubmit={async () => {
          await backend.renameList(list.id, title)
          onClose()
          notify('Gespeichert.')
        }}
      >
        <Field label="Anlass">
          <input
            className="input"
            autoFocus
            required
            pattern=".*\S.*"
            maxLength={80}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>
      </Form>
    </Dialog>
  )
}

function Share({ list, onClose }: { list: PackList; onClose(): void }) {
  const { data: token, error } = useData(() => backend.getShareToken(list.id), [list.id])
  return (
    <Dialog title="Packliste teilen" onClose={onClose}>
      <p>Wer ein Konto hat und diesen Link öffnet, kann die Liste sehen und mit abhaken.</p>
      <p>
        {list.ownTotal > 0
          ? `${countItems(list.ownTotal)} bringt jeder selbst mit, dort hakt jeder nur für sich ab. Der Rest gilt für alle.`
          : 'Bisher gilt jeder Haken für alle. Du kannst markieren, was jeder selbst mitbringen muss.'}
      </p>
      {token ? (
        <ShareLink url={linkTo(`beitreten/${token}`)} text={`Packliste „${list.title}“`} />
      ) : error ? (
        <ErrorState>{error}</ErrorState>
      ) : (
        <Loading />
      )}
      <DialogDone>
        <button className="button" onClick={() => go(`liste/${list.id}/aufteilen`)}>
          Wer bringt was mit?
        </button>
      </DialogDone>
    </Dialog>
  )
}
