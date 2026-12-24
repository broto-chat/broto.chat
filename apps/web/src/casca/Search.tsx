import type { Delivery, WikiPage } from '@broto/types'
import { useMemo, useRef, useState } from 'react'
import { api, type MessageFinding } from '../cliente/api'
import { go } from '../cliente/route'
import { useEstado } from '../cliente/store'
import { type Key, useT } from '../comum/i18n'
import { authorName } from '../comum/pieces'
import { SECTION_PERMISSION } from '../comum/sectionPermissions'
import { useFocus } from '../ganchos/dom'
import { useLoad } from '../ganchos/load'
import { Broto } from '../primitivas/Broto'
import { when } from '../primitivas/base'
import { Icon, type IconName } from '../primitivas/Icon'
import { byName, searchFilters, snippetPieces } from './filterSearch'

const GROUPS: Record<string, Key> = {
  pedir: 'shell.search.group.ask',
  conversas: 'shell.search.group.chats',
  mensagens: 'shell.search.group.messages',
  irPara: 'shell.search.group.goTo',
  biblioteca: 'shell.search.group.files',
}

const PAGES: [Key, string, IconName, Key][] = [
  ['shell.search.page.home', '', 'inicio', 'shell.search.kind.page'],
  ['shell.search.page.agents', '/agentes', 'bot', 'shell.search.kind.page'],
  ['shell.search.page.tasks', '/trabalho/tarefas', 'trabalho', 'shell.search.kind.page'],
  ['shell.search.page.routines', '/trabalho/rotinas', 'relogio', 'shell.search.kind.page'],
  ['shell.search.page.files', '/biblioteca', 'arquivo', 'shell.search.kind.page'],
  ['shell.search.page.skills', '/biblioteca/habilidades', 'raio', 'shell.search.kind.page'],
  ['shell.search.page.brain', '/biblioteca/wiki', 'wiki', 'shell.search.kind.page'],
  ['shell.search.page.newAgent', '/novo', 'mais', 'shell.search.kind.action'],
  ['shell.search.page.connectApp', '/ajustes/apps', 'tomada', 'shell.search.kind.action'],
  ['shell.search.page.invite', '/ajustes/pessoas', 'pessoas', 'shell.search.kind.action'],
  ['shell.search.page.settings', '/ajustes', 'ajustes', 'shell.search.kind.settings'],
  ['shell.search.page.account', '/ajustes/conta', 'usuario', 'shell.search.kind.settings'],
  ['shell.search.page.notifications', '/ajustes/notificacoes', 'sino', 'shell.search.kind.settings'],
  ['shell.search.page.ai', '/ajustes/ia', 'ia', 'shell.search.kind.settings'],
  ['shell.search.page.apps', '/ajustes/apps', 'tomada', 'shell.search.kind.settings'],
  ['shell.search.page.machines', '/ajustes/maquinas', 'computador', 'shell.search.kind.settings'],
  ['shell.search.page.vault', '/ajustes/cofre', 'cadeado', 'shell.search.kind.settings'],
  ['shell.search.page.usage', '/ajustes/ia/uso', 'grafico', 'shell.search.kind.settings'],
  ['shell.search.page.people', '/ajustes/pessoas', 'pessoas', 'shell.search.kind.settings'],
  ['shell.search.page.audit', '/ajustes/auditoria', 'historico', 'shell.search.kind.settings'],
  ['shell.search.page.overview', '/ajustes/inicio', 'inicio', 'shell.search.kind.settings'],
  ['shell.search.page.identity', '/ajustes/workspace', 'grade', 'shell.search.kind.settings'],
  ['shell.search.page.agentDefaults', '/ajustes/comportamento', 'bot', 'shell.search.kind.settings'],
  ['shell.search.page.data', '/ajustes/workspace', 'download', 'shell.search.kind.settings'],
  ['shell.search.page.where', '/ajustes/onde', 'globo', 'shell.search.kind.settings'],
]

