import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Relative Pfade, damit die App auch in einem Unterordner läuft (z. B. GitHub Pages).
  base: './',
  plugins: [react()],
  test: { include: ['test/**/*.test.ts'] },
})
