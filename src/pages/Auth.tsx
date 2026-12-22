import { useState } from 'react'
import { backend } from '../backend'
import { go } from '../hooks'
import { Field, Form } from '../ui'

export function Auth({ inviteCode, joining }: { inviteCode?: string; joining: boolean }) {
  const [signUp, setSignUp] = useState(inviteCode !== undefined)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState(inviteCode ?? '')

  async function submit() {
    if (signUp) await backend.signUp({ name, email, password, inviteCode: code })
    else await backend.signIn(email, password)
    if (inviteCode !== undefined) go('')
  }

  return (
    <main className="auth">
      <img src="./icon.svg" alt="" width="64" height="64" />
      <h1>{signUp ? 'Konto anlegen' : 'Packliste'}</h1>
      {joining && <p>Melde dich an, um die geteilte Packliste zu öffnen.</p>}
      <Form key={String(signUp)} submit={signUp ? 'Konto anlegen' : 'Anmelden'} onSubmit={submit}>
        {signUp && (
          <Field label="Name" hint="Sehen alle, mit denen du eine Liste teilst.">
            <input required maxLength={40} autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
        )}
        <Field label="E-Mail">
          <input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Passwort" hint={signUp ? 'Mindestens 8 Zeichen.' : undefined}>
          <input
            required
            type="password"
            minLength={signUp ? 8 : undefined}
            autoComplete={signUp ? 'new-password' : 'current-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        {signUp && !inviteCode && (
          <Field label="Einladungscode" hint="Steht in dem Einladungslink, den du bekommen hast.">
            <input autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} />
          </Field>
        )}
      </Form>
      <button className="quiet" onClick={() => setSignUp(!signUp)}>
        {signUp ? 'Ich habe schon ein Konto' : 'Ich wurde eingeladen und brauche ein Konto'}
      </button>
    </main>
  )
}
