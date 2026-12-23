import { type ReactNode, useState } from 'react'
import { backend } from '../backend'
import { replace } from '../navigation'
import { Field, Form, PasswordFields } from '../ui'

type Mode = 'signIn' | 'signUp' | 'reset'

const TEXTS: Record<Mode, { title: string; submit: string; busy: string }> = {
  signIn: { title: 'Anmelden', submit: 'Anmelden', busy: 'Meldet an …' },
  signUp: { title: 'Konto anlegen', submit: 'Konto anlegen', busy: 'Legt an …' },
  reset: { title: 'Neues Passwort', submit: 'Passwort speichern', busy: 'Speichert …' },
}

/** Schranke vor der App: Ohne Anmeldung gibt es nur diese Seite. */
export function Auth({ mode, code, joining, top }: { mode: Mode; code: string; joining: boolean; top?: ReactNode }) {
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const { title, submit, busy } = TEXTS[mode]

  async function send() {
    if (mode === 'signIn') return backend.signIn(name, password)
    if (mode === 'signUp') await backend.signUp({ code, name, password })
    else await backend.resetPassword({ code, password })
    replace('')
  }

  return (
    <main className="auth">
      {top}
      <img src="./icon.svg" alt="" width="64" height="64" />
      <h1>Packliste</h1>
      {joining && <div className="banner info">Melde dich an, um die geteilte Packliste zu öffnen.</div>}
      <section className="card">
        <header className="card-header">
          <h2>{title}</h2>
        </header>
        <Form submit={submit} busyText={busy} onSubmit={send}>
          {mode !== 'reset' && (
            <Field
              label="Name"
              hint={mode === 'signUp' ? 'Damit meldest du dich an, und alle sehen ihn, mit denen du packst.' : undefined}
            >
              <input
                className="input"
                required
                minLength={mode === 'signUp' ? 2 : undefined}
                maxLength={30}
                autoComplete="username"
                autoCapitalize="words"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
          )}
          {mode === 'signIn' ? (
            <Field label="Passwort">
              <input
                className="input"
                required
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
          ) : (
            <PasswordFields value={password} onChange={setPassword} />
          )}
        </Form>
      </section>
      {mode === 'signIn' ? (
        <div className="muted small">Noch kein Konto oder Passwort vergessen? Bitte den Admin um einen Link.</div>
      ) : (
        <a href="#/">Zur Anmeldung</a>
      )}
    </main>
  )
}
