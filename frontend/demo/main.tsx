import { createRoot } from 'react-dom/client'
import { App } from '../src/App'
import { useUser } from '../src/hooks'
import '../src/grundlage.css'
import '../src/app.css'
import { startTheme } from '../src/theme'
import { go, startNavigation } from '../src/navigation'
import { Segmented } from '../src/ui'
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

function DemoBar() {
  const user = useUser()
  return (
    <div className="banner info demo">
      <span>
        <strong>Vorschau.</strong> Alles bleibt in diesem Browser, Links und Passwörter sind ohne Funktion.
      </span>
      <span className="banner-actions">
        <Segmented
          label="Person"
          options={[
            ['eljo', 'Eljo'],
            ['mia', 'Mia'],
          ]}
          value={user?.id ?? ''}
          onChange={demo.switchTo}
        />
        <button
          className="button small"
          onClick={() => {
            demo.restart()
            go('')
          }}
        >
          Zurücksetzen
        </button>
      </span>
    </div>
  )
}

startTheme()
startNavigation()
createRoot(document.getElementById('root')!).render(<App top={<DemoBar />} />)
