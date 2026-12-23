import {
  type AgenteNotch,
  type Aprovacao,
  type EntradaNotch,
  type EventoAgenda,
  type Execucao,
  type ExecucaoNotch,
  type Id,
  LIMITES_NOTCH,
  type Mensagem,
  type PedidoNotch,
  pareceSegredo,
  type ReacaoNotch,
} from '@broto/tipos'
import { localeAtual, tr } from '../i18n'
import {
  aparenciaDoNotch,
  type FotoDoNotch,
  linha,
  pedidoDoNotch,
  type ServidorDoNotch,
} from './notchServidor'

export const JUNCAO_MS = 250
export const ESPERAS_MS = [1000, 2000, 4000, 8000, 15_000, 30_000] as const
export const SEM_DADO_MS = 70_000
export const ESTAVEL_MS = 30_000
export const EXECUCOES_MAX = 3
export const AVISO_MIN_MS = 45_000
export const CAIXA_MS = 1500
export const FALA_MS = 180_000
export const MOTIVO_MS = 3000
const PESO_AVISO: Record<ReacaoNotch, number> = { pedido: 0, falha: 1, entrega: 2 }

const ATIVAS = new Set(['queued', 'running', 'waiting'])

export type AbreFluxo = (
  url: string,
  init: { signal: AbortSignal; headers: Record<string, string> },
) => Promise<{ status: number; body: ReadableStream<Uint8Array> | null }>

export interface DepsAssinante {
  servidor: () => ServidorDoNotch | null
  fluxo: AbreFluxo
  envia: (m: EntradaNotch) => void
  registra: (texto: string) => void
  aoReuniaoComecando?: (evento: EventoAgenda) => void
  agora?: () => number
  espera?: (ms: number, fn: () => void) => () => void
}

export class LeitorSse {
  private resto = ''
  private evento = 'message'
  private dado: string[] = []

  constructor(private readonly aoEvento: (evento: string, dado: string) => void) {}

  empurra(pedaco: string) {
    this.resto += pedaco
    for (;;) {
      const fim = this.resto.indexOf('\n')
      if (fim === -1) return
      const l = this.resto.slice(0, fim).replace(/\r$/, '')
      this.resto = this.resto.slice(fim + 1)
      if (l === '') {
        if (this.dado.length) this.aoEvento(this.evento, this.dado.join('\n'))
        this.evento = 'message'
        this.dado = []
      } else if (l.startsWith('event:')) this.evento = l.slice(6).trim()
      else if (l.startsWith('data:')) this.dado.push(l.slice(5).replace(/^ /, ''))
    }
  }
}

type Marca = 'estado' | 'pedidos' | 'execucoes' | 'braco'

interface Novidade {
  reacao: ReacaoNotch
  texto: string
}

export class AssinanteNotch {
  private ativo = false
  private geracao = 0
  private aborta: AbortController | null = null
  private solta: (() => void) | null = null
  private cancelaEspera: (() => void) | null = null
  private cancelaJuncao: (() => void) | null = null
  private cancelaMorto: (() => void) | null = null

  private servidor: ServidorDoNotch | null = null
  private agentes = new Map<Id, { nome: string; pausado: boolean; cor?: string; chapeu?: string; ws: Id }>()
  private pedidos = new Map<Id, { ws: Id; p: PedidoNotch }>()
  private execucoes = new Map<Id, Execucao>()
  private daCaixa = new Map<Id, PedidoNotch[]>()
  private releCaixa = new Map<Id, () => void>()
  private workspaces: Id[] = []
  private bracos = new Map<Id, Id>()
  private escolhido: Id | null = null
  private conversaRapida: Id | null = null
  private falaPendente: { n: number; conversaId: Id; cancela: () => void } | null = null
  private cancelaMotivo: (() => void) | null = null

  private sujo = new Set<Marca>()
  private novidades: Novidade[] = []
  private ultimoAviso = Number.NEGATIVE_INFINITY
  private cancelaAviso: (() => void) | null = null
  private ultimoEnvio = new Map<Marca, string>()
  private bracoMostrado: string | null = null
  private ultimaJuncao = Number.NEGATIVE_INFINITY

