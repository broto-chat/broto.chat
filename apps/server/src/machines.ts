import { join, resolve } from 'node:path'
import type { Db } from '@broto/db'
import type { MaquinasDoMotor } from '@broto/engine'
import type {
  ExecResponse,
  Id,
  Machine,
  MacPermission,
  Notice,
  OfMachine,
  OfServer,
  Order,
  RegisteredOrder,
  ScreenResponse,
  ScreenState,
  ThumbnailResponse,
} from '@broto/types'
import {
  currentPath,
  fellWithoutNotice,
  type MachineSituation,
  machineSituation,
  outsideMachineReason,
  safeEnvironment,
} from '@broto/types'
import { moveSecretsToStdin } from '@broto/types/stdinSecrets'
import type { Server, ServerWebSocket, Subprocess } from 'bun'
import { COOKIE } from './auth'
import { Failure } from './failure'
import { PermissionNotices } from './machinePermission'

function summaryWithoutTyped(o: Order): string {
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
export const newToken = () =>
  `bm_${Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')}`
export const hashToken = hash

type Data =
  | { tipo: 'canal'; maquinaId: Id }
  | { tipo: 'tela-maquina'; sessao: string }
  | { tipo: 'tela-pessoa'; sessao: string }

interface Session {
  maquinaId: Id
  workspaceId: Id
  agenteId: Id
  pessoaId: Id
  somenteVer: boolean
  pessoa: ServerWebSocket<Data> | null
  maquina: ServerWebSocket<Data> | null
  daPessoaAntesDaMaquina: (string | Buffer)[]
}

interface Enabled {
  ws: ServerWebSocket<Data>
  pendentes: Map<
    string,
    { ok: (v: unknown) => void; falha: (e: Error) => void; relogio: Timer; ordem: Order }
  >
}

export interface MachineOptions {
  db: Db
  avisa: (ws: Id, a: Notice) => void
  enderecoInterno: () => string
  dataDir: string
  programaMaquina?: string | undefined
  podeAssumir?: (workspaceId: Id, personId: Id, agentId: Id) => boolean
  aoDevolver?: (d: { workspaceId: Id; maquinaId: Id; agenteId: Id; pessoaId: Id }) => void
  origemPermitida?: (origin: string, host: string | null) => boolean
  esperaMs?: number
}

const BATIDA_MS = 30_000
const RECORD_SIGNAL_MS = 60_000

export interface MachineUsages {
  ultimo: { conversaId: string | null; agenteId: string; em: number; acoes: number } | null
  recentes: { conversaId: string | null; agenteId: string; em: number; acoes: number }[]
}

export class CentralMachines implements MaquinasDoMotor {
  private ligadas = new Map<Id, Enabled>()
  private sessoes = new Map<string, Session>()
  private assumidas = new Map<string, Id>()
  private filhas = new Map<Id, Subprocess>()
  private seq = 0
  private vistas = new Map<Id, number>()
  private sinalGravadoEm = new Map<Id, number>()
  private esperando = new Map<Id, Set<() => void>>()
  private batidas: Timer | undefined

  constructor(private o: MachineOptions) {}

  enabled(id: Id) {
    return this.ligadas.has(id)
  }

  situation(machineId: Id): { situacao: MachineSituation; vistaEm: number | null } {
    const m = this.o.db.machine(machineId)
    const seenIn = this.vistas.get(machineId) ?? m?.ultimoSinal ?? null
    const connected = this.ligadas.has(machineId)
    return {
      situacao: machineSituation(
        { conectada: connected, vistaEm: seenIn, saiuSemAviso: m?.saiuSemAviso ?? false },
        Date.now(),
      ),
      vistaEm: seenIn,
    }
  }

  async wait(machineId: Id, signal?: AbortSignal): Promise<void> {
    if (this.situation(machineId).situacao === 'ligada') return
    if (signal?.aborted) throw new Failure('the work was stopped while waiting for the machine')
    const start = Date.now()
    const end = await new Promise<'voltou' | 'tempo' | 'parou'>((acaba) => {
      const list = this.esperando.get(machineId) ?? new Set<() => void>()
      this.esperando.set(machineId, list)
      const finish = (as: 'voltou' | 'tempo' | 'parou') => {
        clearTimeout(clock)
        list.delete(ready)
        signal?.removeEventListener('abort', stopped)
        acaba(as)
      }
      const clock = setTimeout(() => finish('tempo'), this.o.esperaMs ?? 120_000)
      const ready = () => finish('voltou')
      const stopped = () => finish('parou')
      list.add(ready)
      signal?.addEventListener('abort', stopped, { once: true })
      this.ligadas.get(machineId)?.ws.ping()
    })
    if (end === 'voltou') return
    if (end === 'parou') throw new Failure('the work was stopped while waiting for the machine')
    const { situacao, vistaEm } = this.situation(machineId)
    const m = this.o.db.machine(machineId)
    const timezone = (m && this.o.db.workspace(m.workspaceId)?.ajustes.fuso) || 'America/Sao_Paulo'
    const now = Date.now()
    throw new Failure(
      outsideMachineReason({ situacao, vistaEm, esperouMs: now - start, agora: now, fuso: timezone }),
    )
  }

  private signal(machineId: Id) {
    const now = Date.now()
    this.vistas.set(machineId, now)
    for (const ready of [...(this.esperando.get(machineId) ?? [])]) ready()
    if (now - (this.sinalGravadoEm.get(machineId) ?? 0) < RECORD_SIGNAL_MS) return
    this.sinalGravadoEm.set(machineId, now)
    this.o.db.updateMachine(machineId, { ultimoSinal: now })
  }

  private registros = new Map<Id, RegisteredOrder[]>()

  record(machineId: Id): RegisteredOrder[] {
    return [...(this.registros.get(machineId) ?? [])].reverse()
  }

  private register(machineId: Id, r: RegisteredOrder) {
    const l = this.registros.get(machineId) ?? []
    l.push(r)
    if (l.length > 200) l.splice(0, l.length - 200)
    this.registros.set(machineId, l)
  }

  request<T = unknown>(machineId: Id, order: Order, ms = 130_000): Promise<T> {
    const l = this.ligadas.get(machineId)
    if (!l) return Promise.reject(new Failure("this agent's machine is off"))
    const id = `o${++this.seq}`
    const start = Date.now()
    const note = (ok: boolean, error: string | null) => {
      if (order.tipo === 'tela' || order.tipo === 'miniatura' || order.tipo === 'saude') return
      this.register(machineId, {
        em: start,
        agenteId: 'agente' in order ? order.agente : null,
        tipo: order.tipo,
        resumo: summaryWithoutTyped(order),
        ok,
        erro: error,
        ms: Date.now() - start,
      })
    }
    this.notifyUsage(machineId, order)
    return new Promise<T>((ok, failure) => {
      const clock = setTimeout(() => {
        l.pendentes.delete(id)
        note(false, 'did not respond in time')
        failure(new Failure('the machine did not respond in time'))
      }, ms)
      l.pendentes.set(id, {
        ok: (v) => {
          note(true, null)
          ;(ok as (v: unknown) => void)(v)
        },
        falha: (e) => {
          note(false, e.message.slice(0, 200))
          failure(e)
        },
        relogio: clock,
        ordem: order,
      })
      const agentName = 'agente' in order ? this.o.db.agent(order.agente)?.nome : undefined
      const m: OfServer = { t: 'pede', id, ordem: order, ...(agentName ? { nomeAgente: agentName } : {}) }
      l.ws.send(JSON.stringify(m))
    })
  }

  screenUsage(machineId: Id, agent: Id) {
    return this.request<MachineUsages>(machineId, { tipo: 'uso-tela', agente: agent }, 10_000)
  }

  private ultimoUsoAvisadoPorTela = new Map<string, { conversa: string | null; em: number }>()

  private permissionNotices = new PermissionNotices()

  private noticePermission(machineId: Id, o: Order, permissao: MacPermission) {
    const m = this.o.db.machine(machineId)
    const n = m ? this.permissionNotices.notice(machineId, o, permissao) : null
    if (m && n) this.o.avisa(m.workspaceId, n)
  }

  private notifyUsage(machineId: Id, o: Order) {
    if (!('agente' in o) || !['tela', 'mouse', 'teclado', 'navegador', 'pagina'].includes(o.tipo)) return
    const conversation = 'conversa' in o ? (o.conversa ?? null) : null
    const key = `${machineId}:${o.agente}`
    const now = Date.now()
    const ant = this.ultimoUsoAvisadoPorTela.get(key)
    if (ant && ant.conversa === conversation && now - ant.em < 120_000) return
    this.ultimoUsoAvisadoPorTela.set(key, { conversa: conversation, em: now })
    const m = this.o.db.machine(machineId)
    if (m)
      this.o.avisa(m.workspaceId, { tipo: 'tela_uso', maquinaId: machineId, agenteId: o.agente, em: now })
  }

  exec(machineId: Id, o: Omit<Extract<Order, { tipo: 'exec' }>, 'tipo'>) {
    return this.request<ExecResponse>(machineId, { tipo: 'exec', ...o }, ((o.segundos ?? 120) + 10) * 1000)
  }

  screen(machineId: Id, agent: Id) {
    return this.request<ScreenResponse>(machineId, { tipo: 'tela', agente: agent }, 30_000)
  }

  thumbnail(machineId: Id, agent: Id, width = 480) {
    return this.request<ThumbnailResponse>(
      machineId,
      { tipo: 'miniatura', agente: agent, largura: width },
      15_000,
    )
  }

  assumedBy(machineId: Id, agentId: Id) {
    return this.assumidas.get(`${machineId}:${agentId}`) ?? null
  }

  screenState(machineId: Id, agentId: Id): ScreenState {
    const assistindo = [...this.sessoes.values()].filter(
      (s) => s.maquinaId === machineId && s.agenteId === agentId && s.pessoa,
    ).length
    const wsId = this.o.db.machine(machineId)?.workspaceId
    return {
      maquinaId: machineId,
      agenteId: agentId,
      assumidaPor: this.assumedBy(machineId, agentId),
      assistindo,
      devolucao: wsId ? this.o.db.screenReturn(wsId, machineId, agentId) : null,
    }
  }

  private notifyScreen(s: Session) {
    this.o.avisa(s.workspaceId, { tipo: 'tela', tela: this.screenState(s.maquinaId, s.agenteId) })
  }

  upgrade(req: Request, server: Server<Data>): boolean {
    const url = new URL(req.url)
    const path = currentPath(url.pathname) ?? url.pathname
    if (path === '/api/machine/channel') {
      const m = this.o.db.machineByToken(hash(url.searchParams.get('token') ?? ''))
      if (!m) {
        return server.upgrade(req, { data: { tipo: 'canal', maquinaId: '' } })
      }
      return server.upgrade(req, { data: { tipo: 'canal', maquinaId: m.id } })
    }
    if (path === '/api/machine/screen') {
      const session = url.searchParams.get('sessao') ?? ''
      const s = this.sessoes.get(session)
      const m = this.o.db.machineByToken(hash(url.searchParams.get('token') ?? ''))
      if (!s || !m || m.id !== s.maquinaId) return false
      return server.upgrade(req, { data: { tipo: 'tela-maquina', sessao: session } })
    }
    const p = path.match(/^\/api\/w\/([^/]+)\/machines\/([^/]+)\/screen\/([^/]+)$/)
    if (p) {
      const origin = req.headers.get('origin')
      if (origin && this.o.origemPermitida && !this.o.origemPermitida(origin, req.headers.get('host')))
        return false
      const [, ws = '', machineId = '', agentId = ''] = p
      const token = (req.headers.get('cookie') ?? '')
        .split(/;\s*/)
        .find((c) => c.startsWith(`${COOKIE}=`))
        ?.slice(COOKIE.length + 1)
      const person = token ? this.o.db.sessionPerson(hash(decodeURIComponent(token))) : null
      const m = this.o.db.machine(machineId)
      const agent = this.o.db.agent(agentId)
      if (!person || !this.o.db.role(ws, person.id) || m?.workspaceId !== ws || agent?.workspaceId !== ws)
        return false
      const l = this.ligadas.get(machineId)
      if (!l) return false
      const onlySee = url.searchParams.get('modo') !== 'assumir'
      if (!onlySee && this.o.podeAssumir && !this.o.podeAssumir(ws, person.id, agentId)) return false
      const session = `s${++this.seq}${Math.random().toString(36).slice(2, 8)}`
      this.sessoes.set(session, {
        maquinaId: machineId,
        workspaceId: ws,
        agenteId: agentId,
        pessoaId: person.id,
        somenteVer: onlySee,
        pessoa: null,
        maquina: null,
        daPessoaAntesDaMaquina: [],
      })
      const ok = server.upgrade(req, { data: { tipo: 'tela-pessoa', sessao: session } })
      if (!ok) this.sessoes.delete(session)
      return ok
    }
    return false
  }

  readonly websocket = {
    open: (ws: ServerWebSocket<Data>) => {
      const d = ws.data
      if (d.tipo === 'canal') {
        if (!d.maquinaId) return ws.close(4001, 'token recusado')
        const old = this.ligadas.get(d.maquinaId)
        if (old) old.ws.close(4000, 'another connection from this machine')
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
          this.o.db.register({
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
        this.notifyScreen(s)
      } else {
        s.maquina = ws
        for (const x of s.daPessoaAntesDaMaquina.splice(0)) ws.send(x)
      }
    },
    message: (ws: ServerWebSocket<Data>, msg: string | Buffer) => {
      const d = ws.data
      if (d.tipo === 'canal') return this.ofMachine(d.maquinaId, msg)
      const s = this.sessoes.get(d.sessao)
      if (!s) return
      const other = d.tipo === 'tela-pessoa' ? s.maquina : s.pessoa
      if (other) other.send(msg)
      else if (d.tipo === 'tela-pessoa') s.daPessoaAntesDaMaquina.push(msg)
    },
    pong: (ws: ServerWebSocket<Data>) => {
      const d = ws.data
      if (d.tipo === 'canal' && this.ligadas.get(d.maquinaId)?.ws === ws) this.signal(d.maquinaId)
    },
    close: (ws: ServerWebSocket<Data>, code?: number) => {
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
          p.falha(new Failure('the machine shut down in the middle of the work'))
        }
        const m = this.o.db.updateMachine(d.maquinaId, {
          estado: 'disconnected',
          ultimoSinal: this.vistas.get(d.maquinaId) ?? Date.now(),
          saiuSemAviso: fellWithoutNotice(code),
        })
        if (m) {
          this.o.avisa(m.workspaceId, { tipo: 'maquina', maquina: m })
          this.o.db.register({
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
      this.endSession(d.sessao)
    },
  }

  private endSession(session: string) {
    const s = this.sessoes.get(session)
    if (!s) return
    this.sessoes.delete(session)
    s.pessoa?.close()
    s.maquina?.close()
    const key = `${s.maquinaId}:${s.agenteId}`
    if (!s.somenteVer && this.assumidas.get(key) === s.pessoaId) {
      this.assumidas.delete(key)
      const at = Date.now()
      this.o.db.registerScreenReturn({
        workspaceId: s.workspaceId,
        maquinaId: s.maquinaId,
        agenteId: s.agenteId,
        pessoaId: s.pessoaId,
        em: at,
      })
      this.o.db.register({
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
    const m: OfServer = { t: 'fecha-tela', sessao: session }
    this.ligadas.get(s.maquinaId)?.ws.send(JSON.stringify(m))
    this.notifyScreen(s)
  }

  private ofMachine(machineId: Id, raw: string | Buffer) {
    let m: OfMachine
    try {
      m = JSON.parse(String(raw)) as OfMachine
    } catch {
      return
    }
    if (this.ligadas.has(machineId)) this.signal(machineId)
    if (m.t === 'ola') {
      const mq = this.o.db.updateMachine(machineId, {
        estado: 'connected',
        sistema: m.sistema,
        ultimoSinal: Date.now(),
        saiuSemAviso: false,
        erro: null,
      })
      if (mq) {
        this.o.avisa(mq.workspaceId, { tipo: 'maquina', maquina: mq })
        this.o.db.register({
          workspaceId: mq.workspaceId,
          tipo: 'maquina.ligou',
          atorTipo: 'system',
          atorId: null,
          resumo: `${mq.nome} connected (${m.sistema.host}, version ${m.sistema.versao})`,
          dados: { maquinaId: mq.id },
        })
      }
    } else if (m.t === 'resposta') {
      const l = this.ligadas.get(machineId)
      const p = l?.pendentes.get(m.id)
      if (!p || !l) return
      l.pendentes.delete(m.id)
      clearTimeout(p.relogio)
      if (m.ok) p.ok(m.dados)
      else {
        if (m.permissao) this.noticePermission(machineId, p.ordem, m.permissao)
        p.falha(new Error(m.erro ?? 'the machine could not do it'))
      }
    } else if (m.t === 'tela-fechou') this.endSession(m.sessao)
    else if (m.t === 'ping') {
      const pong: OfServer = { t: 'pong', n: m.n }
      this.ligadas.get(machineId)?.ws.send(JSON.stringify(pong))
    }
  }

  enableInServer(m: Machine, token: string) {
    this.filhas.get(m.id)?.kill()
    const { cmd, env, input } = this.serverCommand(m, token)
    const filha = Bun.spawn(cmd, { stdin: Buffer.from(input), stdout: 'inherit', stderr: 'inherit', env })
    this.filhas.set(m.id, filha)
    return filha
  }

  serverCommand(
    m: Machine,
    token: string,
    origin: Record<string, string | undefined> = Bun.env,
  ): { cmd: string[]; env: Record<string, string>; input: string } {
    const root = join(resolve(this.o.dataDir), 'maquinas', m.id)
    const args = ['--servidor', this.o.enderecoInterno(), '--raiz', root]
    const cmd = this.o.programaMaquina
      ? [this.o.programaMaquina, ...args]
      : [process.execPath, resolve(import.meta.dir, '../../machine/src/main.ts'), ...args]
    const { BROTO_GUARD } = origin
    const guard = BROTO_GUARD ? { BROTO_GUARD } : {}
    return { cmd, ...moveSecretsToStdin({ ...safeEnvironment(origin), ...guard, BROTO_TOKEN: token }) }
  }

  dockerEnvironment(
    token: string,
    origin: Record<string, string | undefined> = Bun.env,
  ): Record<string, string> {
    const docker: Record<string, string> = {}
    for (const [k, v] of Object.entries(origin)) if (v !== undefined && k.startsWith('DOCKER_')) docker[k] = v
    return { ...safeEnvironment(origin), ...docker, BROTO_TOKEN: token }
  }

  async enableInDocker(m: Machine, token: string) {
    const has = Bun.spawnSync(['docker', 'image', 'inspect', 'broto-maquina'], {
      stdout: 'ignore',
      stderr: 'ignore',
    })
    if (has.exitCode !== 0)
      throw new Failure(
        'the broto-maquina image is missing: run "docker build -f apps/machine/Dockerfile -t broto-maquina ." in the project folder',
      )
    const address = this.o.enderecoInterno().replace('localhost', 'host.docker.internal')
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
        `BROTO_SERVIDOR=${address}`,
        '-e',
        'BROTO_TOKEN',
        '-v',
        `broto-maquina-${m.id}:/dados`,
        '--restart',
        'unless-stopped',
        'broto-maquina',
      ],
      { env: this.dockerEnvironment(token) },
    )
    if (p.exitCode !== 0)
      throw new Failure('Docker refused: {reason}', { reason: p.stderr.toString().slice(0, 300) })
  }

  remove(m: Machine) {
    const l = this.ligadas.get(m.id)
    if (l) {
      const bye: OfServer = { t: 'tchau', motivo: 'removida' }
      l.ws.send(JSON.stringify(bye))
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
