import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './app/styles/index.css'
// Переводы инициализируются до первого рендера: иначе первый кадр рисуется
// ключами вместо текста.
import '@/shared/i18n'
import { ChatApp } from './app/chat-app'

const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('Root element #root not found in chat-app.html')
}

createRoot(rootElement).render(
  <StrictMode>
    <ChatApp />
  </StrictMode>,
)
