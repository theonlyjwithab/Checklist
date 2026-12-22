import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url))

/** Ersetzt den echten Server durch das Demo-Backend im Browser. */
const demoBackend: Plugin = {
  name: 'demo-backend',
  enforce: 'pre',
  resolveId: (id) => (/^\.\.?\/backend$/.test(id) ? path('./demo/backend.ts') : null),
}

/** Packt alles in eine einzige HTML-Datei. */
const singleFile: Plugin = {
  name: 'single-file',
  enforce: 'post',
  generateBundle(_, bundle) {
    const html = bundle['index.html']
    if (html?.type !== 'asset') return
    let css = ''
    let js = ''
    for (const [name, file] of Object.entries(bundle)) {
      if (name === 'index.html') continue
      if (file.type === 'chunk') js += file.code
      else if (name.endsWith('.css')) css += file.source
      delete bundle[name]
    }
    const icon = `data:image/svg+xml;base64,${readFileSync(path('./public/icon.svg')).toString('base64')}`
    js = js.replaceAll('./icon.svg', icon).replaceAll('</script', '<\\/script')
    html.source = String(html.source)
      .replace(/\s*<(script type="module"[^>]*><\/script|link rel="stylesheet"[^>]*)>/g, '')
      .replace('</head>', () => `<style>${css}</style>\n</head>`)
      .replace('</body>', () => `<script type="module">${js}</script>\n</body>`)
  },
}

export default defineConfig({
  root: path('./demo'),
  publicDir: false,
  plugins: [demoBackend, react(), singleFile],
  build: { outDir: path('./dist-demo'), emptyOutDir: true, assetsInlineLimit: 1e8, modulePreload: false },
})
