import '@broto/tokens/tokens.css'
import './style.css'
import './frame.css'
import './shared.css'
import './entry.css'
import './shell.css'
import './conversation.css'
import './inbox.css'
import './sections.css'
import './work.css'
import './library.css'
import './settings.css'
import './team.css'
import './working.css'
import './motion.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { applyTheme, savedTheme } from './primitives/theme'
import { App } from './shell/App'
import { enableErrorsOnServer } from './shell/appErrors'
import { enableLanguageOnStore } from './shell/storeLanguage'
import { enableMascotOnStore } from './shell/storeMascot'

applyTheme(savedTheme())
enableMascotOnStore()
enableLanguageOnStore()
enableErrorsOnServer()

const root = document.getElementById('raiz')
if (!root) throw new Error('element #raiz not found')

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}