export function Search({ fecha }: { fecha: () => void }) {
  const { t } = useT()
  const panel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const ref = useRef<HTMLInputElement>(null)
  useFocus(() => ref.current, [])
  const [wiki, setWiki] = useState<WikiPage[]>([])
  useLoad(
    () =>
      api
        .wiki(ws)
        .then(setWiki)
        .catch(() => {}),
    [ws],
  )

  const [files, setFiles] = useState<Delivery[]>([])
  useLoad(
    () =>
      api
        .entregas(ws)
        .then(setFiles)
        .catch(() => {}),
    [ws],
  )

  const filters = useMemo(() => searchFilters(q), [q])
  const fromId = useMemo(() => {
    if (!filters.de || !panel) return undefined
    return (byName(panel.agentes, filters.de) ?? byName(panel.membros, filters.de))?.id ?? '-'
  }, [filters.de, panel])
  const inId = useMemo(() => {
    if (!filters.em || !panel) return undefined
    const channel = byName(
      panel.conversas.filter((c) => c.tipo === 'channel'),
      filters.em,
    )
    const agent = byName(panel.agentes, filters.em)
    const direct = agent && panel.conversas.find((c) => c.agenteId === agent.id && c.tipo !== 'channel')
    return (channel ?? direct)?.id ?? '-'
  }, [filters.em, panel])
  const [findings, setFindings] = useState<MessageFinding[]>([])
  const lookup = filters.texto.length >= 2
  useLoad(
    (alive) => {
      if (!lookup) return setFindings([])
      api
        .buscaMensagens(ws, filters.texto, {
          ...(fromId ? { de: fromId } : {}),
          ...(inId ? { em: inId } : {}),
        })
        .then((r) => alive() && setFindings(r))
        .catch(() => alive() && setFindings([]))
    },
    [ws, filters.texto, fromId, inId],
    { espera: lookup ? 180 : 0 },
  )
  const withFilter = Boolean(filters.de || filters.em)

  const options = useMemo(() => {
    if (!panel) return []
    const term = q.trim().toLowerCase()
    const r: {
      chave: string
      rotulo: React.ReactNode
      sub: string
      grupo: string
      icone: React.ReactNode
      faz: () => void | Promise<void>
    }[] = []
    const requestFor = panel.agentes.find(
      (a) => term.startsWith(`${a.nome.toLowerCase()},`) || term.startsWith(`${a.nome.toLowerCase()} `),
    )
    if (requestFor && term.length > requestFor.nome.length + 1) {
      const text = q
        .trim()
        .slice(requestFor.nome.length + 1)
        .trim()
      r.push({
        chave: 'pedir',
        grupo: 'pedir',
        rotulo: t('shell.search.askAgent', { name: requestFor.nome, text: text }),
        sub: t('shell.search.sendsInDirect'),
        icone: (
          <Broto
            cor={requestFor.cor}
            agenteId={requestFor.id}
            expressao={requestFor.expressao}
            tamanho={22}
          />
        ),
        faz: async () => {
          const c =
            panel.conversas.find((x) => x.agenteId === requestFor.id) ??
            (await api.conversaCom(ws, requestFor.id))
          await api.envia(ws, c.id, text)
          go(`/w/${ws}/c/${c.id}`)
        },
      })
    }
    for (const a of panel.agentes) {
      if (term && !a.nome.toLowerCase().includes(term) && !a.funcao.toLowerCase().includes(term)) continue
      r.push({
        chave: `a${a.id}`,
        grupo: 'conversas',
        rotulo: a.nome,
        sub: t('shell.search.chatSub', { role: a.funcao }),
        icone: <Broto cor={a.cor} agenteId={a.id} estado={a.estado} expressao={a.expressao} tamanho={22} />,
        faz: async () => {
          const c = panel.conversas.find((x) => x.agenteId === a.id) ?? (await api.conversaCom(ws, a.id))
          go(`/w/${ws}/c/${c.id}`)
        },
      })
    }
    for (const c of panel.conversas.filter((x) => x.tipo === 'channel')) {
      if (term && !c.nome.includes(term)) continue
      r.push({
        chave: `c${c.id}`,
        grupo: 'conversas',
        rotulo: `#${c.nome}`,
        sub: t('shell.search.channel'),
        icone: <Icon nome="hash" tamanho={18} />,
        faz: () => go(`/w/${ws}/c/${c.id}`),
      })
    }
    for (const a of files) {
      if (!term || !a.titulo.toLowerCase().includes(term)) continue
      r.push({
        chave: `f${a.id}`,
        grupo: 'biblioteca',
        rotulo: a.titulo,
        sub: [panel.agentes.find((x) => x.id === a.agenteId)?.nome, when(a.criadoEm)]
          .filter(Boolean)
          .join(' · '),
        icone: <Icon nome="arquivo" tamanho={17} />,
        faz: () => go(`/w/${ws}/biblioteca`),
      })
    }
    for (const h of panel.habilidades) {
      if (term && !`${h.nome} ${h.titulo}`.toLowerCase().includes(term.replace(/^\//, ''))) continue
      r.push({
        chave: `h${h.id}`,
        grupo: 'biblioteca',
        rotulo: `/${h.nome}`,
        sub: t('shell.search.skillSub', { title: h.titulo }),
        icone: <Icon nome="raio" tamanho={18} />,
        faz: () => go(`/w/${ws}/biblioteca/habilidades`),
      })
    }
    for (const p of wiki) {
      if (!term || !`${p.titulo} ${p.corpo}`.toLowerCase().includes(term)) continue
      r.push({
        chave: `w${p.id}`,
        grupo: 'biblioteca',
        rotulo: p.titulo,
        sub: p.resumo || t('shell.search.brain'),
        icone: <Icon nome="biblioteca" tamanho={18} />,
        faz: () => go(`/w/${ws}/biblioteca/wiki/${p.id}`),
      })
    }
    for (const [nameKey, c, i, subKey] of PAGES) {
      const n = t(nameKey)
      if (term && !n.toLowerCase().includes(term)) continue
      const perm = SECTION_PERMISSION[c.replace(/^\/ajustes\//, '')]
      if (perm && !panel?.permissoes.includes(perm)) continue
      r.push({
        chave: c || 'inicio',
        grupo: 'irPara',
        rotulo: n,
        sub: t(subKey),
        icone: <Icon nome={i} tamanho={18} />,
        faz: () => go(`/w/${ws}${c}`),
      })
    }
    for (const m of findings) {
      const conversation = panel.conversas.find((c) => c.id === m.conversaId)
      const where = !conversation
        ? ''
        : conversation.tipo === 'channel'
          ? `#${conversation.nome}`
          : (panel.agentes.find((a) => a.id === conversation.agenteId)?.nome ?? conversation.nome)
      const author = authorName(
        { autorTipo: m.autorTipo, autorId: m.autorId } as Parameters<typeof authorName>[0],
        panel.agentes,
        panel.membros,
      )
      r.push({
        chave: `m${m.id}`,
        grupo: 'mensagens',
        rotulo: (
          <span className="trecho-busca">
            {snippetPieces(m.trecho).map((p, i) =>
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed pieces of a snippet
              p.achado ? <mark key={i}>{p.texto}</mark> : <span key={i}>{p.texto}</span>,
            )}
          </span>
        ),
        sub: [author, where, when(m.criadoEm)].filter(Boolean).join(' · '),
        icone: <Icon nome="conversa" tamanho={18} />,
        faz: () => go(`/w/${ws}/c/${m.conversaId}?m=${encodeURIComponent(m.threadId ?? m.id)}`),
      })
    }
    const main = panel.agentes.find((a) => a.id === panel.workspace.ajustes.principalId) ?? panel.agentes[0]
    if (term && !requestFor && !withFilter && main && term.length > 3) {
      r.push({
        chave: 'pedir-principal',
        grupo: 'pedir',
        rotulo: t('shell.search.askAgent', { name: main.nome, text: q.trim() }),
        sub: t('shell.search.sendsInDirect'),
        icone: <Broto cor={main.cor} agenteId={main.id} expressao={main.expressao} tamanho={22} />,
        faz: async () => {
          const c =
            panel.conversas.find((x) => x.agenteId === main.id) ?? (await api.conversaCom(ws, main.id))
          await api.envia(ws, c.id, q.trim())
          go(`/w/${ws}/c/${c.id}`)
        },
      })
    }
    const limit: Record<string, number> = term
      ? withFilter
        ? { mensagens: 20 }
        : { pedir: 2, conversas: 6, mensagens: 8, biblioteca: 5, irPara: 6 }
      : { conversas: 6, irPara: 7 }
    const order = ['pedir', 'conversas', 'biblioteca', 'mensagens', 'irPara']
    return order.flatMap((g) => r.filter((x) => x.grupo === g).slice(0, limit[g] ?? 0))
  }, [panel, q, ws, wiki, files, findings, withFilter, t])

  const withoutFinding = Boolean(q.trim()) && options.every((o) => o.grupo === 'pedir')
  const main = panel?.agentes.find((a) => a.id === panel.workspace.ajustes.principalId) ?? panel?.agentes[0]
  const filter = (prefix: string) => {
    setQ((v) => `${v.trimEnd()} ${prefix}`.trimStart())
    setSel(0)
    ref.current?.focus()
  }

  const choose = async (i: number) => {
    const o = options[i]
    if (!o) return
    await o.faz()
    fecha()
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: clicking outside closes; the keyboard closes with Esc
    <div className="fundo-modal" onMouseDown={(e) => e.target === e.currentTarget && fecha()}>
      <dialog open className="busca" aria-label={t('shell.search.label')}>
        <div className="busca-topo">
          <Icon nome="busca" tamanho={18} />
          <input
            ref={ref}
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setSel(0)
            }}
            placeholder={t('shell.search.placeholder')}
            aria-label={t('shell.search.label')}
            onKeyDown={(e) => {
              if (e.key === 'Escape') fecha()
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setSel((s) => Math.min(options.length - 1, s + 1))
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault()
                setSel((s) => Math.max(0, s - 1))
              }
              if (e.key === 'Enter') {
                e.preventDefault()
                choose(sel)
              }
            }}
          />
          <kbd>{t('shell.search.esc')}</kbd>
        </div>
        {withoutFinding && (
          <div className="busca-vazia">
            {main && <Broto cor={main.cor} agenteId={main.id} expressao={main.expressao} tamanho={40} />}
            <strong>{t('shell.search.nothing')}</strong>
            <span>{t('shell.search.nothingHint')}</span>
          </div>
        )}
        <ul>
          {options.map((o, i) => (
            <li key={o.chave}>
              {o.grupo !== options[i - 1]?.grupo && (
                <p className="busca-grupo">{t(GROUPS[o.grupo] as Key)}</p>
              )}
              <button
                type="button"
                className={i === sel ? 'sel' : ''}
                onMouseEnter={() => setSel(i)}
                onClick={() => choose(i)}
              >
                <span className="busca-icone" aria-hidden="true">
                  {o.icone}
                </span>
                <span className="item-nome">{o.rotulo}</span>
                <span className="busca-sub">{o.sub}</span>
                {i === sel && (
                  <span className="busca-tecla" aria-hidden="true">
                    ↵
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
        <footer className="busca-pe">
          <span>
            <span className="busca-tecla" aria-hidden="true">
              ↑
            </span>
            <span className="busca-tecla" aria-hidden="true">
              ↓
            </span>
            {t('shell.search.foot.choose')}
          </span>
          <span>
            <span className="busca-tecla" aria-hidden="true">
              ↵
            </span>
            {t(options[sel]?.grupo === 'pedir' ? 'shell.search.foot.ask' : 'shell.search.foot.open')}
          </span>
          <span>
            <span className="busca-tecla" aria-hidden="true">
              {t('shell.search.esc')}
            </span>
            {t('shell.search.foot.close')}
          </span>
          <span className="espaco" />
          <button type="button" aria-label={t('shell.search.foot.byAuthor')} onClick={() => filter('de:')}>
            de:
          </button>
          <button type="button" aria-label={t('shell.search.foot.byPlace')} onClick={() => filter('em:')}>
            em:
          </button>
        </footer>
      </dialog>
    </div>
  )
}
