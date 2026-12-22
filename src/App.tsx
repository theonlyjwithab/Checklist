import { useEffect, useState } from 'react'
import { backend } from './backend'
import { errorText, go, useRoute, useUser } from './hooks'
import { Account } from './pages/Account'
import { Auth } from './pages/Auth'
import { Home } from './pages/Home'
import { ListPage } from './pages/ListPage'
import { TemplatePage } from './pages/TemplatePage'
import { Templates } from './pages/Templates'
import { Notice } from './ui'

export function App() {
  const user = useUser()
  const [page = '', id = ''] = useRoute()

  if (user === undefined) return null
  if (!user) return <Auth key={page} inviteCode={page === 'registrieren' ? id : undefined} joining={page === 'beitreten'} />

  const tab = page === 'vorlagen' || page === 'vorlage' ? 'vorlagen' : page === 'konto' ? 'konto' : ''
  return (
    <>
      <nav aria-label="Hauptmenü">
        <div className="wrap">
          {[
            ['', 'Packlisten'],
            ['vorlagen', 'Vorlagen'],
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
        ) : page === 'konto' ? (
          <Account user={user} />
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
