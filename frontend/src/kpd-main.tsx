import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './app/styles/index.css'
// Переводы инициализируются до первого рендера: иначе первый кадр рисуется
// ключами вместо текста.
import '@/shared/i18n'
import { KpdApp } from './app/kpd-app'

const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('Root element #root not found in kpd.html')
}

createRoot(rootElement).render(
  <StrictMode>
    <KpdApp />
  </StrictMode>,
)
