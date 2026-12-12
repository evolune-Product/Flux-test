import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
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

// Installable app (PWA). The service worker stores the app's own files only —
// never API responses — so nothing a signed-in user loaded stays on the machine
// after log out. In production the API shares the site's origin, so every
// address the browser opens directly on the backend (OAuth, downloads, API docs,
// Shield callbacks) and the static guide pages are kept away from the app-shell
// fallback: the service worker lets those go to the server untouched.
const pwa = VitePWA({
  registerType: 'autoUpdate',
  includeAssets: ['apple-touch-icon.png', 'pwa-192.png'],
  manifest: {
    id: '/',
    name: 'Flasqo',
    short_name: 'Flasqo',
    description: 'AI-powered API testing and API security in one app.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    theme_color: '#0F1114',
    background_color: '#0F1114',
    icons: [
      { src: '/pwa-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/pwa-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
    ]
  },
  workbox: {
    globPatterns: ['**/*.{js,css}', 'index.html'],
    globIgnores: ['guides/**', 'compare/**'],
    maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
    cleanupOutdatedCaches: true,
    navigateFallback: '/index.html',
    navigateFallbackDenylist: [
      /^\/auth\//,
      /^\/github\//,
      /^\/shield\/reports\/shared\/[^/]+\/export/,
      /^\/shield\/(ssrf|upstream)\//,
      /^\/(docs|redoc|openapi\.json|health)(\/|$)/,
      /^\/(guides|compare|assets)\//,
      /\.[a-z0-9]{2,5}$/i
    ],
    runtimeCaching: [
      {
        // The logo is too large to store at install time; keep it once seen.
        urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname === '/flasqo-logo.png',
        handler: 'StaleWhileRevalidate',
        options: { cacheName: 'flasqo-brand' }
      },
      {
        urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com',
        handler: 'StaleWhileRevalidate',
        options: { cacheName: 'flasqo-fonts', expiration: { maxEntries: 20 } }
      }
    ]
  }
})

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), staticPagesMiddleware(), pwa],
  server: {
    port: 5174,
    strictPort: true
  }
})
