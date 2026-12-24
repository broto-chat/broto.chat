import { join, resolve } from 'node:path'
import type { Banco } from '@broto/db'
import type {
  ExecResponse,
  Id,
  Machine,
  Notice,
  OfMachine,
  OfServer,
  Order,
  RegisteredOrder,
  ScreenResponse,
  ScreenState,
  ThumbnailResponse,
} from '@broto/tipos'
import {
  currentPath,
  fellWithoutNotice,
  type MachineSituation,
  machineSituation,
  outsideMachineReason,
  safeEnvironment,
} from '@broto/tipos'
import type { Server, ServerWebSocket, Subprocess } from 'bun'
import { COOKIE } from './auth'
import { Falha } from './falha'

function resumoSemODigitado(o: Order): string {
  switch (o.tipo) {
    case 'exec':
      return `Rodou: ${o.comando.split('\n')[0]?.slice(0, 80) ?? ''}`
    case 'mouse':
      return o.acao === 'rolar'
        ? `Rolou ${o.direcao ?? 'para baixo'}`
        : `${o.acao === 'mover' ? 'Moveu o mouse' : o.acao === 'arrastar' ? 'Arrastou' : 'Clicou'}${o.x !== undefined ? ` em ${o.x},${o.y}` : ''}`
    case 'teclado':
      return o.teclas ? `Apertou ${o.teclas}` : `Digitou ${o.texto?.length ?? 0} caracteres`
    case 'navegador':
      return `Abriu ${o.url.replace(/^https?:\/\//, '').slice(0, 80)}`
    case 'pagina':
      return o.acao === 'ler'
        ? 'Read the page'
        : o.acao === 'clicar'
          ? `Clicou em "${o.alvo.slice(0, 40)}"`
          : `Preencheu "${o.alvo.slice(0, 40)}"`
    case 'desliga-tela':
      return 'Desligou a tela'
    case 'reinicia':
      return 'Reiniciou'
    default:
      return o.tipo
  }
}

const hash = (t: string) => new Bun.CryptoHasher('sha256').update(t).digest('hex')
export const novoToken = () =>
  `bm_${Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')}`
export const hashToken = hash

type Dados =
  | { tipo: 'canal'; maquinaId: Id }
  | { tipo: 'tela-maquina'; sessao: string }
  | { tipo: 'tela-pessoa'; sessao: string }

interface Sessao {
  maquinaId: Id
  workspaceId: Id
  agenteId: Id
  pessoaId: Id
  somenteVer: boolean
  pessoa: ServerWebSocket<Dados> | null
  maquina: ServerWebSocket<Dados> | null
  daPessoaAntesDaMaquina: (string | Buffer)[]
}

interface Ligada {
  ws: ServerWebSocket<Dados>
  pendentes: Map<string, { ok: (v: unknown) => void; falha: (e: Error) => void; relogio: Timer }>
}

export interface OpcoesMaquinas {
  db: Banco
  avisa: (ws: Id, a: Notice) => void
  enderecoInterno: () => string
  dataDir: string
  programaMaquina?: string | undefined
  podeAssumir?: (workspaceId: Id, pessoaId: Id, agenteId: Id) => boolean
  aoDevolver?: (d: { workspaceId: Id; maquinaId: Id; agenteId: Id; pessoaId: Id }) => void
  origemPermitida?: (origem: string, host: string | null) => boolean
  esperaMs?: number
}

const BATIDA_MS = 30_000
const GRAVA_SINAL_MS = 60_000

export interface UsosMaquina {
  ultimo: { conversaId: string | null; agenteId: string; em: number; acoes: number } | null
  recentes: { conversaId: string | null; agenteId: string; em: number; acoes: number }[]
}

export class CentralMaquinas {
  private ligadas = new Map<Id, Ligada>()
  private sessoes = new Map<string, Sessao>()
  private assumidas = new Map<string, Id>()
  private filhas = new Map<Id, Subprocess>()
  private seq = 0
  private vistas = new Map<Id, number>()
  private sinalGravadoEm = new Map<Id, number>()
  private esperando = new Map<Id, Set<() => void>>()
  private batidas: Timer | undefined