  private readonly agora: () => number
  private readonly espera: (ms: number, fn: () => void) => () => void

  constructor(private readonly deps: DepsAssinante) {
    this.agora = deps.agora ?? Date.now
    this.espera =
      deps.espera ??
      ((ms, fn) => {
        const t = setTimeout(fn, ms)
        return () => clearTimeout(t)
      })
  }

  get ligado() {
    return this.ativo
  }

  get servidorAtual(): ServidorDoNotch | null {
    return this.ativo ? this.servidor : null
  }

  liga() {
    if (this.ativo) return
    this.ativo = true
    this.recomeca()
  }

  desliga() {
    this.ativo = false
    this.geracao++
    this.para()
    this.cancelaJuncao?.()
    this.cancelaJuncao = null
    this.servidor = null
    this.agentes.clear()
    this.pedidos.clear()
    this.execucoes.clear()
    this.daCaixa.clear()
    for (const c of this.releCaixa.values()) c()
    this.releCaixa.clear()
    this.workspaces = []
    this.bracos.clear()
    this.conversaRapida = null
    this.encerraFala()
    this.sujo.clear()
    this.novidades = []
    this.cancelaAviso?.()
    this.cancelaAviso = null
    this.ultimoEnvio.clear()
    this.bracoMostrado = null
  }

  mudaWorkspace(id: Id | null) {
    if (id === this.escolhido) return
    const antes = this.ws
    this.escolhido = id
    if (this.ws === antes) return
    this.conversaRapida = null
    this.encerraFala('erro')
    this.novidades = []
    for (const m of ['estado', 'pedidos', 'execucoes', 'braco'] as const) this.sujo.add(m)
    if (this.ativo) this.agenda()
  }

  get ws(): Id | null {
    if (this.escolhido && this.workspaces.includes(this.escolhido)) return this.escolhido
    return this.workspaces.find((w) => this.bracos.has(w)) ?? this.workspaces[0] ?? null
  }

  private get braco(): { workspaceId: Id; agenteId: Id } | null {
    const ws = this.ws
    const agenteId = ws ? this.bracos.get(ws) : undefined
    return ws && agenteId ? { workspaceId: ws, agenteId } : null
  }

  private encerraFala(estado?: 'erro', texto?: string) {
    const f = this.falaPendente
    this.cancelaMotivo?.()
    this.cancelaMotivo = null
    if (!f) return
    f.cancela()
    this.falaPendente = null
    if (texto) this.deps.envia({ v: 1, tipo: 'fala', n: f.n, estado: 'respondeu', texto })
    else if (estado) this.deps.envia({ v: 1, tipo: 'fala', n: f.n, estado })
  }

  async falar(n: number, texto: string) {
    const responde = (estado: 'enviando' | 'recusada' | 'erro') =>
      this.deps.envia({ v: 1, tipo: 'fala', n, estado })
    if (pareceSegredo(texto)) return responde('recusada')
    const braco = this.braco
    const servidor = this.servidor
    if (!this.ativo || !braco || !servidor || this.falaPendente) return responde('erro')
    responde('enviando')
    const g = this.geracao
    const conversa = await servidor.fala(braco.workspaceId, texto)
    if (!this.vale(g)) return
    if (!conversa) return responde('erro')
    this.conversaRapida = conversa
    const cancela = this.espera(FALA_MS, () => {
      if (this.falaPendente?.n !== n) return
      this.falaPendente = null
      this.cancelaMotivo?.()
      this.cancelaMotivo = null
      responde('erro')
    })
    this.falaPendente = { n, conversaId: conversa, cancela }
  }

  async recarrega() {
    const servidor = this.servidor
    if (!servidor || !this.ativo) return
    for (const ws of [...this.daCaixa.keys()]) await this.leCaixa(servidor, ws)
  }

  acordou() {
    if (!this.ativo) return
    this.recomeca()
  }

  private vale(g: number) {
    return this.ativo && g === this.geracao
  }

  private para() {
    this.aborta?.abort()
    this.aborta = null
    this.cancelaEspera?.()
    this.cancelaEspera = null
    this.cancelaMorto?.()
    this.cancelaMorto = null
    const s = this.solta
    this.solta = null
    s?.()
  }

