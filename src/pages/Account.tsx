import { useState } from 'react'
import { backend } from '../backend'
import type { Invite, User } from '../backend/types'
import { errorText, linkTo, useData } from '../hooks'
import { formatDate } from '../lib'
import { Dialog, Field, Form, Notice, ShareLink } from '../ui'

export function Account({ user }: { user: User }) {
  return (
    <>
      <header className="page-head">
        <h1>Konto</h1>
        <button onClick={() => backend.signOut()}>Abmelden</button>
      </header>
      <p className="lead">
        {user.name}, {user.email}
      </p>
      {user.isAdmin && <Invites />}
    </>
  )
}

function Invites() {
  const { data: invites, error, reload } = useData(() => backend.getInvites(), [])
  const [open, setOpen] = useState<Invite | 'new' | null>(null)
  const [note, setNote] = useState('')
  const [failed, setFailed] = useState<string>()
  return (
    <section>
      <header className="page-head">
        <h2>Einladungen</h2>
        <button
          className="primary"
          onClick={() => {
            setNote('')
            setOpen('new')
          }}
        >
          Person einladen
        </button>
      </header>
      <p className="lead">Ein Konto anlegen kann nur, wer von dir einen Link bekommt. Jeder Link gilt für eine Person.</p>
      {(failed || error) && <Notice>{failed ?? error}</Notice>}
      <ul className="people">
        {invites?.map((i) => (
          <li key={i.code}>
            <span>
              {i.usedBy ?? (i.note || 'Ohne Namen')}
              <small>{i.usedBy ? 'hat ein Konto' : `offen seit ${formatDate(i.createdAt)}`}</small>
            </span>
            {!i.usedBy && (
              <>
                <button className="quiet" onClick={() => setOpen(i)}>
                  Link zeigen
                </button>
                <button
                  className="quiet danger"
                  onClick={() =>
                    backend.deleteInvite(i.code).then(reload, (e) => setFailed(errorText(e)))
                  }
                >
                  Zurückziehen
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      {open && (
        <Dialog title="Person einladen" onClose={() => setOpen(null)}>
          {open === 'new' ? (
            <Form
              submit="Link erstellen"
              onSubmit={async () => {
                setOpen(await backend.createInvite(note))
                void reload()
              }}
            >
              <Field label="Für wen?" hint="Nur für dich, damit du offene Einladungen erkennst.">
                <input autoFocus required pattern=".*\S.*" maxLength={40} value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
            </Form>
          ) : (
            <>
              <p>Schicke diesen Link an {open.note || 'die Person'}, um ein Konto anzulegen.</p>
              <ShareLink url={linkTo(`registrieren/${open.code}`)} text="Einladung zur Packliste" />
            </>
          )}
        </Dialog>
      )}
    </section>
  )
}