  constructor(private o: OpcoesMaquinas) {}

  ligada(id: Id) {
    return this.ligadas.has(id)
  }

  situacao(maquinaId: Id): { situacao: MachineSituation; vistaEm: number | null } {
    const m = this.o.db.maquina(maquinaId)
    const vistaEm = this.vistas.get(maquinaId) ?? m?.ultimoSinal ?? null
    const conectada = this.ligadas.has(maquinaId)
    return {
      situacao: machineSituation({ conectada, vistaEm, saiuSemAviso: m?.saiuSemAviso ?? false }, Date.now()),
      vistaEm,
    }
  }

  async espera(maquinaId: Id, sinal?: AbortSignal): Promise<void> {
    if (this.situacao(maquinaId).situacao === 'ligada') return
    if (sinal?.aborted) throw new Falha('the work was stopped while waiting for the machine')
    const inicio = Date.now()
    const fim = await new Promise<'voltou' | 'tempo' | 'parou'>((acaba) => {
      const lista = this.esperando.get(maquinaId) ?? new Set<() => void>()
      this.esperando.set(maquinaId, lista)
      const termina = (como: 'voltou' | 'tempo' | 'parou') => {
        clearTimeout(relogio)
        lista.delete(pronto)
        sinal?.removeEventListener('abort', parou)
        acaba(como)
      }
      const relogio = setTimeout(() => termina('tempo'), this.o.esperaMs ?? 120_000)
      const pronto = () => termina('voltou')
      const parou = () => termina('parou')
      lista.add(pronto)
      sinal?.addEventListener('abort', parou, { once: true })
      this.ligadas.get(maquinaId)?.ws.ping()
    })
    if (fim === 'voltou') return
    if (fim === 'parou') throw new Falha('the work was stopped while waiting for the machine')
    const { situacao, vistaEm } = this.situacao(maquinaId)
    const m = this.o.db.maquina(maquinaId)
    const fuso = (m && this.o.db.workspace(m.workspaceId)?.ajustes.fuso) || 'America/Sao_Paulo'
    const agora = Date.now()
    throw new Falha(outsideMachineReason({ situacao, vistaEm, esperouMs: agora - inicio, agora, fuso }))
  }

  private sinal(maquinaId: Id) {
    const agora = Date.now()
    this.vistas.set(maquinaId, agora)
    for (const pronto of [...(this.esperando.get(maquinaId) ?? [])]) pronto()
    if (agora - (this.sinalGravadoEm.get(maquinaId) ?? 0) < GRAVA_SINAL_MS) return
    this.sinalGravadoEm.set(maquinaId, agora)
    this.o.db.atualizaMaquina(maquinaId, { ultimoSinal: agora })
  }

  private registros = new Map<Id, RegisteredOrder[]>()

  registro(maquinaId: Id): RegisteredOrder[] {
    return [...(this.registros.get(maquinaId) ?? [])].reverse()
  }

  private registra(maquinaId: Id, r: RegisteredOrder) {
    const l = this.registros.get(maquinaId) ?? []
    l.push(r)
    if (l.length > 200) l.splice(0, l.length - 200)
    this.registros.set(maquinaId, l)
  }

  pede<T = unknown>(maquinaId: Id, ordem: Order, ms = 130_000): Promise<T> {
    const l = this.ligadas.get(maquinaId)
    if (!l) return Promise.reject(new Falha("this agent's machine is off"))
    const id = `o${++this.seq}`
    const inicio = Date.now()
    const anota = (ok: boolean, erro: string | null) => {
      if (ordem.tipo === 'tela' || ordem.tipo === 'miniatura' || ordem.tipo === 'saude') return
      this.registra(maquinaId, {
        em: inicio,
        agenteId: 'agente' in ordem ? ordem.agente : null,
        tipo: ordem.tipo,
        resumo: resumoSemODigitado(ordem),
        ok,
        erro,
        ms: Date.now() - inicio,
      })
    }
    this.avisaUso(maquinaId, ordem)
    return new Promise<T>((ok, falha) => {
      const relogio = setTimeout(() => {
        l.pendentes.delete(id)
        anota(false, 'did not respond in time')
        falha(new Falha('the machine did not respond in time'))
      }, ms)
      l.pendentes.set(id, {
        ok: (v) => {
          anota(true, null)
          ;(ok as (v: unknown) => void)(v)
        },
        falha: (e) => {
          anota(false, e.message.slice(0, 200))
          falha(e)
        },
        relogio,
      })
      const nomeAgente = 'agente' in ordem ? this.o.db.agente(ordem.agente)?.nome : undefined
      const m: OfServer = { t: 'pede', id, ordem, ...(nomeAgente ? { nomeAgente } : {}) }
      l.ws.send(JSON.stringify(m))
    })
  }

