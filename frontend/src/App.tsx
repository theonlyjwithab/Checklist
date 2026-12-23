import { type ReactNode, useEffect, useState } from 'react'
import { backend } from './backend'
import { errorText, useConnected, useUser } from './hooks'
import { go, replace, useRoute } from './navigation'
import { useNotice } from './notice'
import { Account } from './pages/Account'
import { Admin } from './pages/Admin'
import { Auth } from './pages/Auth'
import { Home } from './pages/Home'
import { Items } from './pages/Items'
import { ListPage } from './pages/ListPage'
import { TemplatePage } from './pages/TemplatePage'
import { Templates } from './pages/Templates'
import { WhoBringsPage } from './pages/WhoBringsPage'
import { ErrorState, Icon, Loading } from './ui'
import type { IconName } from './ui/icons'

const TABS: { path: string; label: string; icon: IconName; pages: string[] }[] = [
  { path: '', label: 'Packlisten', icon: 'bag', pages: ['', 'liste', 'beitreten'] },
  { path: 'vorlagen', label: 'Vorlagen', icon: 'template', pages: ['vorlagen', 'vorlage'] },
  { path: 'gegenstaende', label: 'Gegenstände', icon: 'items', pages: ['gegenstaende'] },
  { path: 'ich', label: 'Ich', icon: 'user', pages: ['ich', 'verwaltung'] },
]

/** top steht über allen Seiten, z. B. die Leiste der Vorschau. */
export function App({ top }: { top?: ReactNode }) {
  const user = useUser()
  const connected = useConnected()
  const notice = useNotice()
  const [page = '', id = '', mode] = useRoute()
  const [offline, setOffline] = useState(false)
  const start = () => {
    setOffline(false)
    backend.loadUser().catch(() => setOffline(true))
  }
  useEffect(start, [])

  if (user === undefined)
    return offline ? (
      <main className="auth">
        <div className="banner warn" role="alert">
          <span>
            <strong>Server nicht erreichbar.</strong> Bist du im Heimnetz oder per VPN verbunden?
          </span>
          <span className="banner-actions">
            <button className="button small" onClick={start}>
              Noch einmal versuchen
            </button>
          </span>
        </div>
      </main>
    ) : (
      <Loading />
    )
  if (user === null)
    return (
      <Auth
        key={page}
        top={top}
        mode={page === 'registrieren' ? 'signUp' : page === 'passwort' ? 'reset' : 'signIn'}
        code={id}
        joining={page === 'beitreten'}
      />
    )

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">Packliste</div>
        <nav className="nav" aria-label="Hauptmenü">
          {TABS.map((tab) => {
            const active = tab.pages.includes(page)
            return (
              <a
                key={tab.path}
                className={`nav-link${active ? ' active' : ''}`}
                href={`#/${tab.path}`}
                aria-current={active ? 'page' : undefined}
              >
                <Icon name={tab.icon} />
                <span>{tab.label}</span>
              </a>
            )
          })}
        </nav>
        <button className="nav-link sidebar-logout" onClick={() => void backend.signOut()}>
          <Icon name="logout" />
          <span>Abmelden</span>
        </button>
      </aside>
      <main className="content" key={user.id}>
        {top}
        <div className="notices" aria-live="polite">
          {!connected && (
            <div className="banner warn">
              <span>
                <strong>Server nicht erreichbar.</strong> Angezeigt werden die zuletzt geladenen Daten.
              </span>
            </div>
          )}
          {notice && <div className="banner ok">{notice}</div>}
        </div>
        <div className="page">
          {page === 'liste' && mode === 'aufteilen' ? (
            <WhoBringsPage key={id} id={id} />
          ) : page === 'liste' ? (
            <ListPage key={id} id={id} user={user} editing={mode === 'bearbeiten'} />
          ) : page === 'vorlagen' ? (
            <Templates />
          ) : page === 'vorlage' ? (
            <TemplatePage key={id} id={id} editing={mode === 'bearbeiten'} />
          ) : page === 'gegenstaende' ? (
            <Items />
          ) : page === 'ich' ? (
            <Account user={user} />
          ) : page === 'verwaltung' && user.role === 'admin' ? (
            <Admin user={user} />
          ) : page === 'beitreten' ? (
            <Join token={id} />
          ) : (
            <Home />
          )}
        </div>
      </main>
    </div>
  )
}

function Join({ token }: { token: string }) {
  const [error, setError] = useState<string>()
  useEffect(() => {
    backend.joinList(token).then(
      (id) => replace(`liste/${id}`),
      (e) => setError(errorText(e)),
    )
  }, [token])
  if (!error) return <Loading />
  return (
    <>
      <ErrorState>{error}</ErrorState>
      <div className="form-actions">
        <button className="button" onClick={() => go('')}>
          Zu meinen Packlisten
        </button>
      </div>
    </>
  )
}
