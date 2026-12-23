import { type ReactNode, useEffect, useRef, useState } from 'react'
import { CATEGORIES } from '../lib'

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      {label}
      {children}
      {hint && <span className="small">{hint}</span>}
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
        <input
          className="input"
          autoFocus
          required
          pattern=".*\S.*"
          maxLength={40}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <select
          className="input"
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

/** Mehrfachauswahl aus runden Knöpfen. */
export function Chips({
  label,
  hint,
  options,
  selected,
  onChange,
}: {
  label: string
  hint: string
  options: { id: string; name: string }[]
  selected: string[]
  onChange(ids: string[]): void
}) {
  return (
    <fieldset className="field">
      <legend>{label}</legend>
      <div className="chips">
        {options.map((o) => {
          const on = selected.includes(o.id)
          return (
            <label key={o.id} className={`chip${on ? ' selected' : ''}`}>
              <input
                type="checkbox"
                className="visually-hidden"
                checked={on}
                onChange={() => onChange(on ? selected.filter((id) => id !== o.id) : [...selected, o.id])}
              />
              {o.name}
            </label>
          )
        })}
      </div>
      <span className="small">{hint}</span>
    </fieldset>
  )
}

/** Zwei bis vier Ansichten oder Werte. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: [T, string][]
  value: T
  onChange(v: T): void
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([key, text]) => (
        <button
          key={key}
          type="button"
          className={value === key ? 'active' : undefined}
          aria-pressed={value === key}
          onClick={() => onChange(key)}
        >
          {text}
        </button>
      ))}
    </div>
  )
}

/** Wie ein Gegenstand auf geteilten Packlisten zählt. */
export function WhoBringsField({
  value,
  hint,
  onChange,
}: {
  value: boolean
  hint: string
  onChange(perPerson: boolean): void
}) {
  return (
    <div className="field">
      Wer bringt es mit?
      <Segmented<'one' | 'each'>
        label="Wer bringt es mit?"
        options={[
          ['one', 'Einer für alle'],
          ['each', 'Jeder selbst'],
        ]}
        value={value ? 'each' : 'one'}
        onChange={(v) => onChange(v === 'each')}
      />
      <span className="small">{hint}</span>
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
          className="input"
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
          className="input"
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

/** Link über das Teilen-Menü des Geräts verschicken oder kopieren. */
export function ShareLink({ url, text }: { url: string; text: string }) {
  const [copied, setCopied] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const canShare = 'share' in navigator
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 3000)
    } catch {
      input.current?.select()
    }
  }
  return (
    <div className="form">
      <Field label="Link">
        <input ref={input} className="input" readOnly value={url} onFocus={(e) => e.target.select()} />
      </Field>
      <div className="form-actions">
        {canShare && (
          <button
            type="button"
            className="button primary"
            // Abbrechen im Teilen-Menü ist kein Fehler.
            onClick={() => navigator.share({ text, url }).catch(() => {})}
          >
            Link senden
          </button>
        )}
        <button type="button" className={`button${canShare ? '' : ' primary'}`} onClick={copy}>
          {copied ? 'Kopiert' : 'Link kopieren'}
        </button>
      </div>
    </div>
  )
}
