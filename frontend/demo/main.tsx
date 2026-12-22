import '@fontsource/barlow/latin-400.css'
import '@fontsource/barlow/latin-500.css'
import '@fontsource/barlow/latin-600.css'
import '@fontsource/barlow-condensed/latin-600.css'
import { createRoot } from 'react-dom/client'
import { App } from '../src/App'
import { useUser } from '../src/hooks'
import '../src/style.css'
import { demo } from './backend'
import './demo.css'

// Das Teilen-Menü des Geräts ist in der Vorschau gesperrt, der Knopf hätte keine Wirkung.
delete (Navigator.prototype as { share?: unknown }).share

// Seitenwechsel selbst ausführen, damit die Umgebung der Vorschau die Links nicht abfängt.
document.addEventListener(
  'click',
  (e) => {
    const link = (e.target as Element).closest?.('a[href^="#/"]')
    if (!link) return
    e.preventDefault()
    location.hash = link.getAttribute('href')!
  },
  true,
)

const goHome = () => {
  location.hash = '#/'
}

function Demo() {
  const user = useUser()
  return (
    <>
      <aside aria-label="Vorschau">
        <div className="wrap">
          <p>Vorschau: Alles bleibt in diesem Browser, Links und Passwörter sind ohne Funktion.</p>
          <div className="demo-tools">
            <span>Du bist</span>
            {(['eljo', 'mia'] as const).map((id) => (
              <button
                key={id}
                aria-pressed={user?.id === id}
                onClick={() => demo.switchTo(id)}
              >
                {id === 'eljo' ? 'Eljo' : 'Mia'}
              </button>
            ))}
            <button
              onClick={() => {
                demo.restart()
                goHome()
              }}
            >
              Zurücksetzen
            </button>
          </div>
        </div>
      </aside>
      <App />
    </>
  )
}

createRoot(document.getElementById('root')!).render(<Demo />)
