import { useState } from 'react'
import { backend } from '../backend'
import type { Account, User } from '../backend/types'
import { errorText, linkTo, useData } from '../hooks'
import { formatDate } from '../lib'
import { Dialog, Field, Form, Notice, ShareLink } from '../ui'

type Open = { kind: 'new' } | { kind: 'link'; title: string; text: string; url: string } | { kind: 'account'; account: Account }

export function Admin({ user }: { user: User }) {
  const { data, error, reload } = useData(
    () => Promise.all([backend.getInvites(), backend.getAccounts(), backend.getAudit()]),
    [],
  )
  const [open, setOpen] = useState<Open | null>(null)
  const [note, setNote] = useState('')
  const [failed, setFailed] = useState<string>()
  const [invites, accounts, audit] = data ?? []
  const close = () => setOpen(null)

  return (
    <>
      <header className="page-head">
        <h1>Verwaltung</h1>
        <button
          className="primary"
          onClick={() => {
            setNote('')
            setOpen({ kind: 'new' })
          }}
        >
          Person einladen
        </button>
      </header>
      {(failed || error) && <Notice>{failed ?? error}</Notice>}

      <section className="block">
        <h2>Konten</h2>
        <ul className="people">
          {accounts?.map((a) => (
            <li key={a.id}>
              <span>
                {a.name}
                <small>
                  {a.status === 'disabled' ? 'Gesperrt' : a.role === 'admin' ? 'Admin' : 'Benutzer'}, seit{' '}
                  {formatDate(a.createdAt)}
                </small>
              </span>
              {a.id !== user.id && (
                <button className="quiet" aria-label={`${a.name} verwalten`} onClick={() => setOpen({ kind: 'account', account: a })}>
                  Verwalten
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      {invites && invites.length > 0 && (
        <section className="block">
          <h2>Offene Einladungen</h2>
          <ul className="people">
            {invites.map((i) => (
              <li key={i.id}>
                <span>
                  {i.note}
                  <small>gültig bis {formatDate(i.expiresAt)}</small>
                </span>
                <button
                  className="quiet danger"
                  aria-label={`Einladung für ${i.note} zurückziehen`}
                  onClick={() => backend.deleteInvite(i.id).then(reload, (e) => setFailed(errorText(e)))}
                >
                  Zurückziehen
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="block">
        <h2>Protokoll</h2>
        <ul className="people">
          {audit?.map((a) => (
            <li key={a.id}>
              <span>
                {a.action}: {a.target}
                <small>
                  {a.actor}, {formatDate(a.at)}
                </small>
              </span>
            </li>
          ))}
        </ul>
      </section>

      {open?.kind === 'new' && (
        <Dialog title="Person einladen" onClose={close}>
          <Form
            submit="Link erstellen"
            onSubmit={async () => {
              const code = await backend.createInvite(note)
              setOpen({
                kind: 'link',
                title: `Einladung für ${note.trim()}`,
                text: 'Einladung zur Packliste',
                url: linkTo(`registrieren/${code}`),
              })
              void reload()
            }}
          >
            <Field label="Für wen?" hint="Der Link gilt 7 Tage und für ein Konto.">
              <input autoFocus required pattern=".*\S.*" maxLength={40} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </Form>
        </Dialog>
      )}
      {open?.kind === 'link' && (
        <Dialog title={open.title} onClose={close}>
          <p>Verschicke den Link jetzt. Aus Sicherheitsgründen wird er nur dieses eine Mal angezeigt.</p>
          <ShareLink url={open.url} text={open.text} />
        </Dialog>
      )}
      {open?.kind === 'account' && (
        <ManageAccount
          account={open.account}
          onClose={close}
          onChanged={() => {
            close()
            void reload()
          }}
          onResetLink={(code) => {
            setOpen({
              kind: 'link',
              title: `Neues Passwort für ${open.account.name}`,
              text: 'Neues Passwort für die Packliste',
              url: linkTo(`passwort/${code}`),
            })
            void reload()
          }}
        />
      )}
    </>
  )
}

function ManageAccount({
  account,
  onClose,
  onChanged,
  onResetLink,
}: {
  account: Account
  onClose(): void
  onChanged(): void
  onResetLink(code: string): void
}) {
  const [failed, setFailed] = useState<string>()
  const run = (action: Promise<void>) => action.then(onChanged, (e) => setFailed(errorText(e)))
  const disabled = account.status === 'disabled'
  const admin = account.role === 'admin'
  return (
    <Dialog title={account.name} onClose={onClose}>
      {!disabled && (
        <div className="choice">
          <p>Passwort vergessen? Der Link gilt 24 Stunden und nur einmal.</p>
          <button
            onClick={() => backend.createReset(account.id).then(onResetLink, (e) => setFailed(errorText(e)))}
          >
            Passwort-Link erstellen
          </button>
        </div>
      )}
      <div className="choice">
        <p>{admin ? 'Darf Personen einladen und Konten verwalten.' : 'Admins dürfen Personen einladen und Konten verwalten.'}</p>
        <button onClick={() => run(backend.changeAccount(account.id, { role: admin ? 'user' : 'admin' }))}>
          {admin ? 'Admin entziehen' : 'Zum Admin machen'}
        </button>
      </div>
      <div className="choice">
        <p>{disabled ? 'Kann sich nicht anmelden. Die Daten sind noch da.' : 'Sperren meldet alle Geräte sofort ab. Die Daten bleiben erhalten.'}</p>
        <button
          className={disabled ? '' : 'danger'}
          onClick={() => run(backend.changeAccount(account.id, { status: disabled ? 'active' : 'disabled' }))}
        >
          {disabled ? 'Entsperren' : 'Konto sperren'}
        </button>
      </div>
      {failed && <Notice>{failed}</Notice>}
    </Dialog>
  )
}
