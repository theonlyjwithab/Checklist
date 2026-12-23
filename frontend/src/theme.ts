export type Theme = 'auto' | 'light' | 'dark'

const KEY = 'packliste-design'
const root = document.documentElement
const initial = root.dataset.theme

export function getTheme(): Theme {
  try {
    const saved = localStorage.getItem(KEY)
    return saved === 'light' || saved === 'dark' ? saved : 'auto'
  } catch {
    return 'auto'
  }
}

/** Statusleiste am Handy in der Farbe des Hintergrunds. */
function colorStatusBar() {
  const bg = getComputedStyle(root).getPropertyValue('--bg').trim()
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg)
}

function apply(theme: Theme) {
  const value = theme === 'auto' ? initial : theme
  if (value) root.dataset.theme = value
  else delete root.dataset.theme
  colorStatusBar()
}

export function setTheme(theme: Theme) {
  try {
    localStorage.setItem(KEY, theme)
  } catch {
    // Dann gilt die Wahl nur bis zum Neuladen.
  }
  apply(theme)
}

export function startTheme() {
  apply(getTheme())
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', colorStatusBar)
}
