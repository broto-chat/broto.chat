import type { Agent, Approval, Conversation, Id, InboxItem, Risk, Run } from '@broto/types'
import {
  BROTO_HATS,
  NOTCH_AGENT_COLORS,
  NOTCH_LIMITS,
  type NotchDecisionResult,
  type NotchRequest,
  type NotchRisk,
} from '@broto/types'

const RISCO_DO_NOTCH: Record<Risk, NotchRisk> = { low: 'baixo', medium: 'medio', high: 'alto' }

const SO_NO_APP = /^(cofre_|rodar_comando$)/

const VERSAO = /^[A-Za-z0-9_-]{1,64}$/

export const VERSAO_AUSENTE = 'sem-versao'
const ID = /^[A-Za-z0-9_.:-]{1,128}$/

export function linha(texto: string, max: number): string {
  let s = ''
  for (const c of texto) s += c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f ? ' ' : c
  s = s.replace(/\s+/g, ' ').trim()
  return s.length > max ? `${s.slice(0, max - 1)}…` : s
}

export interface NotchAppearance {
  cor?: string
  chapeu?: string
}

export function notchAppearance(agent: NotchAppearance | undefined): NotchAppearance {
  const cor = agent?.cor
  const chapeu = agent?.chapeu
  return {
    ...(cor && (NOTCH_AGENT_COLORS as readonly string[]).includes(cor) ? { cor } : {}),
    ...(chapeu && chapeu !== 'nenhum' && (BROTO_HATS as readonly string[]).includes(chapeu)
      ? { chapeu }
      : {}),
  }
}

export function soNoApp(ap: Pick<Approval, 'risco' | 'irreversivel' | 'ferramenta' | 'versao'>): boolean {
  return (
    ap.risco === 'high' ||
    Boolean(ap.irreversivel) ||
    SO_NO_APP.test(ap.ferramenta) ||
    !VERSAO.test(ap.versao ?? '')
  )
}

export function pedidoDoNotch(
  ap: Approval,
  nomeDoAgente: string,
  appearance?: NotchAppearance,
): NotchRequest | null {
  if (ap.estado !== 'pending' || !ID.test(ap.id)) return null
  const texto = linha(ap.titulo, NOTCH_LIMITS.texto)
  const agente = linha(nomeDoAgente, NOTCH_LIMITS.nome)
  if (!texto || !agente) return null
  const alto = soNoApp(ap)
  return {
    id: ap.id,
    versao: VERSAO.test(ap.versao ?? '') ? (ap.versao as string) : VERSAO_AUSENTE,
    agente,
    texto,
    risco: alto ? 'alto' : RISCO_DO_NOTCH[ap.risco],
    tipo: 'aprovacao',
    ...notchAppearance(appearance),
  }
}

export function pedidosDaCaixa(
  itens: InboxItem[],
  agentes: Map<Id, { nome: string } & NotchAppearance>,
): NotchRequest[] {
  const lista: NotchRequest[] = []
  for (const i of itens) {
    if (!i.pendente || i.tipo === 'aprovacao' || i.alvo.tela === 'aprovar') continue
    const ag = i.agenteId ? agentes.get(i.agenteId) : undefined
    const agente = linha(ag?.nome ?? i.autor, NOTCH_LIMITS.nome)
    const texto = linha(i.titulo || i.texto, NOTCH_LIMITS.texto)
    if (!agente || !texto) continue
    const base = {
      versao: VERSAO_AUSENTE,
      agente,
      texto,
      risco: 'baixo' as const,
      ...notchAppearance(ag),
    }
    const opcoes =
      i.acao?.tipo === 'escolhas'
        ? i.acao.opcoes.map((o) => linha(o, NOTCH_LIMITS.opcao)).filter(Boolean)
        : []
    if (
      i.acao?.tipo === 'escolhas' &&
      ID.test(i.acao.mensagemId) &&
      opcoes.length > 0 &&
      opcoes.length <= NOTCH_LIMITS.opcoes
    )
      lista.push({ ...base, id: i.acao.mensagemId, tipo: 'pergunta', opcoes })
    else {
      const id = i.chave.slice(0, 128)
      if (ID.test(id)) lista.push({ ...base, id, tipo: 'abrir' })
    }
  }
  return lista
}

