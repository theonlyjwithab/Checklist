import { useState } from 'react'
import { backend } from '../backend'
import type { User } from '../backend/types'
import { errorText, useData } from '../hooks'
import { formatDate } from '../lib'
import { notify } from '../notice'
import { getTheme, setTheme, type Theme } from '../theme'
import { Card, Dialog, ErrorState, Field, Form, Icon, Loading, PageHeader, PasswordFields, Segmented } from '../ui'

export function Account({ user }: { user: User }) {
  const { data: sessions, error, reload } = useData(() => backend.getSessions(), [])
  const [theme, chooseTheme] = useState(getTheme)
  const [open, setOpen] = useState<'password' | 'delete' | null>(null)
  const [failed, setFailed] = useState<string>()

  async function run(action: Promise<unknown>, done?: string) {
    setFailed(undefined)
    try {
      await action
      if (done) {
        notify(done)
        await reload()
      }
    } catch (e) {
      setFailed(errorText(e))
    }
  }

  return (
    <>
      <PageHeader title="Ich" />
      {failed && <div className="banner warn" role="alert">{failed}</div>}

      <Card title={user.name} aside={<span className="tag">{user.role === 'admin' ? 'Admin' : 'Benutzer'}</span>}>
        <div className="form-actions">
          <button className="button" onClick={() => setOpen('password')}>
            Passwort ändern
          </button>
          <button className="button" onClick={() => run(backend.signOut())}>
            Abmelden
          </button>
        </div>
      </Card>

      {user.role === 'admin' && (
        <Card title="Admin">
          <ul className="list">
            <li>
              <a className="list-row" href="#/verwaltung">
                <Icon name="people" />
                <span className="list-main">
                  <span className="name">Verwaltung</span>
                  <span className="muted small">Einladungen · Konten · Protokoll</span>
                </span>
                <span className="muted" aria-hidden="true">
                  ›
                </span>
              </a>
            </li>
          </ul>
        </Card>
      )}

      <Card title="Design">
        <Segmented<Theme>
          label="Design"
          options={[
            ['auto', 'Automatisch'],
            ['light', 'Hell'],
            ['dark', 'Dunkel'],
          ]}
          value={theme}
          onChange={(next) => {
            setTheme(next)
            chooseTheme(next)
          }}
        />
      </Card>

      <Card title="Angemeldete Geräte">
        {!sessions && (error ? <ErrorState>{error}</ErrorState> : <Loading />)}
        <ul className="list">
          {sessions?.map((s) => (
            <li key={s.id} className="list-row">
              <Icon name="device" />
              <span className="list-main">
                <span className="name">{s.device}</span>
                <span className="muted small">angemeldet seit {formatDate(s.createdAt)}</span>
              </span>
              {s.current && <span className="tag">dieses Gerät</span>}
            </li>
          ))}
        </ul>
        {sessions && sessions.length > 1 && (
          <div className="form-actions">
            <button className="button" onClick={() => run(backend.signOutOthers(), 'Alle anderen Geräte abgemeldet.')}>
              Alle anderen abmelden
            </button>
          </div>
        )}
      </Card>

      <Card title="Konto löschen">
        <div className="form-actions">
          <button className="button danger" onClick={() => setOpen('delete')}>
            Konto löschen
          </button>
        </div>
      </Card>

      {open === 'password' && (
        <ChangePassword
          name={user.name}
          onClose={() => setOpen(null)}
          onDone={() => {
            setOpen(null)
            notify('Passwort geändert. Alle anderen Geräte sind abgemeldet.')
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
    <Dialog guard title="Passwort ändern" onClose={onClose}>
      <Form
        submit="Speichern"
        onSubmit={async () => {
          await backend.changePassword(old, next)
          onDone()
        }}
      >
        {/* Damit Passwortmanager das richtige Konto aktualisieren. */}
        <input hidden readOnly autoComplete="username" value={name} />
        <Field label="Bisheriges Passwort">
          <input
            className="input"
            autoFocus
            required
            type="password"
            autoComplete="current-password"
            value={old}
            onChange={(e) => setOld(e.target.value)}
          />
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
        Deine Vorlagen und alle Packlisten, die du erstellt hast, werden endgültig gelöscht, auch für die Personen, mit
        denen du sie teilst.
      </p>
      <Form danger submit="Endgültig löschen" busyText="Löscht …" onSubmit={() => backend.deleteAccount(password)}>
        <Field label="Passwort zur Bestätigung">
          <input
            className="input"
            autoFocus
            required
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
      </Form>
    </Dialog>
  )
}
