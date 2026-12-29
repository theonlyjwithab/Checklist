import { type ReactNode, useState } from 'react'
import { goBack, useSwipeBack } from '../navigation'
import { Icon, type IconName } from './icons'

export * from './dialog'
export * from './fields'
export { Icon, Sign } from './icons'

/** Titel mit höchstens einer Hauptaktion rechts, auf Unterseiten mit Pfeil zurück. */
export function PageHeader({ title, back, children }: { title: string; back?: string; children?: ReactNode }) {
  useSwipeBack(back)
  return (
    <div className="page-header">
      <div className="page-title">
        {back !== undefined && (
          <button className="back" aria-label="Zurück" title="Zurück" onClick={() => goBack(back)}>
            <Icon name="back" />
          </button>
        )}
        <h1>{title}</h1>
      </div>
      {children}
    </div>
  )
}

export function Card({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="card">
      <header className="card-header">
        <h2>{title}</h2>
        {aside}
      </header>
      {children}
    </section>
  )
}

export const Loading = () => <div className="state muted">Lade …</div>
export const Empty = ({ children }: { children: ReactNode }) => <div className="state muted">{children}</div>
export const ErrorState = ({ children }: { children: ReactNode }) => (
  <div className="state error" role="alert">
    {children}
  </div>
)

export function IconButton({
  icon,
  label,
  danger,
  onClick,
}: {
  icon: IconName
  label: string
  danger?: boolean
  onClick(): void
}) {
  return (
    <button className={`icon-button${danger ? ' danger' : ''}`} aria-label={label} title={label} onClick={onClick}>
      <Icon name={icon} size={20} />
    </button>
  )
}

/** Kleine Löschaktion: Der Knopf wird selbst zur Rückfrage. */
export function AskButton({ label, question, onConfirm }: { label: string; question: string; onConfirm(): void }) {
  const [asking, setAsking] = useState(false)
  if (!asking) return <IconButton danger icon="trash" label={label} onClick={() => setAsking(true)} />
  return (
    <button autoFocus className="button danger small" onBlur={() => setAsking(false)} onClick={onConfirm}>
      {question}
    </button>
  )
}

export function Progress({ packed, total }: { packed: number; total: number }) {
  return (
    <span
      className="progress"
      role="progressbar"
      aria-label="Eingepackt"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={packed}
    >
      <span style={{ width: `${total ? (packed / total) * 100 : 0}%` }} />
    </span>
  )
}