export type Busca = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<{
  status: number
  json: () => Promise<unknown>
}>

interface ContaResposta {
  pessoa: unknown
  workspaces?: { id: Id }[]
}

export interface FotoDoNotch {
  workspaces: Id[]
  agentes: (Pick<Agent, 'id' | 'nome' | 'pausado' | 'cor' | 'chapeu'> & { workspaceId: Id })[]
  pedidos: NotchRequest[]
  daCaixa: Map<Id, NotchRequest[]>
  bracos: Map<Id, Id>
  execucoes: Run[]
}

export class ServidorDoNotch {
  private wsDoPedido = new Map<Id, Id>()

  constructor(
    private readonly origem: string,
    private readonly busca: Busca,
  ) {}

  urlApi(caminho: string) {
    return this.url(caminho)
  }

  workspaceDe(pedidoId: Id): Id | undefined {
    return this.wsDoPedido.get(pedidoId)
  }

  lembra(pedidoId: Id, workspaceId: Id) {
    this.wsDoPedido.set(pedidoId, workspaceId)
  }

  private url(caminho: string) {
    return `${this.origem.replace(/\/+$/, '')}/api${caminho}`
  }

  async pendentes(): Promise<NotchRequest[]> {
    const rc = await this.busca(this.url('/account'))
    if (rc.status !== 200) throw new Error(`conta ${rc.status}`)
    const conta = (await rc.json()) as ContaResposta
    if (!conta.pessoa) return []
    const lista: NotchRequest[] = []
    const ws = new Map<Id, Id>()
    for (const w of conta.workspaces ?? []) {
      const base = `/w/${encodeURIComponent(w.id)}`
      const [ra, rg] = await Promise.all([
        this.busca(this.url(`${base}/approvals?estado=pending`)),
        this.busca(this.url(`${base}/agents`)),
      ])
      if (ra.status !== 200 || rg.status !== 200) throw new Error(`approvals ${ra.status}/${rg.status}`)
      const aps = (await ra.json()) as Approval[]
      const nomes = new Map(((await rg.json()) as { id: Id; nome: string }[]).map((a) => [a.id, a.nome]))
      for (const ap of aps) {
        const p = pedidoDoNotch(ap, nomes.get(ap.agenteId) ?? 'Agente')
        if (!p) continue
        lista.push(p)
        ws.set(p.id, w.id)
      }
    }
    this.wsDoPedido = ws
    return lista.slice(0, NOTCH_LIMITS.pedidos)
  }

