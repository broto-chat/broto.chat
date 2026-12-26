import { statfs } from 'node:fs/promises'
import { cpus, freemem, hostname, loadavg, platform, release, totalmem, uptime } from 'node:os'
import { basename } from 'node:path'
import { type OfMachine, type OfServer, type Order, PROTOCOL_VERSION } from '@broto/types'
import { runWithLimits } from '@broto/types/command'
import { ProcessManager } from '@broto/types/processes'
import { Computer, computerResources } from './computer'
import { downloadedFolder, downloadedList, readDownloaded } from './downloaded'
import { agentEnvironment, installedPrograms } from './environment'
import { file } from './files'
import { type Guard, guardFor, isolatedEnvironment } from './guard'
import type { Job } from './guardedJob'
import { t } from './i18n'
import { permissionOf } from './missingPermission'
import { setNetwork } from './networkFilter'
import { type Changes, type Portrait, type PortraitResult, Portraits, type RollbackResult } from './portraits'
import { resources, Screens, viewOnlyFilter } from './screen'
import { Andamento, checkConnection, sleepWatcher } from './sleep'
import { updateProgram } from './update'
import { UsageRecord } from './usage'

export interface MachineOptions {
  servidor: string
  token: string
  raiz: string
  log?: (msg: string) => void
  relogioDoSono?: { agora: () => number; agenda: (f: () => void, ms: number) => { para: () => void } }
  computador?: boolean
  usa?: (agent: string, action: string) => void
  atualiza?: { arquivo: string; reinicia: () => void }
  env?: Record<string, string | undefined>
  idioma?: string
  recusado?: () => void
}

const OUTPUT_LIMIT = 20_000
const INTERVAL_BETWEEN_PORTRAITS_MS = 30_000
const RESPONSE_EXIT_WAIT_MS = 50
const REJECTED_TOKEN_CODE = 4001
const ws = (http: string) => http.replace(/^http/, 'ws').replace(/\/$/, '')

function environmentFor(
  folder: string,
  computer: boolean,
  display: number | null,
  guard: Guard | null,
  extra: Record<string, string> | undefined,
) {
  const env = agentEnvironment({ pasta: folder, computador: computer && !guard, display, extra })
  return guard ? { ...env, ...isolatedEnvironment(folder) } : env
}

async function runCommandInFolder(
  o: Extract<Order, { tipo: 'exec' }>,
  folder: string,
  display: number | null,
  computer: boolean,
  guard: Guard | null,
) {
  const cmd =
    process.platform === 'win32'
      ? ['powershell', '-NoProfile', '-NonInteractive', '-Command', o.comando]
      : ['bash', '-lc', `set -o pipefail\n${o.comando}`]
  const r = await runWithLimits(
    guard?.wrap(cmd) ?? cmd,
    {
      cwd: folder,
      env: environmentFor(folder, computer, display, guard, o.env),
    },
    {
      segundos: Math.min(600, o.segundos ?? 120),
      maxSaidaKb: Math.min(10_240, Math.max(1, o.maxSaidaKb ?? 256)),
    },
  )
  const everything = r.saida.replace('\n[stderr]\n', '\n')
  return {
    saida:
      everything.length > OUTPUT_LIMIT ? `${everything.slice(0, OUTPUT_LIMIT)}\n… (cortado)` : everything,
    codigo: r.codigo,
    ...(r.estouro ? { estouro: r.estouro } : {}),
  }
}

