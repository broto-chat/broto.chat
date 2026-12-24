import { translate } from '@broto/types'
import { useAoMontar } from './interno'

export function instalaDicas() {
  const dica = document.createElement('div')
  dica.className = 'dica-flutuante'
  dica.setAttribute('role', 'tooltip')
  document.body.append(dica)
  let alvo: HTMLElement | null = null
  let relogio: ReturnType<typeof setTimeout> | undefined

  const esconde = () => {
    clearTimeout(relogio)
    dica.classList.remove('visivel')
    if (alvo) alvo.removeAttribute('aria-describedby')
    alvo = null
  }
  const mostra = (el: HTMLElement) => {
    const texto = el.dataset.titulo
    if (!texto) return
    dica.textContent = texto
    dica.id = 'dica-flutuante'
    el.setAttribute('aria-describedby', 'dica-flutuante')
    dica.style.left = '-9999px'
    dica.classList.add('visivel')
    const r = el.getBoundingClientRect()
    const d = dica.getBoundingClientRect()
    const acima = r.bottom + d.height + 10 > window.innerHeight
    dica.style.top = `${acima ? r.top - d.height - 8 : r.bottom + 8}px`
    dica.style.left = `${Math.max(8, Math.min(r.left + r.width / 2 - d.width / 2, window.innerWidth - d.width - 8))}px`
  }
  const pega = (alvoEvento: EventTarget | null) => {
    const el = (alvoEvento as HTMLElement | null)?.closest?.<HTMLElement>('[title], [data-titulo]')
    if (!el) return null
    const t = el.getAttribute('title')
    if (t) {
      el.dataset.titulo = t
      el.removeAttribute('title')
      if (!el.getAttribute('aria-label') && !el.textContent?.trim()) el.setAttribute('aria-label', t)
    }
    return el
  }
  const entra = (e: Event) => {
    const el = pega(e.target)
    if (!el || el === alvo) return
    esconde()
    alvo = el
    relogio = setTimeout(() => alvo === el && mostra(el), e.type === 'focusin' ? 0 : 450)
  }
  const sai = (e: Event) => {
    const para = (e as PointerEvent).relatedTarget as Node | null
    if (alvo && para && alvo.contains(para)) return
    esconde()
  }
  const foco = (e: FocusEvent) => {
    if ((e.target as HTMLElement).matches?.(':focus-visible')) entra(e)
  }
  const mensagemDoCampo = (c: HTMLInputElement | HTMLTextAreaElement) => {
    const v = c.validity
    if (v.valueMissing) return translate('client.field.required')
    if (v.typeMismatch && c.type === 'email') return translate('client.field.email')
    if (v.typeMismatch && c.type === 'url') return translate('client.field.url')
    if (v.tooShort) return translate('client.field.tooShort', { n: c.minLength })
    if (v.tooLong) return translate('client.field.tooLong', { n: c.maxLength })
    if (v.patternMismatch) return translate('client.field.pattern')
    return translate('client.field.check')
  }
  let primeiro = true
  const invalido = (e: Event) => {
    const c = e.target as HTMLInputElement | HTMLTextAreaElement
    e.preventDefault()
    c.setAttribute('aria-invalid', 'true')
    let aviso = c.nextElementSibling as HTMLElement | null
    if (!aviso?.classList.contains('aviso-campo')) {
      aviso = document.createElement('p')
      aviso.className = 'aviso-campo'
      aviso.setAttribute('role', 'alert')
      c.after(aviso)
    }
    aviso.textContent = mensagemDoCampo(c)
    if (primeiro) {
      c.focus()
      primeiro = false
      setTimeout(() => {
        primeiro = true
      })
    }
  }
  const corrige = (e: Event) => {
    const c = e.target as HTMLInputElement
    if (c.getAttribute?.('aria-invalid') !== 'true' || !c.checkValidity?.()) return
    c.removeAttribute('aria-invalid')
    const aviso = c.nextElementSibling
    if (aviso?.classList.contains('aviso-campo')) aviso.remove()
  }

  document.addEventListener('pointerover', entra, true)
  document.addEventListener('pointerout', sai, true)
  document.addEventListener('focusin', foco, true)
  document.addEventListener('focusout', esconde, true)
  document.addEventListener('pointerdown', esconde, true)
  document.addEventListener('scroll', esconde, true)
  document.addEventListener('invalid', invalido, true)
  document.addEventListener('input', corrige, true)
  return () => {
    document.removeEventListener('pointerover', entra, true)
    document.removeEventListener('pointerout', sai, true)
    document.removeEventListener('focusin', foco, true)
    document.removeEventListener('focusout', esconde, true)
    document.removeEventListener('pointerdown', esconde, true)
    document.removeEventListener('scroll', esconde, true)
    document.removeEventListener('invalid', invalido, true)
    document.removeEventListener('input', corrige, true)
    dica.remove()
  }
}

export function useDicasDaPagina() {
  useAoMontar(instalaDicas)
}
