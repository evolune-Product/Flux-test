import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'

// ── Windows-only: keep build/dev temp off a full C: drive ────────────────────
// esbuild (spawned by Vite) writes scratch files to the OS temp dir, which on
// Windows defaults to C:. If C: is full the build dies with ENOSPC. When a D:
// drive is present we point TEMP/TMP/TMPDIR at D:\claude-tmp\vite so builds use
// the drive with free space. Fully guarded: no-op on Linux/macOS (the Contabo
// deploy is Linux), and any failure is swallowed so it can never break a build.
if (process.platform === 'win32') {
  try {
    const base = fs.existsSync('D:\\') ? 'D:\\claude-tmp\\vite' : null
    if (base) {
      fs.mkdirSync(base, { recursive: true })
      process.env.TEMP = base
      process.env.TMP = base
      process.env.TMPDIR = base
    }
  } catch {
    /* fall back to the default OS temp dir */
  }
}

// Serves static /guides/* and /compare/* index.html pages before Vite's
// SPA fallback intercepts them (Vite dev only matches exact file paths,
// so clean directory URLs like /guides/api-testing/ otherwise fall
// through to the React app and get bounced by the router's catch-all).
function staticPagesMiddleware() {
  return {
    name: 'static-pages-fallback',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url || '').split('?')[0]
        if (!url.startsWith('/guides/') && !url.startsWith('/compare/')) return next()

        const relPath = url.endsWith('/') ? `${url}index.html` : url
        const filePath = path.join(server.config.publicDir, relPath)

        if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
          res.setHeader('Content-Type', 'text/html')
          fs.createReadStream(filePath).pipe(res)
          return
        }
        next()
      })
    }
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), staticPagesMiddleware()],
  server: {
    port: 5174,
    strictPort: true
  }
})
