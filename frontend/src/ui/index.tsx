import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { CATEGORIES } from '../lib'
import { errorText } from '../hooks'

export function Dialog({ title, onClose, children }: { title: string; onClose(): void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    if (!el.open) el.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onMouseDown={(e) => e.target === ref.current && onClose()}
    >
      <div className="dialog-body">
        <header>
          <h2>{title}</h2>
          <button type="button" className="quiet" onClick={onClose}>
            Schließen
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

/** Formular mit Sperre während des Absendens und Fehlermeldung am Knopf. */
export function Form({
  submit,
  onSubmit,
  disabled,
  children,
}: {
  submit: string
  onSubmit(): Promise<unknown>
  disabled?: boolean
  children: ReactNode
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  async function handle(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError(undefined)
    try {
      await onSubmit()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={handle}>
      {children}
      {error && <Notice>{error}</Notice>}
      <button className="primary" disabled={busy || disabled}>
        {submit}
      </button>
    </form>
  )
}

export const Notice = ({ children }: { children: ReactNode }) => (
  <p className="notice" role="alert">
    {children}
  </p>
)

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  )
}

export function CategoryField({
  value,
  known,
  onChange,
}: {
  value: string
  known: string[]
  onChange(v: string): void
}) {
  const [custom, setCustom] = useState(false)
  const options = [...new Set([...CATEGORIES, ...known])]
  return (
    <Field label="Kategorie">
      {custom ? (
        <input autoFocus required maxLength={40} value={value} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <select
          value={value}
          onChange={(e) => {
            if (e.target.value === '+') {
              setCustom(true)
              onChange('')
            } else onChange(e.target.value)
          }}
        >
          {options.map((c) => (
            <option key={c}>{c}</option>
          ))}
          <option value="+">Neue Kategorie …</option>
        </select>
      )}
    </Field>
  )
}

export function ConfirmDialog({
  title,
  text,
  action,
  onConfirm,
  onClose,
}: {
  title: string
  text: string
  action: string
  onConfirm(): Promise<unknown>
  onClose(): void
}) {
  return (
    <Dialog title={title} onClose={onClose}>
      <p>{text}</p>
      <Form submit={action} onSubmit={onConfirm}>
        {null}
      </Form>
    </Dialog>
  )
}

export function Progress({ packed, total }: { packed: number; total: number }) {
  return (
    <div
      className="progress"
      role="progressbar"
      aria-label="Eingepackt"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={packed}
    >
      <div style={{ transform: `scaleX(${total ? packed / total : 0})` }} />
    </div>
  )
}

/** Link über das Teilen-Menü des Geräts verschicken oder kopieren. */
export function ShareLink({ url, text }: { url: string; text: string }) {
  const [copied, setCopied] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      input.current?.select()
    }
  }
  return (
    <div className="share">
      <input ref={input} readOnly value={url} aria-label="Link" onFocus={(e) => e.target.select()} />
      <div className="row">
        {'share' in navigator && (
          <button
            type="button"
            className="primary"
            // Abbrechen im Teilen-Menü ist kein Fehler.
            onClick={() => navigator.share({ text, url }).catch(() => {})}
          >
            Link senden
          </button>
        )}
        <button type="button" onClick={copy}>
          {copied ? 'Kopiert' : 'Link kopieren'}
        </button>
      </div>
    </div>
  )
}

/** Neues Passwort mit Wiederholung, weil es sich nicht selbst zurücksetzen lässt. */
export function PasswordFields({ value, onChange }: { value: string; onChange(v: string): void }) {
  const [repeat, setRepeat] = useState('')
  const second = useRef<HTMLInputElement>(null)
  useEffect(() => {
    second.current?.setCustomValidity(value === repeat ? '' : 'Die Passwörter sind verschieden.')
  }, [value, repeat])
  return (
    <>
      <Field label="Neues Passwort" hint="Mindestens 12 Zeichen, zum Beispiel ein kurzer Satz.">
        <input
          required
          type="password"
          minLength={12}
          maxLength={200}
          autoComplete="new-password"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </Field>
      <Field label="Passwort wiederholen">
        <input
          ref={second}
          required
          type="password"
          autoComplete="new-password"
          value={repeat}
          onChange={(e) => setRepeat(e.target.value)}
        />
      </Field>
    </>
  )
}
