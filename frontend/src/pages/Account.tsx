import { useState } from 'react'
import { backend } from '../backend'
import type { User } from '../backend/types'
import { errorText, useData } from '../hooks'
import { formatDate } from '../lib'
import { Dialog, Field, Form, Notice, PasswordFields } from '../ui'

export function Account({ user }: { user: User }) {
  const { data: sessions, error, reload } = useData(() => backend.getSessions(), [])
  const [open, setOpen] = useState<'password' | 'delete' | null>(null)
  const [failed, setFailed] = useState<string>()
  const [done, setDone] = useState<string>()

  async function run(action: Promise<unknown>) {
    setFailed(undefined)
    try {
      await action
      await reload()
    } catch (e) {
      setFailed(errorText(e))
    }
  }

  return (
    <>
      <header className="page-head">
        <h1>{user.name}</h1>
        <button onClick={() => run(backend.signOut())}>Abmelden</button>
      </header>
      {(failed || error) && <Notice>{failed ?? error}</Notice>}
      {done && <p role="status" className="lead">{done}</p>}

      {user.role === 'admin' && (
        <ul className="rows spaced">
          <li>
            <a href="#/verwaltung">
              <span>Verwaltung</span>
              <small>Einladungen und Konten</small>
            </a>
          </li>
        </ul>
      )}

      <section className="block">
        <h2>Angemeldete Geräte</h2>
        <ul className="people">
          {sessions?.map((s) => (
            <li key={s.id}>
              <span>
                {s.device}
                <small>{s.current ? 'dieses Gerät' : `seit ${formatDate(s.createdAt)}`}</small>
              </span>
            </li>
          ))}
        </ul>
        {sessions && sessions.length > 1 && (
          <button onClick={() => run(backend.signOutOthers())}>Alle anderen abmelden</button>
        )}
      </section>

      <div className="actions">
        <button onClick={() => setOpen('password')}>Passwort ändern</button>
        <button className="danger" onClick={() => setOpen('delete')}>
          Konto löschen
        </button>
      </div>

      {open === 'password' && (
        <ChangePassword
          name={user.name}
          onClose={() => setOpen(null)}
          onDone={() => {
            setOpen(null)
            setDone('Passwort geändert. Alle anderen Geräte sind abgemeldet.')
            void reload()
          }}
        />
      )}
      {open === 'delete' && <DeleteAccount onClose={() => setOpen(null)} />}
    </>
  )
}

function ChangePassword({ name, onClose, onDone }: { name: string; onClose(): void; onDone(): void }) {
  const [old, setOld] = useState('')
  const [next, setNext] = useState('')
  return (
    <Dialog title="Passwort ändern" onClose={onClose}>
      <Form
        submit="Passwort ändern"
        onSubmit={async () => {
          await backend.changePassword(old, next)
          onDone()
        }}
      >
        {/* Damit Passwortmanager das richtige Konto aktualisieren. */}
        <input hidden readOnly autoComplete="username" value={name} />
        <Field label="Bisheriges Passwort">
          <input autoFocus required type="password" autoComplete="current-password" value={old} onChange={(e) => setOld(e.target.value)} />
        </Field>
        <PasswordFields value={next} onChange={setNext} />
      </Form>
    </Dialog>
  )
}

function DeleteAccount({ onClose }: { onClose(): void }) {
  const [password, setPassword] = useState('')
  return (
    <Dialog title="Konto löschen?" onClose={onClose}>
      <p>
        Deine Vorlagen und alle Packlisten, die du erstellt hast, werden endgültig gelöscht, auch für die Personen,
        mit denen du sie teilst.
      </p>
      <Form submit="Konto endgültig löschen" onSubmit={() => backend.deleteAccount(password)}>
        <Field label="Passwort zur Bestätigung">
          <input autoFocus required type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
      </Form>
    </Dialog>
  )
}