  private recomeca() {
    this.geracao++
    this.para()
    void this.ciclo(this.geracao)
  }

  private async ciclo(g: number) {
    let falhas = 0
    while (this.vale(g)) {
      let estavel = false
      try {
        const servidor = this.deps.servidor()
        if (!servidor) throw new Error('no server address')
        const foto = await servidor.foto()
        if (!this.vale(g)) return
        this.servidor = servidor
        this.aplicaFoto(foto)
        const desde = this.agora()
        const motivo = await this.escuta(g, servidor, foto.workspaces)
        estavel = this.agora() - desde >= ESTAVEL_MS
        if (motivo === 'recarregar') this.deps.registra(tr('notch.log.serverReload'))
      } catch (erro) {
        if (!this.vale(g)) return
        this.deps.registra(tr('notch.log.noServer', { erro: (erro as Error).message }))
      }
      if (!this.vale(g)) return
      falhas = estavel ? 0 : falhas + 1
      await this.dorme(g, ESPERAS_MS[Math.min(Math.max(falhas - 1, 0), ESPERAS_MS.length - 1)] ?? 30_000)
    }
  }

  private dorme(g: number, ms: number): Promise<void> {
    return new Promise((ok) => {
      if (!this.vale(g)) return ok()
      this.solta = ok
      this.cancelaEspera = this.espera(ms, () => {
        this.cancelaEspera = null
        this.solta = null
        ok()
      })
    })
  }

  private escuta(g: number, servidor: ServidorDoNotch, workspaces: Id[]): Promise<'caiu' | 'recarregar'> {
    const ac = new AbortController()
    this.aborta = ac
    return new Promise((ok) => {
      let fim = false
      const acaba = (motivo: 'caiu' | 'recarregar') => {
        if (fim) return
        fim = true
        this.cancelaMorto?.()
        this.cancelaMorto = null
        ac.abort()
        ok(motivo)
      }
      const vigia = () => {
        this.cancelaMorto?.()
        this.cancelaMorto = this.espera(SEM_DADO_MS, () => {
          this.deps.registra(tr('notch.log.serverSilent'))
          acaba('caiu')
        })
      }
      vigia()
      if (!workspaces.length) return acaba('caiu')
      for (const ws of workspaces) {
        void this.fluxo(g, servidor, ws, ac.signal, vigia, acaba)
      }
    })
  }

