import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './app/styles/index.css'
// Переводы инициализируются до первого рендера: иначе первый кадр рисуется
// ключами вместо текста.
import '@/shared/i18n'
import { MiniApp } from './app/miniapp'

const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('Root element #root not found in app.html')
}

createRoot(rootElement).render(
  <StrictMode>
    <MiniApp />
  </StrictMode>,
)
