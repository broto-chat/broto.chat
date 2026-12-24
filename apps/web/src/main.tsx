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
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './casca/App'
import { ligaErrosAoServidor } from './casca/errosDoApp'
import { enableLanguageOnStore } from './casca/storeLanguage'
import { enableMascotOnStore } from './casca/storeMascot'
import { applyTheme, savedTheme } from './primitivas/theme'

applyTheme(savedTheme())
enableMascotOnStore()
enableLanguageOnStore()
ligaErrosAoServidor()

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