  async foto(): Promise<FotoDoNotch> {
    const rc = await this.busca(this.url('/account'))
    if (rc.status !== 200) throw new Error(`conta ${rc.status}`)
    const conta = (await rc.json()) as ContaResposta
    const foto: FotoDoNotch = {
      workspaces: [],
      agentes: [],
      pedidos: [],
      execucoes: [],
      daCaixa: new Map(),
      bracos: new Map(),
    }
    if (!conta.pessoa) return foto
    const ws = new Map<Id, Id>()
    for (const w of conta.workspaces ?? []) {
      const base = `/w/${encodeURIComponent(w.id)}`
      const [ra, rg, re, rw] = await Promise.all([
        this.busca(this.url(`${base}/approvals?estado=pending`)),
        this.busca(this.url(`${base}/agents`)),
        this.busca(this.url(`${base}/runs?estados=queued,running,waiting`)),
        this.busca(this.url(base)),
      ])
      if (ra.status !== 200 || rg.status !== 200 || re.status !== 200)
        throw new Error(`foto ${ra.status}/${rg.status}/${re.status}`)
      const aps = (await ra.json()) as Approval[]
      const agentes = (await rg.json()) as Agent[]
      const porId = new Map(agentes.map((a) => [a.id, a]))
      foto.workspaces.push(w.id)
      for (const a of agentes)
        foto.agentes.push({
          id: a.id,
          nome: a.nome,
          pausado: a.pausado,
          cor: a.cor,
          chapeu: a.chapeu,
          workspaceId: w.id,
        })
      for (const ap of aps) {
        const ag = porId.get(ap.agenteId)
        const p = pedidoDoNotch(ap, ag?.nome ?? 'Agente', ag)
        if (!p) continue
        foto.pedidos.push(p)
        ws.set(p.id, w.id)
      }
      foto.execucoes.push(...((await re.json()) as Run[]))
      if (rw.status === 200) {
        const principal = ((await rw.json()) as { workspace?: { ajustes?: { principalId?: Id | null } } })
          .workspace?.ajustes?.principalId
        const ag = principal ? porId.get(principal) : undefined
        if (ag && !ag.arquivado) foto.bracos.set(w.id, ag.id)
      }
      const extras = await this.daCaixa(w.id, porId)
      if (extras) foto.daCaixa.set(w.id, extras)
    }
    this.wsDoPedido = ws
    for (const [w, lista] of foto.daCaixa) for (const p of lista) this.wsDoPedido.set(p.id, w)
    return foto
  }

  async daCaixa(
    ws: Id,
    agentes: Map<Id, { nome: string } & NotchAppearance>,
  ): Promise<NotchRequest[] | null> {
    let r: { status: number; json: () => Promise<unknown> }
    try {
      r = await this.busca(this.url(`/w/${encodeURIComponent(ws)}/inbox`))
    } catch {
      return null
    }
    if (r.status !== 200) return null
    const caixa = (await r.json()) as { itens?: InboxItem[] }
    const lista = pedidosDaCaixa(caixa.itens ?? [], agentes)
    for (const p of lista) this.wsDoPedido.set(p.id, ws)
    return lista
  }

  async responde(id: Id, opcao: number): Promise<NotchDecisionResult> {
    const ws = this.wsDoPedido.get(id)
    if (!ws) return 'mudou'
    let r: { status: number }
    try {
      r = await this.busca(
        this.url(`/w/${encodeURIComponent(ws)}/messages/${encodeURIComponent(id)}/choice`),
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ opcao }),
        },
      )
    } catch {
      return 'erro'
    }
    if (r.status >= 200 && r.status < 300) return 'feita'
    if (r.status === 409 || r.status === 404) return 'mudou'
    return 'erro'
  }

  async fala(ws: Id, texto: string): Promise<Id | null> {
    try {
      const base = `/w/${encodeURIComponent(ws)}`
      const rc = await this.busca(this.url(`${base}/quick-conversation`), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      })
      if (rc.status !== 200 && rc.status !== 201) return null
      const conversa = (await rc.json()) as Pick<Conversation, 'id'>
      if (!conversa?.id) return null
      const rm = await this.busca(
        this.url(`${base}/conversations/${encodeURIComponent(conversa.id)}/messages`),
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ texto, onde: 'notch' }),
        },
      )
      return rm.status >= 200 && rm.status < 300 ? conversa.id : null
    } catch {
      return null
    }
  }

  async decide(id: Id, decisao: 'approved' | 'declined', versao: string): Promise<NotchDecisionResult> {
    const ws = this.wsDoPedido.get(id)
    if (!ws) return 'mudou'
    if (versao === VERSAO_AUSENTE || !VERSAO.test(versao)) return 'erro'
    let r: { status: number }
    try {
      r = await this.busca(this.url(`/w/${encodeURIComponent(ws)}/approvals/${encodeURIComponent(id)}`), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decisao, versao, onde: 'notch', metodo: 'tap' }),
      })
    } catch {
      return 'erro'
    }
    if (r.status >= 200 && r.status < 300) return 'feita'
    if (r.status === 409) return 'mudou'
    return 'erro'
  }
}