export function connectMachine(op: MachineOptions) {
  const log = op.log ?? (() => {})
  const computer = Boolean(op.computador)
  const guard = guardFor(op.env ?? {}, op.raiz)
  const screens = computer ? new Computer(op.raiz, op.usa, guard) : new Screens(op.raiz, guard)
  const usages = new UsageRecord()
  const processes = new ProcessManager({
    wrap: guard?.wrap,
    records: guard ? (folder) => guard.state('processos', basename(folder)) : undefined,
  })
  const inside = <T>(job: Job, o: { writes?: string[]; path?: string | undefined } = {}) =>
    (guard as Guard).run<T>(job, { ...o, language: op.idioma })
  const folderOf = (agent: string) => {
    const folder = screens.pasta(agent)
    guard?.agentFolder(folder)
    return folder
  }
  const portraits = new Portraits(op.raiz)
  const inPortraits = <T>(job: Job) => inside<T>(job, { writes: [(guard as Guard).portraitsFolder()] })
  const programs = async () =>
    guard ? inside<string[]>({ kind: 'programs' }, { path: op.env?.PATH }) : installedPrograms()
  const lastPortrait = new Map<string, number>()
  const withoutPortrait = new Map<string, string>()
  const running = new Map<string, number>()
  const andamento = new Andamento()
  const streams = new Map<string, { vnc: import('node:net').Socket; canal: WebSocket }>()
  let socket: WebSocket | null = null
  let stopped = false
  let wait = 500
  let attempt: ReturnType<typeof setTimeout> | undefined

  const send = (m: OfMachine) => socket?.readyState === WebSocket.OPEN && socket.send(JSON.stringify(m))

  const obedece = async (o: Order): Promise<unknown> => {
    if (
      o.tipo === 'tela' ||
      o.tipo === 'mouse' ||
      o.tipo === 'teclado' ||
      o.tipo === 'navegador' ||
      o.tipo === 'pagina'
    )
      usages.register(o.agente, o.agente, o.conversa)
    if ((o.tipo === 'navegador' || o.tipo === 'pagina') && o.network)
      setNetwork(o.agente, o.network.exceptions)
    switch (o.tipo) {
      case 'uso-tela':
        return usages.usages(o.agente)
      case 'baixados':
      case 'baixado':
        if (computer) throw new Error(t('conn.downloadsOwner'))
        {
          const dir = guard?.state('baixados', o.agente) ?? downloadedFolder(folderOf(o.agente))
          return o.tipo === 'baixados' ? { arquivos: downloadedList(dir) } : readDownloaded(dir, o.nome)
        }
      case 'exec':
        op.usa?.(o.agente, `comando: ${o.comando.slice(0, 80)}`)
        {
          const folder = folderOf(o.agente)
          running.set(o.agente, (running.get(o.agente) ?? 0) + 1)
          try {
            const now = Date.now()
            let portrait: string | undefined
            if (now - (lastPortrait.get(o.agente) ?? 0) > INTERVAL_BETWEEN_PORTRAITS_MS) {
              lastPortrait.set(o.agente, now)
              try {
                const photo = guard
                  ? await inPortraits<PortraitResult>({
                      kind: 'portraits',
                      action: 'take',
                      root: op.raiz,
                      agent: o.agente,
                      folder,
                    })
                  : portraits.take(o.agente, folder)
                if (photo.ok) {
                  portrait = photo.id
                  withoutPortrait.delete(o.agente)
                } else {
                  const reason = photo.motivo.replace(/ \(\d+ MB\)$/, '')
                  if (withoutPortrait.get(o.agente) !== reason)
                    log(t('snapshot.logNone', { agente: o.agente, motivo: photo.motivo }))
                  withoutPortrait.set(o.agente, reason)
                }
              } catch {
                if (withoutPortrait.get(o.agente) !== 'falha')
                  log(t('snapshot.logFailed', { agente: o.agente }))
                withoutPortrait.set(o.agente, 'falha')
              }
            }
            const r = await runCommandInFolder(o, folder, screens.display(o.agente), computer, guard)
            return portrait ? { ...r, retrato: portrait } : r
          } finally {
            const n = (running.get(o.agente) ?? 1) - 1
            if (n <= 0) running.delete(o.agente)
            else running.set(o.agente, n)
          }
        }
      case 'arquivo': {
        const { tipo: _, agente, ...ordem } = o
        const folder = folderOf(agente)
        return guard ? inside({ kind: 'file', folder, order: ordem }) : file(folder, ordem)
      }
      case 'processo': {
        const folder = folderOf(o.agente)
        if (o.acao === 'listar') return { processos: processes.list(o.agente, folder) }
        if (o.acao === 'ver') return processes.sees(o.agente, folder, o.id, o.linhas)
        if (o.acao === 'parar') return processes.target(o.agente, folder, o.id)
        op.usa?.(o.agente, `processo: ${o.comando.slice(0, 80)}`)
        const display = screens.display(o.agente)
        return processes.start({
          agente: o.agente,
          pasta: folder,
          comando: o.comando,
          ...(o.nome ? { nome: o.nome } : {}),
          ...(o.segredos ? { segredos: o.segredos } : {}),
          ...(o.github ? { github: true } : {}),
          env: environmentFor(folder, computer, display, guard, o.env),
        })
      }
      case 'retratos': {
        if (o.acao === 'apagar') {
          portraits.remove(o.agente)
          lastPortrait.delete(o.agente)
          return { ok: true }
        }
        const folder = folderOf(o.agente)
        const base = { kind: 'portraits', root: op.raiz, agent: o.agente, folder } as const
        if (o.acao === 'listar')
          return {
            retratos: guard
              ? await inPortraits<Portrait[]>({ ...base, action: 'list' })
              : portraits.list(o.agente, folder),
          }
        if (o.acao === 'mudancas') {
          const m = guard
            ? await inPortraits<Changes | null>({ ...base, action: 'changes', id: o.id })
            : portraits.changes(o.agente, folder, o.id)
          return m ?? { erro: t('snapshot.missing') }
        }
        lastPortrait.delete(o.agente)
        const inRun = (running.get(o.agente) ?? 0) > 0
        return guard
          ? inPortraits<RollbackResult>({ ...base, action: 'rollback', id: o.id, inRun })
          : portraits.rollback(o.agente, folder, o.id, inRun)
      }
      case 'tela':
        return screens.foto(o.agente)
      case 'miniatura':
        return screens.miniatura(o.agente, Math.min(960, Math.max(160, o.largura ?? 480)))
      case 'mouse':
        return screens.mouse(o.agente, o)
      case 'teclado':
        return screens.teclado(o.agente, o)
      case 'navegador':
        guard?.address(o.url)
        return screens.navegador(o.agente, o.url)
      case 'navegador-fecha':
        return screens.fechaNavegador(o.agente)
      case 'pagina': {
        const { tipo: _, agente, ...acao } = o
        return screens.pagina(agente, acao)
      }
      case 'desliga-tela':
        usages.forget(o.agente)
        screens.desliga(o.agente)
        return { ok: true }
      case 'saude': {
        const disk = await statfs(op.raiz).catch(() => null)
        const gb = (n: number) => Math.round((n / 1024 ** 3) * 10) / 10
        return {
          carga: Math.round(((loadavg()[0] ?? 0) / Math.max(1, cpus().length)) * 100) / 100,
          memoriaUsadaMb: Math.round((totalmem() - freemem()) / 1024 / 1024),
          memoriaMb: Math.round(totalmem() / 1024 / 1024),
          disco: disk
            ? {
                usadoGb: gb((disk.blocks - disk.bfree) * disk.bsize),
                totalGb: gb(disk.blocks * disk.bsize),
              }
            : null,
          ligadaHa: Math.round(uptime()),
          telas: screens.abertas(),
        }
      }
      case 'reinicia':
        setTimeout(() => {
          log(t('conn.restarting'))
          for (const st of streams.values()) {
            st.vnc.destroy()
            st.canal.close()
          }
          streams.clear()
          screens.desligaTudo()
          socket?.close()
        }, RESPONSE_EXIT_WAIT_MS)
        return { ok: true }
    }
  }

  const openScreen = async (session: string, agent: string, onlySee: boolean) => {
    try {
      const vnc = await screens.abreVnc(agent)
      const channel = new WebSocket(
        `${ws(op.servidor)}/api/machine/screen?sessao=${encodeURIComponent(session)}&token=${encodeURIComponent(op.token)}`,
      )
      channel.binaryType = 'arraybuffer'
      const filter = onlySee ? viewOnlyFilter() : null
      const close = () => {
        vnc.destroy()
        if (channel.readyState <= WebSocket.OPEN) channel.close()
        if (streams.delete(session)) send({ t: 'tela-fechou', sessao: session })
      }
      const queue: Buffer[] = []
      vnc.on('data', (d: Buffer) => {
        if (channel.readyState === WebSocket.OPEN) channel.send(d)
        else queue.push(d)
      })
      channel.onopen = () => {
        for (const d of queue.splice(0)) channel.send(d)
      }
      channel.onmessage = (e) => {
        const d = Buffer.from(e.data as ArrayBuffer)
        const pass = filter ? filter(d) : d
        if (pass.length) vnc.write(pass)
      }
      channel.onclose = close
      vnc.on('close', close)
      vnc.on('error', close)
      streams.set(session, { vnc, canal: channel })
    } catch (e) {
      log(t('conn.screenLog', { agente: agent, mensagem: (e as Error).message }))
      send({ t: 'tela-fechou', sessao: session })
    }
  }

  const enable = () => {
    if (stopped) return
    clearTimeout(attempt)
    const s = new WebSocket(`${ws(op.servidor)}/api/machine/channel?token=${encodeURIComponent(op.token)}`)
    socket = s
    const connection = andamento.newConnection()
    s.onopen = async () => {
      wait = 500
      const programas = await programs().catch(() => [])
      const r = computer ? computerResources() : resources(guard)
      send({
        t: 'ola',
        versao: PROTOCOL_VERSION,
        sistema: {
          so: `${platform()} ${release()}`,
          host: hostname(),
          cpus: cpus().length,
          memoriaMb: Math.round(totalmem() / 1024 / 1024),
          tela: r.tela,
          navegador: Boolean(r.navegador),
          versao: '0.1.0',
          programas,
        },
      })
      log(t('conn.connected', { servidor: op.servidor }))
      const at = op.atualiza
      if (at) void updateProgram({ servidor: op.servidor, ...at, log })
    }
    s.onmessage = async (e) => {
      let m: OfServer
      try {
        m = JSON.parse(String(e.data)) as OfServer
      } catch {
        return
      }
      if (m.t === 'pede') {
        if (m.nomeAgente && 'agente' in m.ordem) screens.nomeia(m.ordem.agente, m.nomeAgente)
        andamento.start(connection, m.id, m.ordem.tipo)
        let response: OfMachine
        try {
          response = { t: 'resposta', id: m.id, ok: true, dados: await obedece(m.ordem) }
        } catch (error) {
          const permissao = permissionOf(error)
          response = {
            t: 'resposta',
            id: m.id,
            ok: false,
            erro: (error as Error).message,
            ...(permissao ? { permissao } : {}),
          }
        }
        if (andamento.finish(connection, m.id) && socket === s) send(response)
      } else if (m.t === 'abre-tela') openScreen(m.sessao, m.agente, m.somenteVer)
      else if (m.t === 'fecha-tela') {
        const st = streams.get(m.sessao)
        st?.vnc.destroy()
        st?.canal.close()
        streams.delete(m.sessao)
      } else if (m.t === 'pong') {
        if (waitingPong && m.n === waitingPong.n) waitingPong.ok()
      } else if (m.t === 'tchau') {
        log(t('conn.shutdown', { motivo: m.motivo }))
        target()
      }
    }
    s.onclose = (e) => {
      const currentEra = socket === s
      if (currentEra) socket = null
      for (const o of andamento.interrupted(connection))
        log(t('conn.interrupted', { tipo: o.tipo, id: o.id }))
      if (stopped) return
      if (!currentEra) return
      if (e.code === REJECTED_TOKEN_CODE) {
        log(t('conn.tokenRefused'))
        target()
        op.recusado?.()
        return
      }
      attempt = setTimeout(enable, wait)
      wait = Math.min(wait * 2, 15_000)
    }
    s.onerror = () => {}
  }

  let waitingPong: { n: number; ok: () => void } | null = null
  let ping = 0
  const reconnectNow = () => {
    wait = 500
    const old = socket
    socket = null
    old?.close(4002, 'acordou')
    enable()
  }
  const sleep = sleepWatcher({
    ...(op.relogioDoSono ?? {}),
    acordou: (ms) => {
      if (stopped) return
      const s = socket
      void checkConnection({
        n: ++ping,
        manda: (n) => {
          if (!s || s.readyState !== WebSocket.OPEN) return false
          s.send(JSON.stringify({ t: 'ping', n }))
          return true
        },
        esperaPong: (n, limit) =>
          new Promise((ok) => {
            const t = setTimeout(() => {
              if (waitingPong?.n === n) waitingPong = null
              ok(false)
            }, limit)
            waitingPong = {
              n,
              ok: () => {
                clearTimeout(t)
                waitingPong = null
                ok(true)
              },
            }
          }),
      }).then((viva) => {
        if (stopped || socket !== s) return
        if (viva) {
          log(t('conn.clockJumped', { s: Math.round(ms / 1000) }))
          return
        }
        log(t('conn.wokeUp', { s: Math.round(ms / 1000) }))
        reconnectNow()
      })
    },
  })

  const target = () => {
    stopped = true
    sleep.para()
    clearTimeout(attempt)
    for (const st of streams.values()) {
      st.vnc.destroy()
      st.canal.close()
    }
    streams.clear()
    socket?.close()
    screens.desligaTudo()
  }

  enable()
  return { para: target, telas: screens }
}