  usoDaTela(maquinaId: Id, agente: Id) {
    return this.pede<UsosMaquina>(maquinaId, { tipo: 'uso-tela', agente }, 10_000)
  }

  private ultimoUsoAvisadoPorTela = new Map<string, { conversa: string | null; em: number }>()

  private avisaUso(maquinaId: Id, o: Order) {
    if (!('agente' in o) || !['tela', 'mouse', 'teclado', 'navegador', 'pagina'].includes(o.tipo)) return
    const conversa = 'conversa' in o ? (o.conversa ?? null) : null
    const chave = `${maquinaId}:${o.agente}`
    const agora = Date.now()
    const ant = this.ultimoUsoAvisadoPorTela.get(chave)
    if (ant && ant.conversa === conversa && agora - ant.em < 120_000) return
    this.ultimoUsoAvisadoPorTela.set(chave, { conversa, em: agora })
    const m = this.o.db.maquina(maquinaId)
    if (m) this.o.avisa(m.workspaceId, { tipo: 'tela_uso', maquinaId, agenteId: o.agente, em: agora })
  }

  exec(maquinaId: Id, o: Omit<Extract<Order, { tipo: 'exec' }>, 'tipo'>) {
    return this.pede<ExecResponse>(maquinaId, { tipo: 'exec', ...o }, ((o.segundos ?? 120) + 10) * 1000)
  }

  tela(maquinaId: Id, agente: Id) {
    return this.pede<ScreenResponse>(maquinaId, { tipo: 'tela', agente }, 30_000)
  }

  miniatura(maquinaId: Id, agente: Id, largura = 480) {
    return this.pede<ThumbnailResponse>(maquinaId, { tipo: 'miniatura', agente, largura }, 15_000)
  }

  assumidaPor(maquinaId: Id, agenteId: Id) {
    return this.assumidas.get(`${maquinaId}:${agenteId}`) ?? null
  }

  estadoTela(maquinaId: Id, agenteId: Id): ScreenState {
    const assistindo = [...this.sessoes.values()].filter(
      (s) => s.maquinaId === maquinaId && s.agenteId === agenteId && s.pessoa,
    ).length
    const wsId = this.o.db.maquina(maquinaId)?.workspaceId
    return {
      maquinaId,
      agenteId,
      assumidaPor: this.assumidaPor(maquinaId, agenteId),
      assistindo,
      devolucao: wsId ? this.o.db.devolucaoTela(wsId, maquinaId, agenteId) : null,
    }
  }

  private avisaTela(s: Sessao) {
    this.o.avisa(s.workspaceId, { tipo: 'tela', tela: this.estadoTela(s.maquinaId, s.agenteId) })
  }

