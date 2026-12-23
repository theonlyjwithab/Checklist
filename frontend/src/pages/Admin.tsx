import { useState } from 'react'
import { backend } from '../backend'
import type { Account, User } from '../backend/types'
import { errorText, useData } from '../hooks'
import { formatDate } from '../lib'
import { linkTo } from '../navigation'
import { notify } from '../notice'
import { AskButton, Card, Dialog, DialogDone, ErrorState, Field, Form, Icon, Loading, PageHeader, ShareLink } from '../ui'

type Open =
  | { kind: 'new' }
  | { kind: 'link'; title: string; text: string; url: string }
  | { kind: 'account'; account: Account }

export function Admin({ user }: { user: User }) {
  const { data, error, reload } = useData(
    () => Promise.all([backend.getInvites(), backend.getAccounts(), backend.getAudit()]),
    [],
  )
  const [open, setOpen] = useState<Open | null>(null)
  const [failed, setFailed] = useState<string>()
  const close = () => setOpen(null)

  if (!data)
    return (
      <>
        <PageHeader title="Verwaltung" back="ich" />
        {error ? <ErrorState>{error}</ErrorState> : <Loading />}
      </>
    )
  const [invites, accounts, audit] = data

  return (
    <>
      <PageHeader title="Verwaltung" back="ich">
        <button className="button primary" onClick={() => setOpen({ kind: 'new' })}>
          Person einladen
        </button>
      </PageHeader>
      {(failed || error) && <div className="banner warn" role="alert">{failed ?? error}</div>}

      <Card title="Konten">
        <ul className="list">
          {accounts.map((a) => {
            const row = (
              <>
                <Icon name="user" />
                <span className="list-main">
                  <span className="name">{a.id === user.id ? `${a.name} (du)` : a.name}</span>
                  <span className="muted small">seit {formatDate(a.createdAt)}</span>
                </span>
                <span className="tag">
                  {a.status === 'disabled' ? 'gesperrt' : a.role === 'admin' ? 'Admin' : 'Benutzer'}
                </span>
              </>
            )
            return (
              <li key={a.id}>
                {a.id === user.id ? (
                  <div className="list-row">{row}</div>
                ) : (
                  <button className="list-row" onClick={() => setOpen({ kind: 'account', account: a })}>
                    {row}
                    <span className="muted" aria-hidden="true">
                      ›
                    </span>
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      </Card>

      {invites.length > 0 && (
        <Card title="Offene Einladungen">
          <ul className="list">
            {invites.map((i) => (
              <li key={i.id} className="list-row">
                <span className="list-main">
                  <span className="name">{i.note}</span>
                  <span className="muted small">gültig bis {formatDate(i.expiresAt)}</span>
                </span>
                <AskButton
                  label={`Einladung für ${i.note} zurückziehen`}
                  question="Zurückziehen?"
                  onConfirm={() => backend.deleteInvite(i.id).then(reload, (e) => setFailed(errorText(e)))}
                />
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="Protokoll">
        <ul className="list">
          {audit.map((a) => (
            <li key={a.id} className="list-row">
              <span className="list-main">
                <span>
                  {a.action}: {a.target}
                </span>
                <span className="muted small">
                  {formatDate(a.at)} · {a.actor}
                </span>
              </span>
            </li>
          ))}
        </ul>
        {audit.length === 0 && <div className="muted">Hier stehen Einladungen, Sperren und Änderungen an Konten.</div>}
      </Card>

      {open?.kind === 'new' && (
        <InvitePerson
          onClose={close}
          onCreated={(note, code) => {
            setOpen({
              kind: 'link',
              title: `Einladung für ${note}`,
              text: 'Einladung zur Packliste',
              url: linkTo(`registrieren/${code}`),
            })
            void reload()
          }}
        />
      )}
      {open?.kind === 'link' && (
        <Dialog key="link" title={open.title} onClose={close}>
          <p>Verschicke den Link jetzt. Aus Sicherheitsgründen wird er nur dieses eine Mal angezeigt.</p>
          <ShareLink url={open.url} text={open.text} />
          <DialogDone />
        </Dialog>
      )}
      {open?.kind === 'account' && (
        <ManageAccount
          account={open.account}
          onClose={close}
          onChanged={(message) => {
            close()
            notify(message)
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

function InvitePerson({ onClose, onCreated }: { onClose(): void; onCreated(note: string, code: string): void }) {
  const [note, setNote] = useState('')
  return (
    <Dialog title="Person einladen" onClose={onClose}>
      <Form
        submit="Link erstellen"
        busyText="Erstellt …"
        onSubmit={async () => onCreated(note.trim(), await backend.createInvite(note))}
      >
        <Field label="Für wen?" hint="Der Link gilt 7 Tage und für ein Konto.">
          <input
            className="input"
            autoFocus
            required
            pattern=".*\S.*"
            maxLength={40}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
      </Form>
    </Dialog>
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
  onChanged(message: string): void
  onResetLink(code: string): void
}) {
  const [failed, setFailed] = useState<string>()
  const fail = (e: unknown) => setFailed(errorText(e))
  const change = (input: Parameters<typeof backend.changeAccount>[1], message: string) =>
    backend.changeAccount(account.id, input).then(() => onChanged(message), fail)
  const disabled = account.status === 'disabled'
  const admin = account.role === 'admin'
  return (
    <Dialog title={account.name} onClose={onClose}>
      <ul className="list">
        {!disabled && (
          <li className="list-row">
            <span className="list-main">
              <span className="name">Passwort vergessen</span>
              <span className="muted small">Link gilt 24 Stunden · nur einmal</span>
            </span>
            <button className="button small" onClick={() => backend.createReset(account.id).then(onResetLink, fail)}>
              Link erstellen
            </button>
          </li>
        )}
        <li className="list-row">
          <span className="list-main">
            <span className="name">{admin ? 'Ist Admin' : 'Admin-Rechte'}</span>
            <span className="muted small">Personen einladen · Konten verwalten</span>
          </span>
          <button
            className="button small"
            onClick={() =>
              change({ role: admin ? 'user' : 'admin' }, `${account.name} ist jetzt ${admin ? 'Benutzer' : 'Admin'}.`)
            }
          >
            {admin ? 'Entziehen' : 'Geben'}
          </button>
        </li>
        <li className="list-row">
          <span className="list-main">
            <span className="name">{disabled ? 'Gesperrt' : 'Zugang'}</span>
            <span className="muted small">
              {disabled ? 'Kann sich nicht anmelden · Daten bleiben' : 'Sperren meldet alle Geräte ab · Daten bleiben'}
            </span>
          </span>
          <button
            className={`button small${disabled ? '' : ' danger'}`}
            onClick={() =>
              change(
                { status: disabled ? 'active' : 'disabled' },
                `${account.name} ist ${disabled ? 'entsperrt' : 'gesperrt'}.`,
              )
            }
          >
            {disabled ? 'Entsperren' : 'Sperren'}
          </button>
        </li>
      </ul>
      {failed && (
        <div className="form-error" role="alert">
          {failed}
        </div>
      )}
      <DialogDone />
    </Dialog>
  )
}
