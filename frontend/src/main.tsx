import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './grundlage.css'
import './app.css'
import { startNavigation } from './navigation'
import { startTheme } from './theme'

startTheme()
startNavigation()
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
