import type { Agent, Approval, Conversation, Id, InboxItem, Risk, Run } from '@broto/types'
import {
  BROTO_HATS,
  NOTCH_AGENT_COLORS,
  NOTCH_LIMITS,
  type NotchDecisionResult,
  type NotchRequest,
  type NotchRisk,
} from '@broto/types'

const NOTCH_RISK: Record<Risk, NotchRisk> = { low: 'baixo', medium: 'medio', high: 'alto' }

const APP_ONLY = /^(cofre_|rodar_comando$)/

const VERSION = /^[A-Za-z0-9_-]{1,64}$/

export const ABSENT_VERSION = 'sem-versao'
const ID = /^[A-Za-z0-9_.:-]{1,128}$/

export function line(text: string, max: number): string {
  let s = ''
  for (const c of text) s += c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f ? ' ' : c
  s = s.replace(/\s+/g, ' ').trim()
  return s.length > max ? `${s.slice(0, max - 1)}…` : s
}

export interface NotchAppearance {
  cor?: string
  chapeu?: string
}

export function notchAppearance(agent: NotchAppearance | undefined): NotchAppearance {
  const color = agent?.cor
  const hat = agent?.chapeu
  return {
    ...(color && (NOTCH_AGENT_COLORS as readonly string[]).includes(color) ? { cor: color } : {}),
    ...(hat && hat !== 'nenhum' && (BROTO_HATS as readonly string[]).includes(hat) ? { chapeu: hat } : {}),
  }
}

export function appOnly(
  approval: Pick<Approval, 'risco' | 'irreversivel' | 'ferramenta' | 'versao'>,
): boolean {
  return (
    approval.risco === 'high' ||
    Boolean(approval.irreversivel) ||
    APP_ONLY.test(approval.ferramenta) ||
    !VERSION.test(approval.versao ?? '')
  )
}

export function notchRequest(
  approval: Approval,
  agentName: string,
  appearance?: NotchAppearance,
): NotchRequest | null {
  if (approval.estado !== 'pending' || !ID.test(approval.id)) return null
  const text = line(approval.titulo, NOTCH_LIMITS.texto)
  const agent = line(agentName, NOTCH_LIMITS.nome)
  if (!text || !agent) return null
  const alto = appOnly(approval)
  return {
    id: approval.id,
    versao: VERSION.test(approval.versao ?? '') ? (approval.versao as string) : ABSENT_VERSION,
    agente: agent,
    texto: text,
    risco: alto ? 'alto' : NOTCH_RISK[approval.risco],
    tipo: 'aprovacao',
    ...notchAppearance(appearance),
  }
}

export function inboxRequests(
  items: InboxItem[],
  agents: Map<Id, { nome: string } & NotchAppearance>,
): NotchRequest[] {
  const list: NotchRequest[] = []
  for (const i of items) {
    if (!i.pendente || i.tipo === 'aprovacao' || i.alvo.tela === 'aprovar') continue
    const agentEntry = i.agenteId ? agents.get(i.agenteId) : undefined
    const agent = line(agentEntry?.nome ?? i.autor, NOTCH_LIMITS.nome)
    const text = line(i.titulo || i.texto, NOTCH_LIMITS.texto)
    if (!agent || !text) continue
    const base = {
      versao: ABSENT_VERSION,
      agente: agent,
      texto: text,
      risco: 'baixo' as const,
      ...notchAppearance(agentEntry),
    }
    const options =
      i.acao?.tipo === 'escolhas' ? i.acao.opcoes.map((o) => line(o, NOTCH_LIMITS.opcao)).filter(Boolean) : []
    if (
      i.acao?.tipo === 'escolhas' &&
      ID.test(i.acao.mensagemId) &&
      options.length > 0 &&
      options.length <= NOTCH_LIMITS.opcoes
    )
      list.push({ ...base, id: i.acao.mensagemId, tipo: 'pergunta', opcoes: options })
    else {
      const id = i.chave.slice(0, 128)
      if (ID.test(id)) list.push({ ...base, id, tipo: 'abrir' })
    }
  }
  return list
}

export type Search = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<{
  status: number
  json: () => Promise<unknown>
}>

interface ResponseAccount {
  pessoa: unknown
  workspaces?: { id: Id }[]
}

export interface NotchPhoto {
  workspaces: Id[]
  agentes: (Pick<Agent, 'id' | 'nome' | 'pausado' | 'cor' | 'chapeu'> & { workspaceId: Id })[]
  pedidos: NotchRequest[]
  daCaixa: Map<Id, NotchRequest[]>
  bracos: Map<Id, Id>
  execucoes: Run[]
}

export class NotchServer {
  private wsDoPedido = new Map<Id, Id>()

  constructor(
    private readonly origem: string,
    private readonly busca: Search,
  ) {}

  urlApi(path: string) {
    return this.url(path)
  }

  workspaceOf(requestId: Id): Id | undefined {
    return this.wsDoPedido.get(requestId)
  }

  remember(requestId: Id, workspaceId: Id) {
    this.wsDoPedido.set(requestId, workspaceId)
  }

  private url(path: string) {
    return `${this.origem.replace(/\/+$/, '')}/api${path}`
  }

