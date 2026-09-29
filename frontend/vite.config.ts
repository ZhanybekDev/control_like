import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, __dirname, '')
  const proxyTarget = env.VITE_API_PROXY_TARGET ?? 'http://localhost:3000'

  // Off by default (localhost-only). Set VITE_ALLOWED_HOSTS (comma-separated,
  // e.g. ".trycloudflare.com") to let a tunnel/LAN host reach the dev server.
  const allowedHosts = process.env.VITE_ALLOWED_HOSTS?.split(',')
    .map((h) => h.trim())
    .filter(Boolean)

  return {
    plugins: [react(), tailwindcss()],
    resolve: { alias: { '@': path.resolve(__dirname, './src') } },
    build: {
      rolldownOptions: {
        // Telegram Mini App собирается отдельной страницей: её бандл — только
        // поле КПД, а не вся админка. `/kpd` → `kpd.html` отдают nginx на проде
        // и сам Vite в разработке (для пути без расширения он ищет `.html`).
        input: {
          main: path.resolve(__dirname, 'index.html'),
          kpd: path.resolve(__dirname, 'kpd.html'),
          // Mini App чата — так же: `/chat-app` → `chat-app.html`.
          'chat-app': path.resolve(__dirname, 'chat-app.html'),
        },
      },
    },
    server: {
      // Off Vite's default 5173 on purpose: another local project publishes
      // 5173 from Docker on 0.0.0.0/[::], and since macOS resolves `localhost`
      // to ::1 first, `localhost:5173` served that app instead of this one.
      // strictPort makes a taken port an error instead of a silent hop to the
      // next free one, so the URL never changes under you.
      port: 5175,
      strictPort: true,
      ...(allowedHosts?.length ? { allowedHosts } : {}),
      proxy: {
        '/api': { target: proxyTarget, changeOrigin: true },
        // Сокет чата — тот же origin, что и сайт, как за nginx на проде.
        '/socket.io': { target: proxyTarget, changeOrigin: true, ws: true },
      },
    },
  }
})
