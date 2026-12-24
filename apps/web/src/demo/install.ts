import { api } from '../cliente/api'
import { vai } from '../cliente/rota'
import { agentFile, DemoSource, deliveryFile } from './criadores'
import { isBrotoHat, withoutHat } from './hats'
import { reply } from './server'

const fetchOriginal = window.fetch.bind(window)
window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const path = url.replace(/^https?:\/\/[^/]+/, '')
  if (path.startsWith('/api')) {
    return reply(init?.method ?? 'GET', path, typeof init?.body === 'string' ? init.body : null)
  }
  if (isBrotoHat(url)) return withoutHat()
  return fetchOriginal(input, init)
}) as typeof fetch
;(window as unknown as { EventSource: unknown }).EventSource = DemoSource

api.urlEntrega = (_ws, id) => `#arquivo:entrega:${encodeURIComponent(id)}`
api.textoEntrega = async (_ws, id) => deliveryFile(id)?.conteudo ?? ''
api.urlArquivo = (_ws, agentId, path) =>
  `#arquivo:agente:${encodeURIComponent(agentId)}:${encodeURIComponent(path)}`

const DRAWN_SCREEN_PHOTO = `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 800">
<rect width="1280" height="800" fill="#2b2f36"/>
<rect x="80" y="60" width="1120" height="680" rx="10" fill="#f5f5f2"/>
<rect x="80" y="60" width="1120" height="48" rx="10" fill="#dcdcd6"/>
<circle cx="110" cy="84" r="7" fill="#e0685a"/><circle cx="134" cy="84" r="7" fill="#e5b549"/><circle cx="158" cy="84" r="7" fill="#6cbf6a"/>
<rect x="200" y="72" width="760" height="24" rx="12" fill="#fff"/>
<rect x="140" y="150" width="420" height="34" rx="6" fill="#30343b"/>
<rect x="140" y="210" width="980" height="14" rx="7" fill="#c9c9c2"/>
<rect x="140" y="240" width="900" height="14" rx="7" fill="#c9c9c2"/>
<rect x="140" y="270" width="940" height="14" rx="7" fill="#c9c9c2"/>
<rect x="140" y="330" width="460" height="300" rx="10" fill="#e8e6dc"/>
<rect x="640" y="330" width="480" height="300" rx="10" fill="#e8e6dc"/>
</svg>`)}`
api.urlFotoTela = () => DRAWN_SCREEN_PHOTO
api.urlMiniaturaTela = () => DRAWN_SCREEN_PHOTO

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string,
  )

function inline(s: string) {
  return esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
}

function minimumMarkdown(md: string) {
  const lines = md.split('\n')
  const out: string[] = []
  let i = 0
  while (i < lines.length) {
    const l = lines[i] as string
    if (/^#{1,3} /.test(l)) {
      const n = (l.match(/^#+/) as RegExpMatchArray)[0].length
      out.push(`<h${n}>${inline(l.slice(n + 1))}</h${n}>`)
      i++
    } else if (/^- /.test(l)) {
      const items: string[] = []
      while (i < lines.length && /^- /.test(lines[i] as string))
        items.push(`<li>${inline((lines[i++] as string).slice(2))}</li>`)
      out.push(`<ul>${items.join('')}</ul>`)
    } else if (/^\|/.test(l)) {
      const rows: string[][] = []
      while (i < lines.length && /^\|/.test(lines[i] as string)) {
        const r = (lines[i++] as string)
          .split('|')
          .slice(1, -1)
          .map((c) => c.trim())
        if (!r.every((c) => /^-+$/.test(c))) rows.push(r)
      }
      const [cab, ...body] = rows
      out.push(
        `<div class="leitor-tabela"><table><thead><tr>${(cab ?? []).map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${body
          .map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`)
          .join('')}</tbody></table></div>`,
      )
    } else if (l.trim() === '') i++
    else {
      const pair: string[] = []
      while (i < lines.length && (lines[i] as string).trim() && !/^(#|- |\|)/.test(lines[i] as string))
        pair.push(lines[i++] as string)
      out.push(`<p>${inline(pair.join(' '))}</p>`)
    }
  }
  return out.join('')
}