  upgrade(req: Request, server: Server<Dados>): boolean {
    const url = new URL(req.url)
    const caminho = currentPath(url.pathname) ?? url.pathname
    if (caminho === '/api/machine/channel') {
      const m = this.o.db.maquinaPorToken(hash(url.searchParams.get('token') ?? ''))
      if (!m) {
        return server.upgrade(req, { data: { tipo: 'canal', maquinaId: '' } })
      }
      return server.upgrade(req, { data: { tipo: 'canal', maquinaId: m.id } })
    }
    if (caminho === '/api/machine/screen') {
      const sessao = url.searchParams.get('sessao') ?? ''
      const s = this.sessoes.get(sessao)
      const m = this.o.db.maquinaPorToken(hash(url.searchParams.get('token') ?? ''))
      if (!s || !m || m.id !== s.maquinaId) return false
      return server.upgrade(req, { data: { tipo: 'tela-maquina', sessao } })
    }
    const p = caminho.match(/^\/api\/w\/([^/]+)\/machines\/([^/]+)\/screen\/([^/]+)$/)
    if (p) {
      const origem = req.headers.get('origin')
      if (origem && this.o.origemPermitida && !this.o.origemPermitida(origem, req.headers.get('host')))
        return false
      const [, ws = '', maquinaId = '', agenteId = ''] = p
      const token = (req.headers.get('cookie') ?? '')
        .split(/;\s*/)
        .find((c) => c.startsWith(`${COOKIE}=`))
        ?.slice(COOKIE.length + 1)
      const pessoa = token ? this.o.db.pessoaDaSessao(hash(decodeURIComponent(token))) : null
      const m = this.o.db.maquina(maquinaId)
      const agente = this.o.db.agente(agenteId)
      if (!pessoa || !this.o.db.cargo(ws, pessoa.id) || m?.workspaceId !== ws || agente?.workspaceId !== ws)
        return false
      const l = this.ligadas.get(maquinaId)
      if (!l) return false
      const somenteVer = url.searchParams.get('modo') !== 'assumir'
      if (!somenteVer && this.o.podeAssumir && !this.o.podeAssumir(ws, pessoa.id, agenteId)) return false
      const sessao = `s${++this.seq}${Math.random().toString(36).slice(2, 8)}`
      this.sessoes.set(sessao, {
        maquinaId,
        workspaceId: ws,
        agenteId,
        pessoaId: pessoa.id,
        somenteVer,
        pessoa: null,
        maquina: null,
        daPessoaAntesDaMaquina: [],
      })
      const ok = server.upgrade(req, { data: { tipo: 'tela-pessoa', sessao } })
      if (!ok) this.sessoes.delete(sessao)
      return ok
    }
    return false
  }

  readonly websocket = {
    open: (ws: ServerWebSocket<Dados>) => {
      const d = ws.data
      if (d.tipo === 'canal') {
        if (!d.maquinaId) return ws.close(4001, 'token recusado')
        const antiga = this.ligadas.get(d.maquinaId)
        if (antiga) antiga.ws.close(4000, 'another connection from this machine')
        this.ligadas.set(d.maquinaId, { ws, pendentes: new Map() })
        if (!this.batidas) {
          this.batidas = setInterval(() => {
            for (const l of this.ligadas.values()) l.ws.ping()
          }, BATIDA_MS)
          this.batidas.unref()
        }
        return
      }
      const s = this.sessoes.get(d.sessao)
      if (!s) return ws.close()
      if (d.tipo === 'tela-pessoa') {
        s.pessoa = ws
        if (!s.somenteVer) {
          this.assumidas.set(`${s.maquinaId}:${s.agenteId}`, s.pessoaId)
          this.o.db.registra({
            workspaceId: s.workspaceId,
            tipo: 'tela.assumida',
            atorTipo: 'person',
            atorId: s.pessoaId,
            resumo: "Took over an agent's screen",
            dados: { maquinaId: s.maquinaId, agenteId: s.agenteId },
          })
          this.o.avisa(s.workspaceId, {
            tipo: 'tela_uso',
            maquinaId: s.maquinaId,
            agenteId: s.agenteId,
            em: Date.now(),
          })
        }
        const l = this.ligadas.get(s.maquinaId)
        const m: OfServer = {
          t: 'abre-tela',
          sessao: d.sessao,
          agente: s.agenteId,
          somenteVer: s.somenteVer,
        }
        l?.ws.send(JSON.stringify(m))
        this.avisaTela(s)
      } else {
        s.maquina = ws
        for (const x of s.daPessoaAntesDaMaquina.splice(0)) ws.send(x)
      }
    },
    message: (ws: ServerWebSocket<Dados>, msg: string | Buffer) => {
      const d = ws.data
      if (d.tipo === 'canal') return this.daMaquina(d.maquinaId, msg)
      const s = this.sessoes.get(d.sessao)
      if (!s) return
      const outro = d.tipo === 'tela-pessoa' ? s.maquina : s.pessoa
      if (outro) outro.send(msg)
      else if (d.tipo === 'tela-pessoa') s.daPessoaAntesDaMaquina.push(msg)
    },
    pong: (ws: ServerWebSocket<Dados>) => {
      const d = ws.data
      if (d.tipo === 'canal' && this.ligadas.get(d.maquinaId)?.ws === ws) this.sinal(d.maquinaId)
    },
    close: (ws: ServerWebSocket<Dados>, codigo?: number) => {
      const d = ws.data
      if (d.tipo === 'canal') {
        const l = this.ligadas.get(d.maquinaId)
        if (l?.ws !== ws) return
        this.ligadas.delete(d.maquinaId)
        if (this.ligadas.size === 0) {
          clearInterval(this.batidas)
          this.batidas = undefined
        }
        for (const p of l.pendentes.values()) {
          clearTimeout(p.relogio)
          p.falha(new Falha('the machine shut down in the middle of the work'))
        }
        const m = this.o.db.atualizaMaquina(d.maquinaId, {
          estado: 'disconnected',
          ultimoSinal: this.vistas.get(d.maquinaId) ?? Date.now(),
          saiuSemAviso: fellWithoutNotice(codigo),
        })
        if (m) {
          this.o.avisa(m.workspaceId, { tipo: 'maquina', maquina: m })
          this.o.db.registra({
            workspaceId: m.workspaceId,
            tipo: 'maquina.desligou',
            atorTipo: 'system',
            atorId: null,
            resumo: `${m.nome} disconnected`,
            dados: { maquinaId: m.id },
          })
        }
        return
      }
      this.encerraSessao(d.sessao)
    },
  }

