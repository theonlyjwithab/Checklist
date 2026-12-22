import { useState } from 'react'
import { backend } from '../backend'
import { go } from '../hooks'
import { Field, Form, PasswordFields } from '../ui'

type Mode = 'signIn' | 'signUp' | 'reset'

const TITLES: Record<Mode, string> = {
  signIn: 'Packliste',
  signUp: 'Konto anlegen',
  reset: 'Neues Passwort',
}

/** Schranke vor der App: Ohne Anmeldung gibt es nur diese Seite. */
export function Auth({ mode, code, joining }: { mode: Mode; code: string; joining: boolean }) {
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')

  async function submit() {
    if (mode === 'signIn') return backend.signIn(name, password)
    if (mode === 'signUp') await backend.signUp({ code, name, password })
    else await backend.resetPassword({ code, password })
    go('')
  }

  return (
    <main className="auth">
      <img src="./icon.svg" alt="" width="64" height="64" />
      <h1>{TITLES[mode]}</h1>
      {joining && <p>Melde dich an, um die geteilte Packliste zu öffnen.</p>}
      <Form submit={mode === 'signIn' ? 'Anmelden' : mode === 'signUp' ? 'Konto anlegen' : 'Passwort speichern'} onSubmit={submit}>
        {mode !== 'reset' && (
          <Field label="Name" hint={mode === 'signUp' ? 'Damit meldest du dich an, und alle sehen ihn, mit denen du packst.' : undefined}>
            <input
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
      {mode === 'signIn' ? (
        <small>
          Noch kein Konto oder Passwort vergessen? Bitte den Admin um einen Link.
        </small>
      ) : (
        <button className="quiet" onClick={() => go('')}>
          Zur Anmeldung
        </button>
      )}
    </main>
  )
}
