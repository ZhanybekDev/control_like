import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
    // Тесты, которые водят по настоящему календарю и заполняют большие формы,
    // укладываются в пять секунд по умолчанию не всегда: под параллельной
    // нагрузкой воркеры делят процессор, и клики через userEvent идут медленнее.
    // Это запас на планировщик, а не на медленный код — сам прогон занимает ~15с.
    testTimeout: 20000,
    css: false,
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    exclude: ['e2e/**', 'node_modules/**'],
  },
})