  private encerraSessao(sessao: string) {
    const s = this.sessoes.get(sessao)
    if (!s) return
    this.sessoes.delete(sessao)
    s.pessoa?.close()
    s.maquina?.close()
    const chave = `${s.maquinaId}:${s.agenteId}`
    if (!s.somenteVer && this.assumidas.get(chave) === s.pessoaId) {
      this.assumidas.delete(chave)
      const em = Date.now()
      this.o.db.registraDevolucaoTela({
        workspaceId: s.workspaceId,
        maquinaId: s.maquinaId,
        agenteId: s.agenteId,
        pessoaId: s.pessoaId,
        em,
      })
      this.o.db.registra({
        workspaceId: s.workspaceId,
        tipo: 'tela.devolvida',
        atorTipo: 'person',
        atorId: s.pessoaId,
        resumo: "Gave an agent's screen back",
        dados: { maquinaId: s.maquinaId, agenteId: s.agenteId },
      })
      this.o.aoDevolver?.({
        workspaceId: s.workspaceId,
        maquinaId: s.maquinaId,
        agenteId: s.agenteId,
        pessoaId: s.pessoaId,
      })
    }
    const m: OfServer = { t: 'fecha-tela', sessao }
    this.ligadas.get(s.maquinaId)?.ws.send(JSON.stringify(m))
    this.avisaTela(s)
  }

  private daMaquina(maquinaId: Id, bruto: string | Buffer) {
    let m: OfMachine
    try {
      m = JSON.parse(String(bruto)) as OfMachine
    } catch {
      return
    }
    if (this.ligadas.has(maquinaId)) this.sinal(maquinaId)
    if (m.t === 'ola') {
      const mq = this.o.db.atualizaMaquina(maquinaId, {
        estado: 'connected',
        sistema: m.sistema,
        ultimoSinal: Date.now(),
        saiuSemAviso: false,
        erro: null,
      })
      if (mq) {
        this.o.avisa(mq.workspaceId, { tipo: 'maquina', maquina: mq })
        this.o.db.registra({
          workspaceId: mq.workspaceId,
          tipo: 'maquina.ligou',
          atorTipo: 'system',
          atorId: null,
          resumo: `${mq.nome} connected (${m.sistema.host}, version ${m.sistema.versao})`,
          dados: { maquinaId: mq.id },
        })
      }
    } else if (m.t === 'resposta') {
      const l = this.ligadas.get(maquinaId)
      const p = l?.pendentes.get(m.id)
      if (!p || !l) return
      l.pendentes.delete(m.id)
      clearTimeout(p.relogio)
      if (m.ok) p.ok(m.dados)
      else p.falha(new Error(m.erro ?? 'the machine could not do it'))
    } else if (m.t === 'tela-fechou') this.encerraSessao(m.sessao)
    else if (m.t === 'ping') {
      const pong: OfServer = { t: 'pong', n: m.n }
      this.ligadas.get(maquinaId)?.ws.send(JSON.stringify(pong))
    }
  }

