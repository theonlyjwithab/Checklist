import { type ReactNode, useEffect, useRef, useState } from 'react'
import type { Quantity, Weather } from '../backend/types'
import { CATEGORIES, countFor, WEATHER } from '../lib'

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

/** Kalt, warm oder keins von beiden. */
export function WeatherField({
  label,
  none,
  hint,
  value,
  onChange,
}: {
  label: string
  /** Beschriftung, wenn das Wetter keine Rolle spielt. */
  none: string
  hint: string
  value: Weather | null
  onChange(v: Weather | null): void
}) {
  return (
    <div className="field">
      {label}
      <Segmented<Weather | ''>
        label={label}
        options={[
          ['', none],
          ['cold', WEATHER.cold],
          ['warm', WEATHER.warm],
        ]}
        value={value ?? ''}
        onChange={(v) => onChange(v || null)}
      />
      <span className="small">{hint}</span>
    </div>
  )
}

export function NumberField({
  label,
  hint,
  min = 1,
  max = 99,
  required,
  placeholder,
  value,
  onChange,
}: {
  label: string
  hint?: string
  min?: number
  max?: number
  required?: boolean
  placeholder?: string
  value: number | null
  onChange(v: number | null): void
}) {
  return (
    <Field label={label} hint={hint}>
      <input
        className="input"
        type="number"
        inputMode="numeric"
        required={required}
        min={min}
        max={max}
        placeholder={placeholder}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
      />
    </Field>
  )
}

/** Eingaben für die Mengenregel; leere Pflichtfelder hält das Formular beim Absenden an. */
export type QuantityDraft = { [K in keyof Quantity]: number | null } & { mode: 'none' | 'fixed' | 'days' }

export const draftOf = (q: Quantity | null): QuantityDraft => ({
  mode: !q ? 'none' : q.perDays === null ? 'fixed' : 'days',
  amount: q?.amount ?? 1,
  perDays: q?.perDays ?? 1,
  extra: q?.extra ?? 0,
  max: q?.max ?? null,
})

export function quantityOf({ mode, amount, perDays, extra, max }: QuantityDraft): Quantity | null {
  if (mode === 'none') return null
  const days = mode === 'days'
  return { amount: amount ?? 1, perDays: days ? (perDays ?? 1) : null, extra: days ? (extra ?? 0) : 0, max: days ? max : null }
}

/** Wie viel man von einem Gegenstand braucht, auf Wunsch aus den Reisetagen berechnet. */
export function QuantityField({ value, onChange }: { value: QuantityDraft; onChange(v: QuantityDraft): void }) {
  const set = (change: Partial<QuantityDraft>) => onChange({ ...value, ...change })
  const example = (days: number) => countFor(quantityOf(value), days)
  return (
    <div className="field">
      Anzahl
      <Segmented<QuantityDraft['mode']>
        label="Anzahl"
        options={[
          ['none', 'Ohne'],
          ['fixed', 'Fest'],
          ['days', 'Nach Tagen'],
        ]}
        value={value.mode}
        onChange={(mode) => set({ mode })}
      />
      {value.mode === 'fixed' && (
        <NumberField required label="Stück" value={value.amount} onChange={(amount) => set({ amount })} />
      )}
      {value.mode === 'days' && (
        <>
          <div className="number-grid">
            <NumberField required label="Stück" value={value.amount} onChange={(amount) => set({ amount })} />
            <NumberField required label="je … Tage" value={value.perDays} onChange={(perDays) => set({ perDays })} />
            <NumberField min={0} label="zusätzlich" value={value.extra} onChange={(extra) => set({ extra })} />
            <NumberField
              label="höchstens"
              placeholder="egal"
              value={value.max}
              onChange={(max) => set({ max })}
            />
          </div>
          {value.amount && value.perDays ? (
            <span className="small" aria-live="polite">
              Bei 5 Tagen {example(5)} Stück, bei 10 Tagen {example(10)}.
            </span>
          ) : null}
        </>
      )}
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
