import type { Delivery, WikiPage } from '@broto/types'
import { useMemo, useRef, useState } from 'react'
import { type AchadoMensagem, api } from '../cliente/api'
import { vai } from '../cliente/rota'
import { useEstado } from '../cliente/store'
import { type Chave, useT } from '../comum/i18n'
import { nomeDoAutor } from '../comum/pecas'
import { PERMISSAO_DA_SECAO } from '../comum/permissoesDasSecoes'
import { useCarrega } from '../ganchos/carga'
import { useFoco } from '../ganchos/dom'
import { Broto } from '../primitivas/Broto'
import { quando } from '../primitivas/base'
import { Icone, type NomeIcone } from '../primitivas/Icone'
import { filtrosDaBusca, pedacosDoTrecho, porNome } from './buscaFiltros'

const GRUPOS: Record<string, Chave> = {
  pedir: 'shell.search.group.ask',
  conversas: 'shell.search.group.chats',
  mensagens: 'shell.search.group.messages',
  irPara: 'shell.search.group.goTo',
  biblioteca: 'shell.search.group.files',
}

const PAGINAS: [Chave, string, NomeIcone, Chave][] = [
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

export function Busca({ fecha }: { fecha: () => void }) {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const ref = useRef<HTMLInputElement>(null)
  useFoco(() => ref.current, [])
  const [wiki, setWiki] = useState<WikiPage[]>([])
  useCarrega(
    () =>
      api
        .wiki(ws)
        .then(setWiki)
        .catch(() => {}),
    [ws],
  )

  const [arquivos, setArquivos] = useState<Delivery[]>([])
  useCarrega(
    () =>
      api
        .entregas(ws)
        .then(setArquivos)
        .catch(() => {}),
    [ws],
  )

  const filtros = useMemo(() => filtrosDaBusca(q), [q])
  const deId = useMemo(() => {
    if (!filtros.de || !painel) return undefined
    return (porNome(painel.agentes, filtros.de) ?? porNome(painel.membros, filtros.de))?.id ?? '-'
  }, [filtros.de, painel])
  const emId = useMemo(() => {
    if (!filtros.em || !painel) return undefined
    const canal = porNome(
      painel.conversas.filter((c) => c.tipo === 'channel'),
      filtros.em,
    )
    const agente = porNome(painel.agentes, filtros.em)
    const direta = agente && painel.conversas.find((c) => c.agenteId === agente.id && c.tipo !== 'channel')
    return (canal ?? direta)?.id ?? '-'
  }, [filtros.em, painel])
  const [achados, setAchados] = useState<AchadoMensagem[]>([])
  const procura = filtros.texto.length >= 2
  useCarrega(
    (vivo) => {
      if (!procura) return setAchados([])
      api
        .buscaMensagens(ws, filtros.texto, { ...(deId ? { de: deId } : {}), ...(emId ? { em: emId } : {}) })
        .then((r) => vivo() && setAchados(r))
        .catch(() => vivo() && setAchados([]))
    },
    [ws, filtros.texto, deId, emId],
    { espera: procura ? 180 : 0 },
  )
  const comFiltro = Boolean(filtros.de || filtros.em)

  const opcoes = useMemo(() => {
    if (!painel) return []
    const termo = q.trim().toLowerCase()
    const r: {
      chave: string
      rotulo: React.ReactNode
      sub: string
      grupo: string
      icone: React.ReactNode
      faz: () => void | Promise<void>
    }[] = []
    const pedidoPara = painel.agentes.find(
      (a) => termo.startsWith(`${a.nome.toLowerCase()},`) || termo.startsWith(`${a.nome.toLowerCase()} `),
    )
    if (pedidoPara && termo.length > pedidoPara.nome.length + 1) {
      const texto = q
        .trim()
        .slice(pedidoPara.nome.length + 1)
        .trim()
      r.push({
        chave: 'pedir',
        grupo: 'pedir',
        rotulo: t('shell.search.askAgent', { name: pedidoPara.nome, text: texto }),
        sub: t('shell.search.sendsInDirect'),
        icone: (
          <Broto
            cor={pedidoPara.cor}
            agenteId={pedidoPara.id}
            expressao={pedidoPara.expressao}
            tamanho={22}
          />
        ),
        faz: async () => {
          const c =
            painel.conversas.find((x) => x.agenteId === pedidoPara.id) ??
            (await api.conversaCom(ws, pedidoPara.id))
          await api.envia(ws, c.id, texto)
          vai(`/w/${ws}/c/${c.id}`)
        },
      })
    }
    for (const a of painel.agentes) {
      if (termo && !a.nome.toLowerCase().includes(termo) && !a.funcao.toLowerCase().includes(termo)) continue
      r.push({
        chave: `a${a.id}`,
        grupo: 'conversas',
        rotulo: a.nome,
        sub: t('shell.search.chatSub', { role: a.funcao }),
        icone: <Broto cor={a.cor} agenteId={a.id} estado={a.estado} expressao={a.expressao} tamanho={22} />,
        faz: async () => {
          const c = painel.conversas.find((x) => x.agenteId === a.id) ?? (await api.conversaCom(ws, a.id))
          vai(`/w/${ws}/c/${c.id}`)
        },
      })
    }
    for (const c of painel.conversas.filter((x) => x.tipo === 'channel')) {
      if (termo && !c.nome.includes(termo)) continue
      r.push({
        chave: `c${c.id}`,
        grupo: 'conversas',
        rotulo: `#${c.nome}`,
        sub: t('shell.search.channel'),
        icone: <Icone nome="hash" tamanho={18} />,
        faz: () => vai(`/w/${ws}/c/${c.id}`),
      })
    }
    for (const a of arquivos) {
      if (!termo || !a.titulo.toLowerCase().includes(termo)) continue
      r.push({
        chave: `f${a.id}`,
        grupo: 'biblioteca',
        rotulo: a.titulo,
        sub: [painel.agentes.find((x) => x.id === a.agenteId)?.nome, quando(a.criadoEm)]
          .filter(Boolean)
          .join(' · '),
        icone: <Icone nome="arquivo" tamanho={17} />,
        faz: () => vai(`/w/${ws}/biblioteca`),
      })
    }
    for (const h of painel.habilidades) {
      if (termo && !`${h.nome} ${h.titulo}`.toLowerCase().includes(termo.replace(/^\//, ''))) continue
      r.push({
        chave: `h${h.id}`,
        grupo: 'biblioteca',
        rotulo: `/${h.nome}`,
        sub: t('shell.search.skillSub', { title: h.titulo }),
        icone: <Icone nome="raio" tamanho={18} />,
        faz: () => vai(`/w/${ws}/biblioteca/habilidades`),
      })
    }
    for (const p of wiki) {
      if (!termo || !`${p.titulo} ${p.corpo}`.toLowerCase().includes(termo)) continue
      r.push({
        chave: `w${p.id}`,
        grupo: 'biblioteca',
        rotulo: p.titulo,
        sub: p.resumo || t('shell.search.brain'),
        icone: <Icone nome="biblioteca" tamanho={18} />,
        faz: () => vai(`/w/${ws}/biblioteca/wiki/${p.id}`),
      })
    }
    for (const [chaveNome, c, i, chaveSub] of PAGINAS) {
      const n = t(chaveNome)
      if (termo && !n.toLowerCase().includes(termo)) continue
      const perm = PERMISSAO_DA_SECAO[c.replace(/^\/ajustes\//, '')]
      if (perm && !painel?.permissoes.includes(perm)) continue
      r.push({
        chave: c || 'inicio',
        grupo: 'irPara',
        rotulo: n,
        sub: t(chaveSub),
        icone: <Icone nome={i} tamanho={18} />,
        faz: () => vai(`/w/${ws}${c}`),
      })
    }
    for (const m of achados) {
      const conv = painel.conversas.find((c) => c.id === m.conversaId)
      const onde = !conv
        ? ''
        : conv.tipo === 'channel'
          ? `#${conv.nome}`
          : (painel.agentes.find((a) => a.id === conv.agenteId)?.nome ?? conv.nome)
      const autor = nomeDoAutor(
        { autorTipo: m.autorTipo, autorId: m.autorId } as Parameters<typeof nomeDoAutor>[0],
        painel.agentes,
        painel.membros,
      )
      r.push({
        chave: `m${m.id}`,
        grupo: 'mensagens',
        rotulo: (
          <span className="trecho-busca">
            {pedacosDoTrecho(m.trecho).map((p, i) =>
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed pieces of a snippet
              p.achado ? <mark key={i}>{p.texto}</mark> : <span key={i}>{p.texto}</span>,
            )}
          </span>
        ),
        sub: [autor, onde, quando(m.criadoEm)].filter(Boolean).join(' · '),
        icone: <Icone nome="conversa" tamanho={18} />,
        faz: () => vai(`/w/${ws}/c/${m.conversaId}?m=${encodeURIComponent(m.threadId ?? m.id)}`),
      })
    }
    const principal =
      painel.agentes.find((a) => a.id === painel.workspace.ajustes.principalId) ?? painel.agentes[0]
    if (termo && !pedidoPara && !comFiltro && principal && termo.length > 3) {
      r.push({
        chave: 'pedir-principal',
        grupo: 'pedir',
        rotulo: t('shell.search.askAgent', { name: principal.nome, text: q.trim() }),
        sub: t('shell.search.sendsInDirect'),
        icone: (
          <Broto cor={principal.cor} agenteId={principal.id} expressao={principal.expressao} tamanho={22} />
        ),
        faz: async () => {
          const c =
            painel.conversas.find((x) => x.agenteId === principal.id) ??
            (await api.conversaCom(ws, principal.id))
          await api.envia(ws, c.id, q.trim())
          vai(`/w/${ws}/c/${c.id}`)
        },
      })
    }
    const limite: Record<string, number> = termo
      ? comFiltro
        ? { mensagens: 20 }
        : { pedir: 2, conversas: 6, mensagens: 8, biblioteca: 5, irPara: 6 }
      : { conversas: 6, irPara: 7 }
    const ordem = ['pedir', 'conversas', 'biblioteca', 'mensagens', 'irPara']
    return ordem.flatMap((g) => r.filter((x) => x.grupo === g).slice(0, limite[g] ?? 0))
  }, [painel, q, ws, wiki, arquivos, achados, comFiltro, t])

  const semAchado = Boolean(q.trim()) && opcoes.every((o) => o.grupo === 'pedir')
  const principal =
    painel?.agentes.find((a) => a.id === painel.workspace.ajustes.principalId) ?? painel?.agentes[0]
  const filtra = (prefixo: string) => {
    setQ((v) => `${v.trimEnd()} ${prefixo}`.trimStart())
    setSel(0)
    ref.current?.focus()
  }

  const escolhe = async (i: number) => {
    const o = opcoes[i]
    if (!o) return
    await o.faz()
    fecha()
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: clicking outside closes; the keyboard closes with Esc
    <div className="fundo-modal" onMouseDown={(e) => e.target === e.currentTarget && fecha()}>
      <dialog open className="busca" aria-label={t('shell.search.label')}>
        <div className="busca-topo">
          <Icone nome="busca" tamanho={18} />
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
                setSel((s) => Math.min(opcoes.length - 1, s + 1))
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault()
                setSel((s) => Math.max(0, s - 1))
              }
              if (e.key === 'Enter') {
                e.preventDefault()
                escolhe(sel)
              }
            }}
          />
          <kbd>{t('shell.search.esc')}</kbd>
        </div>
        {semAchado && (
          <div className="busca-vazia">
            {principal && (
              <Broto
                cor={principal.cor}
                agenteId={principal.id}
                expressao={principal.expressao}
                tamanho={40}
              />
            )}
            <strong>{t('shell.search.nothing')}</strong>
            <span>{t('shell.search.nothingHint')}</span>
          </div>
        )}
        <ul>
          {opcoes.map((o, i) => (
            <li key={o.chave}>
              {o.grupo !== opcoes[i - 1]?.grupo && (
                <p className="busca-grupo">{t(GRUPOS[o.grupo] as Chave)}</p>
              )}
              <button
                type="button"
                className={i === sel ? 'sel' : ''}
                onMouseEnter={() => setSel(i)}
                onClick={() => escolhe(i)}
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
            {t(opcoes[sel]?.grupo === 'pedir' ? 'shell.search.foot.ask' : 'shell.search.foot.open')}
          </span>
          <span>
            <span className="busca-tecla" aria-hidden="true">
              {t('shell.search.esc')}
            </span>
            {t('shell.search.foot.close')}
          </span>
          <span className="espaco" />
          <button type="button" aria-label={t('shell.search.foot.byAuthor')} onClick={() => filtra('de:')}>
            de:
          </button>
          <button type="button" aria-label={t('shell.search.foot.byPlace')} onClick={() => filtra('em:')}>
            em:
          </button>
        </footer>
      </dialog>
    </div>
  )
}
