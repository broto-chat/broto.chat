import { translate } from '@broto/types'
import { useOnMount } from './internal'

export function installHints() {
  const hint = document.createElement('div')
  hint.className = 'dica-flutuante'
  hint.setAttribute('role', 'tooltip')
  document.body.append(hint)
  let alvo: HTMLElement | null = null
  let clock: ReturnType<typeof setTimeout> | undefined

  const hide = () => {
    clearTimeout(clock)
    hint.classList.remove('visivel')
    if (alvo) alvo.removeAttribute('aria-describedby')
    alvo = null
  }
  const show = (el: HTMLElement) => {
    const text = el.dataset.titulo
    if (!text) return
    hint.textContent = text
    hint.id = 'dica-flutuante'
    el.setAttribute('aria-describedby', 'dica-flutuante')
    hint.style.left = '-9999px'
    hint.classList.add('visivel')
    const r = el.getBoundingClientRect()
    const d = hint.getBoundingClientRect()
    const above = r.bottom + d.height + 10 > window.innerHeight
    hint.style.top = `${above ? r.top - d.height - 8 : r.bottom + 8}px`
    hint.style.left = `${Math.max(8, Math.min(r.left + r.width / 2 - d.width / 2, window.innerWidth - d.width - 8))}px`
  }
  const get = (eventTarget: EventTarget | null) => {
    const el = (eventTarget as HTMLElement | null)?.closest?.<HTMLElement>('[title], [data-titulo]')
    if (!el) return null
    const t = el.getAttribute('title')
    if (t) {
      el.dataset.titulo = t
      el.removeAttribute('title')
      if (!el.getAttribute('aria-label') && !el.textContent?.trim()) el.setAttribute('aria-label', t)
    }
    return el
  }
  const enter = (e: Event) => {
    const el = get(e.target)
    if (!el || el === alvo) return
    hide()
    alvo = el
    clock = setTimeout(() => alvo === el && show(el), e.type === 'focusin' ? 0 : 450)
  }
  const exit = (e: Event) => {
    const para = (e as PointerEvent).relatedTarget as Node | null
    if (alvo && para && alvo.contains(para)) return
    hide()
  }
  const foco = (e: FocusEvent) => {
    if ((e.target as HTMLElement).matches?.(':focus-visible')) enter(e)
  }
  const fieldMessage = (c: HTMLInputElement | HTMLTextAreaElement) => {
    const v = c.validity
    if (v.valueMissing) return translate('client.field.required')
    if (v.typeMismatch && c.type === 'email') return translate('client.field.email')
    if (v.typeMismatch && c.type === 'url') return translate('client.field.url')
    if (v.tooShort) return translate('client.field.tooShort', { n: c.minLength })
    if (v.tooLong) return translate('client.field.tooLong', { n: c.maxLength })
    if (v.patternMismatch) return translate('client.field.pattern')
    return translate('client.field.check')
  }
  let first = true
  const invalid = (e: Event) => {
    const c = e.target as HTMLInputElement | HTMLTextAreaElement
    e.preventDefault()
    c.setAttribute('aria-invalid', 'true')
    let notice = c.nextElementSibling as HTMLElement | null
    if (!notice?.classList.contains('aviso-campo')) {
      notice = document.createElement('p')
      notice.className = 'aviso-campo'
      notice.setAttribute('role', 'alert')
      c.after(notice)
    }
    notice.textContent = fieldMessage(c)
    if (first) {
      c.focus()
      first = false
      setTimeout(() => {
        first = true
      })
    }
  }
  const fix = (e: Event) => {
    const c = e.target as HTMLInputElement
    if (c.getAttribute?.('aria-invalid') !== 'true' || !c.checkValidity?.()) return
    c.removeAttribute('aria-invalid')
    const notice = c.nextElementSibling
    if (notice?.classList.contains('aviso-campo')) notice.remove()
  }

  document.addEventListener('pointerover', enter, true)
  document.addEventListener('pointerout', exit, true)
  document.addEventListener('focusin', foco, true)
  document.addEventListener('focusout', hide, true)
  document.addEventListener('pointerdown', hide, true)
  document.addEventListener('scroll', hide, true)
  document.addEventListener('invalid', invalid, true)
  document.addEventListener('input', fix, true)
  return () => {
    document.removeEventListener('pointerover', enter, true)
    document.removeEventListener('pointerout', exit, true)
    document.removeEventListener('focusin', foco, true)
    document.removeEventListener('focusout', hide, true)
    document.removeEventListener('pointerdown', hide, true)
    document.removeEventListener('scroll', hide, true)
    document.removeEventListener('invalid', invalid, true)
    document.removeEventListener('input', fix, true)
    hint.remove()
  }
}

export function usePageHints() {
  useOnMount(installHints)
}
