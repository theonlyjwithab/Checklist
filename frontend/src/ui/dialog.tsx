import { createContext, type FormEvent, type ReactNode, useContext, useEffect, useRef, useState } from 'react'
import { errorText } from '../hooks'

const CloseDialog = createContext<(() => void) | null>(null)

/** Karte in der Mitte. Mit guard fragt sie beim Schließen nach, wenn etwas eingegeben wurde. */
export function Dialog({
  title,
  guard,
  onClose,
  children,
}: {
  title: string
  guard?: boolean
  onClose(): void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const changed = useRef(false)
  const [asking, setAsking] = useState(false)
  useEffect(() => {
    const el = ref.current!
    if (!el.open) el.showModal()
  }, [])
  const close = () => (guard && changed.current ? setAsking(true) : onClose())

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onMouseDown={(e) => e.target === ref.current && close()}
      onChange={() => {
        changed.current = true
      }}
      onClick={(e) => {
        // Ein Umschalter besteht aus Knöpfen und meldet keine Eingabe.
        if ((e.target as Element).closest('.segmented')) changed.current = true
      }}
    >
      <CloseDialog value={close}>
        <div hidden={asking}>
          <h2>{title}</h2>
          {children}
        </div>
      </CloseDialog>
      {asking && (
        <>
          <h2>Änderungen speichern?</h2>
          <p>Du hast etwas eingegeben, das noch nicht gespeichert ist.</p>
          <div className="form-actions">
            <button
              className="button primary"
              onClick={() => {
                setAsking(false)
                // Erst wieder einblenden, damit der Browser fehlende Angaben zeigen kann.
                setTimeout(() => ref.current?.querySelector('form')?.requestSubmit())
              }}
            >
              Speichern
            </button>
            <button className="button danger" onClick={onClose}>
              Verwerfen
            </button>
            <button className="button" onClick={() => setAsking(false)}>
              Abbrechen
            </button>
          </div>
        </>
      )}
    </dialog>
  )
}

/** Schließt einen Dialog ohne Formular; weitere Knöpfe stehen davor. */
export function DialogDone({ children }: { children?: ReactNode }) {
  const close = useContext(CloseDialog)
  return (
    <div className="form-actions">
      {children}
      <button className="button" onClick={close ?? undefined}>
        Schließen
      </button>
    </div>
  )
}

/** Formular mit Sperre während des Absendens und Fehlermeldung am Knopf. */
export function Form({
  submit,
  busyText = 'Speichert …',
  danger,
  onSubmit,
  disabled,
  children,
}: {
  submit: string
  busyText?: string
  danger?: boolean
  onSubmit(): Promise<unknown>
  disabled?: boolean
  children?: ReactNode
}) {
  const close = useContext(CloseDialog)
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
    <form className="form" onSubmit={handle}>
      {children}
      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
      <div className="form-actions">
        <button className={`button ${danger ? 'danger' : 'primary'}`} disabled={busy || disabled}>
          {busy ? busyText : submit}
        </button>
        {close && (
          <button type="button" className="button" onClick={close}>
            Abbrechen
          </button>
        )}
      </div>
    </form>
  )
}

export function ConfirmDialog({
  title,
  text,
  action,
  busyText,
  onConfirm,
  onClose,
}: {
  title: string
  text: string
  action: string
  busyText?: string
  onConfirm(): Promise<unknown>
  onClose(): void
}) {
  return (
    <Dialog title={title} onClose={onClose}>
      <p>{text}</p>
      <Form danger submit={action} busyText={busyText} onSubmit={onConfirm} />
    </Dialog>
  )
}
