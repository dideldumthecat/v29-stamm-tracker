import { fileURLToPath, URL } from 'node:url'

import { defineConfig, type Connect, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

// Set inside the DDEV container, e.g. https://v29-stamm-tracker.ddev.site / v29-stamm-tracker.ddev.site
const { DDEV_PRIMARY_URL, DDEV_HOSTNAME } = process.env

// The settings pages lie outside of `base`, where the dev server and `vite preview` answer nothing: hand them
// the shell of `base`. In production Apache does this (backend/public/.htaccess).
function settingsShell(): Plugin {
  const serveShell: Connect.NextHandleFunction = (request, _response, next) => {
    if (/^\/admin\/(users|groups|attributes|pile-data)\/?(\?|$)/.test(request.url ?? '')) {
      request.url = '/insights/'
    }
    next()
  }
  return {
    name: 'settings-shell',
    configureServer: (server) => void server.middlewares.use(serveShell),
    configurePreviewServer: (server) => void server.middlewares.use(serveShell),
  }
}

// https://vite.dev/config/
export default defineConfig({
  // Assets are served below /insights/ (Apache, backend/public/insights/). The router has its own base `/`.
  base: '/insights/',
  plugins: [vue(), tailwindcss(), settingsShell()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5174,
    strictPort: true,
    allowedHosts: DDEV_HOSTNAME ? DDEV_HOSTNAME.split(',') : [],
    origin: DDEV_PRIMARY_URL ? `${DDEV_PRIMARY_URL}:5174` : undefined,
    hmr: DDEV_HOSTNAME
      ? { host: DDEV_HOSTNAME.split(',')[0], protocol: 'wss', clientPort: 5174 }
      : undefined,
    // Symfony runs in the same container on port 80 → same origin, no CORS.
    proxy: {
      '/api': 'http://localhost',
    },
  },
})