  private async fluxo(
    g: number,
    servidor: ServidorDoNotch,
    ws: Id,
    signal: AbortSignal,
    vigia: () => void,
    acaba: (m: 'caiu' | 'recarregar') => void,
  ) {
    try {
      const r = await this.deps.fluxo(servidor.urlApi(`/w/${encodeURIComponent(ws)}/events`), {
        signal,
        headers: { accept: 'text/event-stream' },
      })
      if (r.status !== 200 || !r.body) throw new Error(`eventos ${r.status}`)
      vigia()
      const leitor = new LeitorSse((evento, dado) => {
        if (!this.vale(g)) return
        if (evento === 'recarregar') return acaba('recarregar')
        if (evento === 'aviso') this.aviso(ws, dado)
      })
      const dec = new TextDecoder()
      const reader = r.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        vigia()
        leitor.empurra(dec.decode(value, { stream: true }))
      }
      if (this.vale(g)) acaba('caiu')
    } catch (erro) {
      if (signal.aborted || !this.vale(g)) return
      this.deps.registra(tr('notch.log.connDropped', { erro: (erro as Error).message }))
      acaba('caiu')
    }
  }

  private aplicaFoto(f: FotoDoNotch) {
    this.agentes = new Map(
      f.agentes.map((a) => [
        a.id,
        { nome: a.nome, pausado: Boolean(a.pausado), cor: a.cor, chapeu: a.chapeu, ws: a.workspaceId },
      ]),
    )
    const deQual = (id: Id) => this.servidor?.workspaceDe(id) ?? f.workspaces[0] ?? ''
    this.pedidos = new Map(f.pedidos.map((p) => [p.id, { ws: deQual(p.id), p }]))
    this.execucoes = new Map(f.execucoes.filter((e) => ATIVAS.has(e.estado)).map((e) => [e.id, e]))
    this.daCaixa = new Map(f.daCaixa)
    this.workspaces = [...f.workspaces]
    this.bracos = new Map(f.bracos)
    this.novidades = []
    for (const m of ['estado', 'pedidos', 'execucoes', 'braco'] as const) this.sujo.add(m)
    this.agenda()
  }

  private agendaCaixa(ws: Id) {
    if (this.releCaixa.has(ws)) return
    const servidor = this.servidor
    if (!servidor) return
    this.releCaixa.set(
      ws,
      this.espera(CAIXA_MS, () => {
        this.releCaixa.delete(ws)
        void this.leCaixa(servidor, ws)
      }),
    )
  }

  private async leCaixa(servidor: ServidorDoNotch, ws: Id) {
    const g = this.geracao
    const nomes = new Map(
      [...this.agentes].map(([id, a]) => [id, { nome: a.nome, cor: a.cor, chapeu: a.chapeu }]),
    )
    const lista = await servidor.daCaixa(ws, nomes)
    if (!this.vale(g) || !lista) return
    const antes = new Set((this.daCaixa.get(ws) ?? []).map((p) => p.id))
    this.daCaixa.set(ws, lista)
    for (const p of lista) if (!antes.has(p.id)) this.conta('pedido', `${p.agente} pergunta: ${p.texto}`)
    this.sujo.add('pedidos').add('estado')
    this.agenda()
  }

  private mensagem(ws: Id, conversaId: Id | undefined, m: Mensagem | undefined, nova: boolean) {
    this.agendaCaixa(ws)
    if (!nova || !m || !conversaId || (m.autorTipo !== 'agente' && m.autorTipo !== 'sistema')) return
    const erro = (m.partes ?? []).find((p) => p.tipo === 'erro') as { texto?: string } | undefined
    const texto = linha(
      m.texto || (erro?.texto ? tr('notch.cannotReply', { texto: erro.texto }) : ''),
      LIMITES_NOTCH.fala,
    )
    if (!texto) return
    const f = this.falaPendente
    if (f && f.conversaId === conversaId) {
      this.encerraFala(undefined, texto)
      return
    }
    if (m.autorTipo !== 'agente') return
    if (conversaId === this.conversaRapida && m.autorId === this.braco?.agenteId) this.conta('entrega', texto)
  }

  private aviso(ws: Id, dado: string) {
    let a: { tipo?: string } & Record<string, unknown>
    try {
      a = JSON.parse(dado)
    } catch {
      return
    }
    switch (a.tipo) {
      case 'agente': {
        const ag = a.agente as
          | { id?: Id; nome?: string; pausado?: boolean; cor?: string; chapeu?: string }
          | undefined
        if (!ag?.id || !ag.nome) return
        this.agentes.set(ag.id, {
          nome: ag.nome,
          pausado: Boolean(ag.pausado),
          cor: ag.cor,
          chapeu: ag.chapeu,
          ws,
        })
        this.sujo.add('estado')
        break
      }
      case 'execucao': {
        const e = a.execucao as Execucao | undefined
        if (!e?.id) return
        this.execucao(e)
        break
      }
      case 'aprovacao': {
        const ap = a.aprovacao as Aprovacao | undefined
        if (!ap?.id) return
        this.aprovacao(ws, ap)
        break
      }
      case 'mensagem':
      case 'mensagem-alterada':
        this.mensagem(
          ws,
          a.conversaId as Id | undefined,
          a.mensagem as Mensagem | undefined,
          a.tipo === 'mensagem',
        )
        break
      case 'proposta':
        this.agendaCaixa(ws)
        return
      case 'reuniao-comecando':
        if (a.evento) this.deps.aoReuniaoComecando?.(a.evento as EventoAgenda)
        return
      default:
        return
    }
    this.agenda()
  }

  private nome(agenteId: Id) {
    return this.agentes.get(agenteId)?.nome ?? 'Agente'
  }

  private execucao(e: Execucao) {
    const antes = this.execucoes.get(e.id)
    if (ATIVAS.has(e.estado)) this.execucoes.set(e.id, e)
    else this.execucoes.delete(e.id)
    this.sujo.add('estado')
    this.sujo.add('execucoes')
    const f = this.falaPendente
    if (f && e.conversaId === f.conversaId && (e.estado === 'failed' || e.estado === 'stopped')) {
      if (e.estado === 'stopped') this.encerraFala('erro')
      else
        this.cancelaMotivo ??= this.espera(MOTIVO_MS, () => {
          this.cancelaMotivo = null
          this.encerraFala('erro')
        })
    }
    if (!antes || e.workspaceId !== this.ws) return
    if (e.estado === 'ready') this.reage(e.agenteId, 'entrega', e.titulo || tr('notch.done'))
    else if (e.estado === 'failed') this.reage(e.agenteId, 'falha', e.titulo || tr('notch.failed'))
  }

  private aprovacao(ws: Id, ap: Aprovacao) {
    const havia = this.pedidos.has(ap.id)
    const p =
      ap.estado === 'pending'
        ? pedidoDoNotch(ap, this.nome(ap.agenteId), this.agentes.get(ap.agenteId))
        : null
    if (!p) {
      if (this.pedidos.delete(ap.id)) this.sujo.add('pedidos').add('estado')
      return
    }
    this.pedidos.set(ap.id, { ws, p })
    this.servidor?.lembra(ap.id, ws)
    this.sujo.add('pedidos').add('estado')
    if (!havia && ws === this.ws) this.reage(ap.agenteId, 'pedido', p.texto)
  }

  private reage(agenteId: Id, reacao: ReacaoNotch, texto: string) {
    const nome = this.nome(agenteId)
    const t = linha(texto, LIMITES_NOTCH.texto)
    if (!t) return
    const frase =
      reacao === 'pedido'
        ? tr('notch.asks', { nome, texto: t })
        : reacao === 'falha'
          ? tr('notch.stuck', { nome, texto: t })
          : tr('notch.finished', { nome, texto: t })
    this.conta(reacao, frase)
  }

  private conta(reacao: ReacaoNotch, texto: string) {
    this.novidades.push({ reacao, texto })
    if (this.novidades.length > 50) this.novidades.shift()
  }

  private avisa() {
    if (!this.novidades.length) return
    const falta = AVISO_MIN_MS - (this.agora() - this.ultimoAviso)
    if (falta > 0) {
      this.cancelaAviso ??= this.espera(falta, () => {
        this.cancelaAviso = null
        this.agenda()
      })
      return
    }
    const lista = this.novidades
    this.novidades = []
    let escolhida = lista[0] as Novidade
    for (const n of lista) if (PESO_AVISO[n.reacao] <= PESO_AVISO[escolhida.reacao]) escolhida = n
    const mais = lista.length - 1
    const texto = mais
      ? `${escolhida.texto} (+${mais} ${mais === 1 ? 'novidade' : 'novidades'})`
      : escolhida.texto
    this.ultimoAviso = this.agora()
    this.deps.envia({
      v: 1,
      tipo: 'reacao',
      agente: linha(this.nomeDoBraco(), LIMITES_NOTCH.nome),
      reacao: escolhida.reacao,
      texto: linha(texto, LIMITES_NOTCH.texto),
    })
  }

  private nomeDoBraco() {
    return this.braco ? this.nome(this.braco.agenteId) : 'Seiva'
  }

  private montaBraco(): EntradaNotch | null {
    const b = this.braco
    const a = b ? this.agentes.get(b.agenteId) : undefined
    const nome = a ? linha(a.nome, LIMITES_NOTCH.nome) : ''
    if (!b || !nome) return null
    const trabalhando = new Set<Id>()
    for (const e of this.execucoesDaqui()) if (e.estado !== 'waiting') trabalhando.add(e.agenteId)
    return {
      v: 1,
      tipo: 'braco',
      nome,
      ...aparenciaDoNotch(a),
      trabalhando: Math.min(trabalhando.size, 9999),
    }
  }

  private todosPedidos(): PedidoNotch[] {
    const ws = this.ws
    const lista = [...this.pedidos.values()].filter((x) => x.ws === ws).map((x) => x.p)
    lista.push(...((ws && this.daCaixa.get(ws)) || []))
    return lista
  }

  private execucoesDaqui(): Execucao[] {
    const ws = this.ws
    return [...this.execucoes.values()].filter((e) => e.workspaceId === ws)
  }

  private agenda() {
    if (this.cancelaJuncao) return
    const falta = JUNCAO_MS - (this.agora() - this.ultimaJuncao)
    if (falta <= 0) return this.junta()
    this.cancelaJuncao = this.espera(falta, () => {
      this.cancelaJuncao = null
      this.junta()
    })
  }

  private junta() {
    this.ultimaJuncao = this.agora()
    const sujo = this.sujo
    this.sujo = new Set()
    if (sujo.has('braco') || sujo.has('estado')) {
      const b = this.montaBraco()
      const quem = this.braco ? `${this.braco.workspaceId}|${this.braco.agenteId}` : null
      if (b && quem !== this.bracoMostrado) {
        if (this.bracoMostrado) this.deps.envia({ v: 1, tipo: 'esquecer' })
        this.bracoMostrado = quem
      }
      if (b) this.manda('braco', b)
    }
    if (sujo.has('estado')) this.manda('estado', this.montaEstado())
    if (sujo.has('pedidos'))
      this.manda('pedidos', {
        v: 1,
        tipo: 'pedidos',
        lista: this.todosPedidos().slice(0, LIMITES_NOTCH.pedidos),
      })
    if (sujo.has('execucoes')) this.manda('execucoes', this.montaExecucoes())
    this.avisa()
  }

  private manda(marca: Marca, m: EntradaNotch) {
    const s = JSON.stringify(m)
    if (this.ultimoEnvio.get(marca) === s) return
    this.ultimoEnvio.set(marca, s)
    this.deps.envia(m)
  }

  private montaEstado(): EntradaNotch {
    const daqui = this.execucoesDaqui()
    const comPedido = new Set<Id>()
    for (const e of daqui) if (e.estado === 'waiting') comPedido.add(e.agenteId)
    const trabalhando = new Set<Id>()
    for (const e of daqui) if (e.estado !== 'waiting') trabalhando.add(e.agenteId)
    const ws = this.ws
    const peso = { trabalhando: 0, esperando: 1, dormindo: 2 } as const
    const time: AgenteNotch[] = []
    for (const [id, a] of this.agentes) {
      if (a.pausado || a.ws !== ws) continue
      const nome = linha(a.nome, LIMITES_NOTCH.nome)
      if (!nome) continue
      const estado = trabalhando.has(id) ? 'trabalhando' : comPedido.has(id) ? 'esperando' : 'dormindo'
      time.push({ id, nome, estado, ...aparenciaDoNotch(a) })
    }
    time.sort((x, y) => peso[x.estado] - peso[y.estado] || x.nome.localeCompare(y.nome, localeAtual()))
    return {
      v: 1,
      tipo: 'estado',
      time: time.slice(0, LIMITES_NOTCH.time),
      pedeVoce: Math.min(this.todosPedidos().length, 9999),
    }
  }

  private montaExecucoes(): EntradaNotch {
    const porAgente = new Map<Id, Execucao>()
    for (const e of this.execucoesDaqui()) {
      if (e.estado !== 'running') continue
      const atual = porAgente.get(e.agenteId)
      if (!atual || e.atualizadoEm > atual.atualizadoEm) porAgente.set(e.agenteId, e)
    }
    const lista: ExecucaoNotch[] = [...porAgente.values()]
      .sort((a, b) => b.atualizadoEm - a.atualizadoEm)
      .slice(0, EXECUCOES_MAX)
      .map((e) => ({
        id: e.id,
        agente: linha(this.nome(e.agenteId), LIMITES_NOTCH.nome) || 'Agente',
        passo: passoAtual(e),
      }))
    return { v: 1, tipo: 'execucoes', lista }
  }
}

export function passoAtual(e: Pick<Execucao, 'passos' | 'titulo'>): string {
  const passos = e.passos ?? []
  const p = [...passos].reverse().find((x) => x.estado === 'rodando') ?? passos[passos.length - 1]
  return (
    linha(p?.texto ?? '', LIMITES_NOTCH.passo) || linha(e.titulo ?? '', LIMITES_NOTCH.passo) || 'Trabalhando'
  )
}
