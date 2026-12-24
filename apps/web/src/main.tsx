import '@broto/tokens/tokens.css'
import './estilo.css'
import './molde.css'
import './equipe.css'
import './entrada.css'
import './shell.css'
import './conversation.css'
import './caixa.css'
import './secoes.css'
import './trabalho.css'
import './biblioteca.css'
import './settings.css'
import './team.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './casca/App'
import { ligaErrosAoServidor } from './casca/errosDoApp'
import { ligaIdiomaAoStore } from './casca/idiomaNoStore'
import { ligaMascoteAoStore } from './casca/mascoteNoStore'
import { aplicaTema, temaSalvo } from './primitivas/tema'

aplicaTema(temaSalvo())
ligaMascoteAoStore()
ligaIdiomaAoStore()
ligaErrosAoServidor()

const raiz = document.getElementById('raiz')
if (!raiz) throw new Error('element #raiz not found')

createRoot(raiz).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}