  async pending(): Promise<NotchRequest[]> {
    const rc = await this.busca(this.url('/account'))
    if (rc.status !== 200) throw new Error(`conta ${rc.status}`)
    const account = (await rc.json()) as ResponseAccount
    if (!account.pessoa) return []
    const list: NotchRequest[] = []
    const ws = new Map<Id, Id>()
    for (const w of account.workspaces ?? []) {
      const base = `/w/${encodeURIComponent(w.id)}`
      const [ra, rg] = await Promise.all([
        this.busca(this.url(`${base}/approvals?estado=pending`)),
        this.busca(this.url(`${base}/agents`)),
      ])
      if (ra.status !== 200 || rg.status !== 200) throw new Error(`approvals ${ra.status}/${rg.status}`)
      const apps = (await ra.json()) as Approval[]
      const names = new Map(((await rg.json()) as { id: Id; nome: string }[]).map((a) => [a.id, a.nome]))
      for (const approval of apps) {
        const p = notchRequest(approval, names.get(approval.agenteId) ?? 'Agente')
        if (!p) continue
        list.push(p)
        ws.set(p.id, w.id)
      }
    }
    this.wsDoPedido = ws
    return list.slice(0, NOTCH_LIMITS.pedidos)
  }

  async photo(): Promise<NotchPhoto> {
    const rc = await this.busca(this.url('/account'))
    if (rc.status !== 200) throw new Error(`conta ${rc.status}`)
    const account = (await rc.json()) as ResponseAccount
    const photo: NotchPhoto = {
      workspaces: [],
      agentes: [],
      pedidos: [],
      execucoes: [],
      daCaixa: new Map(),
      bracos: new Map(),
    }
    if (!account.pessoa) return photo
    const ws = new Map<Id, Id>()
    for (const w of account.workspaces ?? []) {
      const base = `/w/${encodeURIComponent(w.id)}`
      const [ra, rg, re, rw] = await Promise.all([
        this.busca(this.url(`${base}/approvals?estado=pending`)),
        this.busca(this.url(`${base}/agents`)),
        this.busca(this.url(`${base}/runs?estados=queued,running,waiting`)),
        this.busca(this.url(base)),
      ])
      if (ra.status !== 200 || rg.status !== 200 || re.status !== 200)
        throw new Error(`foto ${ra.status}/${rg.status}/${re.status}`)
      const apps = (await ra.json()) as Approval[]
      const agents = (await rg.json()) as Agent[]
      const byId = new Map(agents.map((a) => [a.id, a]))
      photo.workspaces.push(w.id)
      for (const a of agents)
        photo.agentes.push({
          id: a.id,
          nome: a.nome,
          pausado: a.pausado,
          cor: a.cor,
          chapeu: a.chapeu,
          workspaceId: w.id,
        })
      for (const approval of apps) {
        const agentEntry = byId.get(approval.agenteId)
        const p = notchRequest(approval, agentEntry?.nome ?? 'Agente', agentEntry)
        if (!p) continue
        photo.pedidos.push(p)
        ws.set(p.id, w.id)
      }
      photo.execucoes.push(...((await re.json()) as Run[]))
      if (rw.status === 200) {
        const main = ((await rw.json()) as { workspace?: { ajustes?: { principalId?: Id | null } } })
          .workspace?.ajustes?.principalId
        const agentEntry = main ? byId.get(main) : undefined
        if (agentEntry && !agentEntry.arquivado) photo.bracos.set(w.id, agentEntry.id)
      }
      const extra = await this.ofInbox(w.id, byId)
      if (extra) photo.daCaixa.set(w.id, extra)
    }
    this.wsDoPedido = ws
    for (const [w, list] of photo.daCaixa) for (const p of list) this.wsDoPedido.set(p.id, w)
    return photo
  }

  async ofInbox(ws: Id, agents: Map<Id, { nome: string } & NotchAppearance>): Promise<NotchRequest[] | null> {
    let r: { status: number; json: () => Promise<unknown> }
    try {
      r = await this.busca(this.url(`/w/${encodeURIComponent(ws)}/inbox`))
    } catch {
      return null
    }
    if (r.status !== 200) return null
    const inbox = (await r.json()) as { itens?: InboxItem[] }
    const list = inboxRequests(inbox.itens ?? [], agents)
    for (const p of list) this.wsDoPedido.set(p.id, ws)
    return list
  }

  async reply(id: Id, option: number): Promise<NotchDecisionResult> {
    const ws = this.wsDoPedido.get(id)
    if (!ws) return 'mudou'
    let r: { status: number }
    try {
      r = await this.busca(
        this.url(`/w/${encodeURIComponent(ws)}/messages/${encodeURIComponent(id)}/choice`),
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ opcao: option }),
        },
      )
    } catch {
      return 'erro'
    }
    if (r.status >= 200 && r.status < 300) return 'feita'
    if (r.status === 409 || r.status === 404) return 'mudou'
    return 'erro'
  }

  async speech(ws: Id, text: string): Promise<Id | null> {
    try {
      const base = `/w/${encodeURIComponent(ws)}`
      const rc = await this.busca(this.url(`${base}/quick-conversation`), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      })
      if (rc.status !== 200 && rc.status !== 201) return null
      const conversation = (await rc.json()) as Pick<Conversation, 'id'>
      if (!conversation?.id) return null
      const rm = await this.busca(
        this.url(`${base}/conversations/${encodeURIComponent(conversation.id)}/messages`),
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ texto: text, onde: 'notch' }),
        },
      )
      return rm.status >= 200 && rm.status < 300 ? conversation.id : null
    } catch {
      return null
    }
  }

  async decide(id: Id, decision: 'approved' | 'declined', version: string): Promise<NotchDecisionResult> {
    const ws = this.wsDoPedido.get(id)
    if (!ws) return 'mudou'
    if (version === ABSENT_VERSION || !VERSION.test(version)) return 'erro'
    let r: { status: number }
    try {
      r = await this.busca(this.url(`/w/${encodeURIComponent(ws)}/approvals/${encodeURIComponent(id)}`), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decisao: decision, versao: version, onde: 'notch', metodo: 'tap' }),
      })
    } catch {
      return 'erro'
    }
    if (r.status >= 200 && r.status < 300) return 'feita'
    if (r.status === 409) return 'mudou'
    return 'erro'
  }
}
