import { useState } from 'react'
import { backend } from '../backend'
import type { ListItem, PackList, User } from '../backend/types'
import { errorText, go, linkTo, useData } from '../hooks'
import { CATEGORIES, groupByCategory, percent } from '../lib'
import { CategoryField, ConfirmDialog, Dialog, Field, Form, Notice, Progress, ShareLink } from '../ui'

type Open = 'add' | 'share' | 'rename' | 'reset' | 'delete' | null

export function ListPage({ id, user }: { id: string; user: User }) {
  const { data: list, setData, error, reload } = useData(() => backend.getList(id), [id], true)
  const [open, setOpen] = useState<Open>(null)
  const [onlyOpen, setOnlyOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [failed, setFailed] = useState<string>()

  if (error && !list)
    return (
      <>
        <Notice>{error}</Notice>
        <button onClick={() => go('')}>Zu meinen Packlisten</button>
      </>
    )
  if (!list) return null

  const packed = list.items.filter((i) => i.checked).length
  const total = list.items.length
  const isOwner = list.members.some((m) => m.isOwner && m.id === user.id)
  const shared = list.members.length > 1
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

  const toggle = (item: ListItem) =>
    apply(
      (items) =>
        items.map((i) => (i.id === item.id ? { ...i, checked: !item.checked, checkedBy: user.name } : i)),
      () => backend.setChecked(id, item.id, !item.checked),
    )
  const remove = (item: ListItem) =>
    apply(
      (items) => items.filter((i) => i.id !== item.id),
      () => backend.removeListItem(id, item.id),
    )

  return (
    <>
      <header className="page-head">
        <h1>{list.title}</h1>
        <button onClick={() => setOpen('share')}>{shared ? `Geteilt (${list.members.length})` : 'Teilen'}</button>
      </header>

      <div className="status">
        <div className="status-line">
          <strong>{percent(packed, total)} %</strong>
          <span>
            {packed} von {total} eingepackt
          </span>
          <label className="switch">
            <input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} />
            Nur Offenes
          </label>
        </div>
        <Progress packed={packed} total={total} />
      </div>

      {(failed || error) && <Notice>{failed ?? error}</Notice>}
      {total > 0 && packed === total && <p className="finished">Alles eingepackt. Gute Reise!</p>}
      {total === 0 && <p className="empty">Die Liste ist leer. Füge den ersten Gegenstand hinzu.</p>}

      <div className="categories">
        {groupByCategory(list.items).map(([category, items]) => {
          const visible = onlyOpen ? items.filter((i) => !i.checked) : items
          if (visible.length === 0) return null
          const left = items.filter((i) => !i.checked).length
          return (
            <section key={category}>
              <h2>
                {category} <span>{left === 0 ? 'fertig' : `${left} offen`}</span>
              </h2>
              <ul>
                {visible.map((item) => (
                  <li key={item.id} className="item">
                    <label>
                      <input type="checkbox" checked={item.checked} onChange={() => toggle(item)} />
                      <span>{item.name}</span>
                      {shared && item.checked && item.checkedBy && <small>{item.checkedBy}</small>}
                    </label>
                    {editing && (
                      <button className="quiet" aria-label={`${item.name} entfernen`} onClick={() => remove(item)}>
                        Entfernen
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>

      <div className="actions">
        <button className="primary" onClick={() => setOpen('add')}>
          Gegenstand hinzufügen
        </button>
        <button onClick={() => setEditing(!editing)}>{editing ? 'Fertig' : 'Gegenstände entfernen'}</button>
        <button onClick={() => setOpen('rename')}>Umbenennen</button>
        <button onClick={() => setOpen('reset')} disabled={packed === 0}>
          Alle Haken entfernen
        </button>
        <button className="danger" onClick={() => setOpen('delete')}>
          {isOwner ? 'Liste löschen' : 'Liste verlassen'}
        </button>
      </div>

      {open === 'add' && <AddItem list={list} onClose={close} />}
      {open === 'share' && <Share list={list} isOwner={isOwner} onClose={close} />}
      {open === 'rename' && <Rename list={list} onClose={close} />}
      {open === 'reset' && (
        <ConfirmDialog
          title="Alle Haken entfernen?"
          text={`Die Liste startet wieder bei 0 %${shared ? ', für alle, mit denen du sie teilst' : ''}.`}
          action="Haken entfernen"
          onClose={close}
          onConfirm={async () => {
            await backend.resetList(id)
            close()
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
          onClose={close}
          onConfirm={async () => {
            await (isOwner ? backend.deleteList(id) : backend.removeMember(id, user.id))
            go('')
          }}
        />
      )}
    </>
  )
}

function AddItem({ list, onClose }: { list: PackList; onClose(): void }) {
  const [name, setName] = useState('')
  const [category, setCategory] = useState(CATEGORIES[0])
  return (
    <Dialog title="Gegenstand hinzufügen" onClose={onClose}>
      <Form
        submit="Hinzufügen"
        onSubmit={async () => {
          await backend.addListItem(list.id, { name: name.trim(), category: category.trim() })
          onClose()
        }}
      >
        <Field label="Gegenstand" hint="Kommt nur auf diese Liste, nicht in die Vorlage.">
          <input autoFocus required pattern=".*\S.*" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <CategoryField value={category} known={list.items.map((i) => i.category)} onChange={setCategory} />
      </Form>
    </Dialog>
  )
}

function Rename({ list, onClose }: { list: PackList; onClose(): void }) {
  const [title, setTitle] = useState(list.title)
  return (
    <Dialog title="Umbenennen" onClose={onClose}>
      <Form
        submit="Speichern"
        onSubmit={async () => {
          await backend.renameList(list.id, title)
          onClose()
        }}
      >
        <Field label="Anlass">
          <input autoFocus required pattern=".*\S.*" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
      </Form>
    </Dialog>
  )
}

function Share({ list, isOwner, onClose }: { list: PackList; isOwner: boolean; onClose(): void }) {
  // Neu laden, wenn sich die Mitglieder ändern: Beim Entfernen wird der Link ersetzt.
  const { data: token, error } = useData(() => backend.getShareToken(list.id), [list.id, list.members.length])
  const [failed, setFailed] = useState<string>()
  return (
    <Dialog title="Gemeinsam packen" onClose={onClose}>
      <p>Wer ein Konto hat und diesen Link öffnet, kann die Liste sehen und mit abhaken.</p>
      {token && <ShareLink url={linkTo(`beitreten/${token}`)} text={`Packliste „${list.title}“`} />}
      <ul className="people">
        {list.members.map((m) => (
          <li key={m.id}>
            <span>{m.name}</span>
            {m.isOwner ? (
              <small>hat die Liste erstellt</small>
            ) : (
              isOwner && (
                <button
                  className="quiet"
                  onClick={() => backend.removeMember(list.id, m.id).catch((e) => setFailed(errorText(e)))}
                >
                  Entfernen
                </button>
              )
            )}
          </li>
        ))}
      </ul>
      {(failed || error) && <Notice>{failed ?? error}</Notice>}
    </Dialog>
  )
}
