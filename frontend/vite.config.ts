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
    server: {
      ...(allowedHosts?.length ? { allowedHosts } : {}),
      proxy: {
        '/api': { target: proxyTarget, changeOrigin: true },
      },
    },
  }
})
