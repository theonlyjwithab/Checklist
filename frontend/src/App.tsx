import { useEffect, useState } from 'react'
import { backend } from './backend'
import { errorText, go, useRoute, useUser } from './hooks'
import { Account } from './pages/Account'
import { Admin } from './pages/Admin'
import { Auth } from './pages/Auth'
import { Home } from './pages/Home'
import { Items } from './pages/Items'
import { ListPage } from './pages/ListPage'
import { TemplatePage } from './pages/TemplatePage'
import { Templates } from './pages/Templates'
import { Notice } from './ui'

export function App() {
  const user = useUser()
  const [page = '', id = ''] = useRoute()

  const [offline, setOffline] = useState(false)
  const start = () => {
    setOffline(false)
    backend.loadUser().catch(() => setOffline(true))
  }
  useEffect(start, [])

  if (user === undefined)
    return offline ? (
      <main className="wrap">
        <Notice>Der Server ist nicht erreichbar. Bist du im Heimnetz oder per VPN verbunden?</Notice>
        <button onClick={start}>Noch einmal versuchen</button>
      </main>
    ) : null
  if (user === null)
    return (
      <Auth
        key={page}
        mode={page === 'registrieren' ? 'signUp' : page === 'passwort' ? 'reset' : 'signIn'}
        code={id}
        joining={page === 'beitreten'}
      />
    )

  const tab = page === 'vorlagen' || page === 'vorlage' ? 'vorlagen' : page === 'konto' || page === 'verwaltung' ? 'konto' : page === 'gegenstaende' ? page : ''
  return (
    <>
      <nav aria-label="Hauptmenü">
        <div className="wrap">
          {[
            ['', 'Packlisten'],
            ['vorlagen', 'Vorlagen'],
            ['gegenstaende', 'Gegenstände'],
            ['konto', 'Konto'],
          ].map(([path, label]) => (
            <a key={path} href={`#/${path}`} aria-current={tab === path ? 'page' : undefined}>
              {label}
            </a>
          ))}
        </div>
      </nav>
      <main className="wrap" key={user.id}>
        {page === 'liste' ? (
          <ListPage key={id} id={id} user={user} />
        ) : page === 'vorlagen' ? (
          <Templates />
        ) : page === 'vorlage' ? (
          <TemplatePage key={id} id={id} />
        ) : page === 'gegenstaende' ? (
          <Items />
        ) : page === 'konto' ? (
          <Account user={user} />
        ) : page === 'verwaltung' && user.role === 'admin' ? (
          <Admin user={user} />
        ) : page === 'beitreten' ? (
          <Join token={id} />
        ) : (
          <Home />
        )}
      </main>
    </>
  )
}

function Join({ token }: { token: string }) {
  const [error, setError] = useState<string>()
  useEffect(() => {
    backend.joinList(token).then(
      (id) => location.replace(`#/liste/${id}`),
      (e) => setError(errorText(e)),
    )
  }, [token])
  if (!error) return <p>Packliste wird geöffnet …</p>
  return (
    <>
      <Notice>{error}</Notice>
      <button onClick={() => go('')}>Zu meinen Packlisten</button>
    </>
  )
}