const style = document.createElement('style')
style.textContent = `
.leitor-fundo{position:fixed;inset:0;z-index:1000;background:rgb(0 0 0/.55);display:grid;place-items:center;padding:16px}
.leitor{width:min(720px,100%);max-height:min(86dvh,900px);display:flex;flex-direction:column;background:var(--superficie);color:var(--texto);border:1px solid var(--linha);border-radius:14px;box-shadow:0 24px 60px rgb(0 0 0/.4);overflow:hidden}
.leitor header{display:flex;align-items:center;gap:12px;padding:14px 18px;border-bottom:1px solid var(--linha)}
.leitor header div{flex:1;min-width:0}
.leitor header strong{display:block;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.leitor header span{font:12px var(--fonte-codigo);color:var(--texto-fraco)}
.leitor header button{font:inherit;font-size:13px;color:var(--texto);background:var(--elevada);border:1px solid var(--linha);border-radius:8px;padding:7px 12px;cursor:pointer;min-height:36px}
.leitor header button:hover{border-color:var(--texto-fraco)}
.leitor article{padding:8px 22px 22px;overflow:auto;font-size:15px;line-height:1.6}
.leitor h1{font-size:22px;margin:16px 0 4px}.leitor h2{font-size:16px;margin:22px 0 6px}.leitor h3{font-size:15px}
.leitor ul{padding-left:20px}.leitor code{font:13px var(--fonte-codigo);background:var(--elevada);padding:1px 5px;border-radius:5px}
.leitor pre{font:13px/1.55 var(--fonte-codigo);background:var(--elevada);padding:14px;border-radius:10px;overflow:auto;white-space:pre}
.leitor-tabela{overflow-x:auto}.leitor table{border-collapse:collapse;width:100%;font-size:14px}
.leitor th,.leitor td{text-align:left;padding:7px 10px;border-bottom:1px solid var(--linha)}.leitor td:not(:first-child){font-variant-numeric:tabular-nums}
.demo-selo{position:fixed;z-index:999;left:50%;top:8px;transform:translateX(-50%);display:flex;align-items:center;gap:6px;font:12px/1.3 var(--fonte-texto);color:var(--texto-suave);background:var(--elevada);border:1px solid var(--linha);border-radius:999px;padding:5px 6px 5px 12px;box-shadow:0 6px 20px rgb(0 0 0/.3);transition:opacity .4s}
.demo-selo button{width:22px;height:22px;border:0;border-radius:50%;background:transparent;color:inherit;font-size:16px;line-height:1;cursor:pointer}
.demo-selo button:hover{background:color-mix(in srgb,var(--texto) 10%,transparent)}
@media (max-width:64rem){.demo-selo{top:6px;max-width:calc(100vw - 24px)}}
`
document.head.append(style)

function openReader(file: { titulo: string; caminho: string; conteudo: string }) {
  const backdrop = document.createElement('div')
  backdrop.className = 'leitor-fundo'
  const isMd = /\.md$/i.test(file.caminho)
  backdrop.innerHTML = `<section class="leitor" role="dialog" aria-modal="true" aria-label="${esc(file.titulo)}">
    <header><div><strong>${esc(file.titulo)}</strong><span>${esc(file.caminho)}</span></div>
    <button type="button" data-copiar>Copy</button><button type="button" data-fechar>Close</button></header>
    <article>${isMd ? minimumMarkdown(file.conteudo) : `<pre>${esc(file.conteudo)}</pre>`}</article></section>`
  const close = () => {
    backdrop.remove()
    document.removeEventListener('keydown', key)
  }
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close()
  }
  backdrop.addEventListener('click', (e) => {
    const target = e.target as HTMLElement
    if (target === backdrop || target.closest('[data-fechar]')) close()
    const copy = target.closest('[data-copiar]') as HTMLButtonElement | null
    if (copy) {
      navigator.clipboard
        ?.writeText(file.conteudo)
        .then(() => {
          copy.textContent = 'Copied'
        })
        .catch(() => {
          copy.textContent = 'Could not copy'
        })
    }
  })
  document.addEventListener('keydown', key)
  document.body.append(backdrop)
  ;(backdrop.querySelector('[data-fechar]') as HTMLButtonElement).focus()
}

document.addEventListener(
  'click',
  (e) => {
    const a = (e.target as HTMLElement).closest('a[href^="#arquivo:"]') as HTMLAnchorElement | null
    if (!a) return
    e.preventDefault()
    e.stopPropagation()
    const [, type, x, y] = (a.getAttribute('href') ?? '').split(':')
    const file =
      type === 'entrega'
        ? deliveryFile(decodeURIComponent(x ?? ''))
        : agentFile(decodeURIComponent(x ?? ''), decodeURIComponent(y ?? ''))
    openReader(
      file ?? { titulo: 'File', caminho: '', conteudo: "The file is no longer on the agent's computer." },
    )
  },
  true,
)

function showDemoBadge() {
  const badge = document.createElement('div')
  badge.className = 'demo-selo'
  badge.setAttribute('role', 'status')
  const text = document.createElement('span')
  text.textContent = 'Demo: sample data, everything runs in your browser'
  const close = document.createElement('button')
  close.type = 'button'
  close.textContent = '×'
  close.setAttribute('aria-label', 'Dismiss the notice')
  const some = () => {
    badge.style.opacity = '0'
    setTimeout(() => badge.remove(), 400)
  }
  close.addEventListener('click', some)
  badge.append(text, close)
  document.body.append(badge)
  setTimeout(some, 6000)
}
window.addEventListener('load', showDemoBadge)

;(window as unknown as { __vai: typeof vai }).__vai = vai