  ligaNoServidor(m: Machine, token: string) {
    this.filhas.get(m.id)?.kill()
    const { cmd, env } = this.comandoNoServidor(m, token)
    const filha = Bun.spawn(cmd, { stdout: 'inherit', stderr: 'inherit', env })
    this.filhas.set(m.id, filha)
    return filha
  }

  comandoNoServidor(
    m: Machine,
    token: string,
    origem: Record<string, string | undefined> = Bun.env,
  ): { cmd: string[]; env: Record<string, string> } {
    const raiz = join(resolve(this.o.dataDir), 'maquinas', m.id)
    const args = ['--servidor', this.o.enderecoInterno(), '--raiz', raiz]
    const cmd = this.o.programaMaquina
      ? [this.o.programaMaquina, ...args]
      : [process.execPath, resolve(import.meta.dir, '../../maquina/src/main.ts'), ...args]
    return { cmd, env: { ...safeEnvironment(origem), BROTO_TOKEN: token } }
  }

  ambienteDoDocker(
    token: string,
    origem: Record<string, string | undefined> = Bun.env,
  ): Record<string, string> {
    const docker: Record<string, string> = {}
    for (const [k, v] of Object.entries(origem)) if (v !== undefined && k.startsWith('DOCKER_')) docker[k] = v
    return { ...safeEnvironment(origem), ...docker, BROTO_TOKEN: token }
  }

  async ligaNoDocker(m: Machine, token: string) {
    const tem = Bun.spawnSync(['docker', 'image', 'inspect', 'broto-maquina'], {
      stdout: 'ignore',
      stderr: 'ignore',
    })
    if (tem.exitCode !== 0)
      throw new Falha(
        'the broto-maquina image is missing: run "docker build -f apps/maquina/Dockerfile -t broto-maquina ." in the project folder',
      )
    const endereco = this.o.enderecoInterno().replace('localhost', 'host.docker.internal')
    const p = Bun.spawnSync(
      [
        'docker',
        'run',
        '-d',
        '--name',
        `broto-maquina-${m.id}`,
        '--add-host',
        'host.docker.internal:host-gateway',
        '--shm-size',
        '1g',
        '-e',
        `BROTO_SERVIDOR=${endereco}`,
        '-e',
        'BROTO_TOKEN',
        '-v',
        `broto-maquina-${m.id}:/dados`,
        '--restart',
        'unless-stopped',
        'broto-maquina',
      ],
      { env: this.ambienteDoDocker(token) },
    )
    if (p.exitCode !== 0)
      throw new Falha('Docker refused: {reason}', { reason: p.stderr.toString().slice(0, 300) })
  }

  remove(m: Machine) {
    const l = this.ligadas.get(m.id)
    if (l) {
      const tchau: OfServer = { t: 'tchau', motivo: 'removida' }
      l.ws.send(JSON.stringify(tchau))
      l.ws.close(4001, 'removida')
    }
    this.filhas.get(m.id)?.kill()
    this.filhas.delete(m.id)
    if (m.tipo === 'docker') Bun.spawnSync(['docker', 'rm', '-f', `broto-maquina-${m.id}`])
  }

  encerra() {
    for (const f of this.filhas.values()) f.kill()
    for (const l of this.ligadas.values()) l.ws.close()
  }
}
