import { statfs } from 'node:fs/promises'
import { cpus, freemem, hostname, loadavg, platform, release, totalmem, uptime } from 'node:os'
import { type DaMaquina, type DoServidor, type Ordem, VERSAO_PROTOCOLO } from '@broto/tipos'
import { rodaComLimites } from '@broto/tipos/comando'
import { GerenteDeProcessos } from '@broto/tipos/processos'
import { ambienteDoAgente, programasInstalados } from './ambiente'
import { arquivo } from './arquivos'
import { atualizaPrograma } from './atualiza'
import { leBaixado, listaBaixados } from './baixados'
import { Computador, recursosDoComputador } from './computador'
import { Retratos } from './retratos'
import { Andamento, confereConexao, vigiaSono } from './sono'
import { filtroSomenteVer, recursos, Telas } from './tela'
import { RegistroDeUso } from './uso'

export interface OpcoesMaquina {
  servidor: string
  token: string
  raiz: string
  log?: (msg: string) => void
  relogioDoSono?: { agora: () => number; agenda: (f: () => void, ms: number) => { para: () => void } }
  computador?: boolean
  usa?: (agente: string, acao: string) => void
  atualiza?: { arquivo: string; reinicia: () => void }
}

const LIMITE_SAIDA = 20_000
const INTERVALO_ENTRE_RETRATOS_MS = 30_000
const ESPERA_PARA_A_RESPOSTA_SAIR_MS = 50
const CODIGO_TOKEN_RECUSADO = 4001
const ws = (http: string) => http.replace(/^http/, 'ws').replace(/\/$/, '')

async function rodaComandoNaPasta(
  o: Extract<Ordem, { tipo: 'exec' }>,
  pasta: string,
  display: number | null,
  computador: boolean,
) {
  const cmd =
    process.platform === 'win32'
      ? ['powershell', '-NoProfile', '-NonInteractive', '-Command', o.comando]
      : ['bash', '-lc', `set -o pipefail\n${o.comando}`]
  const r = await rodaComLimites(
    cmd,
    {
      cwd: pasta,
      env: ambienteDoAgente({ pasta, computador, display, extra: o.env }),
    },
    {
      segundos: Math.min(600, o.segundos ?? 120),
      maxSaidaKb: Math.min(10_240, Math.max(1, o.maxSaidaKb ?? 256)),
    },
  )
  const tudo = r.saida.replace('\n[stderr]\n', '\n')
  return {
    saida: tudo.length > LIMITE_SAIDA ? `${tudo.slice(0, LIMITE_SAIDA)}\n… (cortado)` : tudo,
    codigo: r.codigo,
    ...(r.estouro ? { estouro: r.estouro } : {}),
  }
}

export function conectaMaquina(op: OpcoesMaquina) {
  const log = op.log ?? (() => {})
  const computador = Boolean(op.computador)
  const telas = computador ? new Computador(op.raiz, op.usa) : new Telas(op.raiz)
  const usos = new RegistroDeUso()
  const processos = new GerenteDeProcessos()
  const retratos = new Retratos(op.raiz)
  const ultimoRetrato = new Map<string, number>()
  const semRetrato = new Map<string, string>()
  const rodando = new Map<string, number>()
  const andamento = new Andamento()
  const streams = new Map<string, { vnc: import('node:net').Socket; canal: WebSocket }>()
  let socket: WebSocket | null = null
  let parado = false
  let espera = 500
  let tentativa: ReturnType<typeof setTimeout> | undefined

  const manda = (m: DaMaquina) => socket?.readyState === WebSocket.OPEN && socket.send(JSON.stringify(m))

  const obedece = async (o: Ordem): Promise<unknown> => {
    if (
      o.tipo === 'tela' ||
      o.tipo === 'mouse' ||
      o.tipo === 'teclado' ||
      o.tipo === 'navegador' ||
      o.tipo === 'pagina'
    )
      usos.registra(o.agente, o.agente, o.conversa)
    switch (o.tipo) {
      case 'uso-tela':
        return usos.usos(o.agente)
      case 'baixados':
      case 'baixado':
        if (computador)
          throw new Error('neste computador os downloads vão para a pasta da pessoa: peça o arquivo a ela')
        return o.tipo === 'baixados'
          ? { arquivos: listaBaixados(telas.pasta(o.agente)) }
          : leBaixado(telas.pasta(o.agente), o.nome)
      case 'exec':
        op.usa?.(o.agente, `comando: ${o.comando.slice(0, 80)}`)
        {
          const pasta = telas.pasta(o.agente)
          rodando.set(o.agente, (rodando.get(o.agente) ?? 0) + 1)
          try {
            const agora = Date.now()
            let retrato: string | undefined
            if (agora - (ultimoRetrato.get(o.agente) ?? 0) > INTERVALO_ENTRE_RETRATOS_MS) {
              ultimoRetrato.set(o.agente, agora)
              try {
                const t = retratos.tirar(o.agente, pasta)
                if (t.ok) {
                  retrato = t.id
                  semRetrato.delete(o.agente)
                } else {
                  const motivo = t.motivo.replace(/ \(\d+ MB\)$/, '')
                  if (semRetrato.get(o.agente) !== motivo)
                    log(`sem ponto de volta para ${o.agente}: ${t.motivo}`)
                  semRetrato.set(o.agente, motivo)
                }
              } catch {
                if (semRetrato.get(o.agente) !== 'falha')
                  log(`sem ponto de volta para ${o.agente}: falha ao tirar o retrato`)
                semRetrato.set(o.agente, 'falha')
              }
            }
            const r = await rodaComandoNaPasta(o, pasta, telas.display(o.agente), computador)
            return retrato ? { ...r, retrato } : r
          } finally {
            const n = (rodando.get(o.agente) ?? 1) - 1
            if (n <= 0) rodando.delete(o.agente)
            else rodando.set(o.agente, n)
          }
        }
      case 'arquivo': {
        const { tipo: _, agente, ...ordem } = o
        return arquivo(telas.pasta(agente), ordem)
      }
      case 'processo': {
        const pasta = telas.pasta(o.agente)
        if (o.acao === 'listar') return { processos: processos.lista(o.agente, pasta) }
        if (o.acao === 'ver') return processos.ve(o.agente, pasta, o.id, o.linhas)
        if (o.acao === 'parar') return processos.para(o.agente, pasta, o.id)
        op.usa?.(o.agente, `processo: ${o.comando.slice(0, 80)}`)
        const display = telas.display(o.agente)
        return processos.inicia({
          agente: o.agente,
          pasta,
          comando: o.comando,
          ...(o.nome ? { nome: o.nome } : {}),
          ...(o.segredos ? { segredos: o.segredos } : {}),
          ...(o.github ? { github: true } : {}),
          env: ambienteDoAgente({ pasta, computador, display, extra: o.env }),
        })
      }
      case 'retratos': {
        const pasta = telas.pasta(o.agente)
        if (o.acao === 'listar') return { retratos: retratos.lista(o.agente, pasta) }
        if (o.acao === 'apagar') {
          retratos.apaga(o.agente)
          ultimoRetrato.delete(o.agente)
          return { ok: true }
        }
        if (o.acao === 'mudancas') {
          const m = retratos.mudancas(o.agente, pasta, o.id)
          return m ?? { erro: 'Esse ponto de volta não existe.' }
        }
        ultimoRetrato.delete(o.agente)
        return retratos.volta(o.agente, pasta, o.id, (rodando.get(o.agente) ?? 0) > 0)
      }
      case 'tela':
        return telas.foto(o.agente)
      case 'miniatura':
        return telas.miniatura(o.agente, Math.min(960, Math.max(160, o.largura ?? 480)))
      case 'mouse':
        return telas.mouse(o.agente, o)
      case 'teclado':
        return telas.teclado(o.agente, o)
      case 'navegador':
        return telas.navegador(o.agente, o.url)
      case 'navegador-fecha':
        return telas.fechaNavegador(o.agente)
      case 'pagina': {
        const { tipo: _, agente, ...acao } = o
        return telas.pagina(agente, acao)
      }
      case 'desliga-tela':
        usos.esquece(o.agente)
        telas.desliga(o.agente)
        return { ok: true }
      case 'saude': {
        const disco = await statfs(op.raiz).catch(() => null)
        const gb = (n: number) => Math.round((n / 1024 ** 3) * 10) / 10
        return {
          carga: Math.round(((loadavg()[0] ?? 0) / Math.max(1, cpus().length)) * 100) / 100,
          memoriaUsadaMb: Math.round((totalmem() - freemem()) / 1024 / 1024),
          memoriaMb: Math.round(totalmem() / 1024 / 1024),
          disco: disco
            ? {
                usadoGb: gb((disco.blocks - disco.bfree) * disco.bsize),
                totalGb: gb(disco.blocks * disco.bsize),
              }
            : null,
          ligadaHa: Math.round(uptime()),
          telas: telas.abertas(),
        }
      }
      case 'reinicia':
        setTimeout(() => {
          log('reiniciando a pedido do servidor')
          for (const st of streams.values()) {
            st.vnc.destroy()
            st.canal.close()
          }
          streams.clear()
          telas.desligaTudo()
          socket?.close()
        }, ESPERA_PARA_A_RESPOSTA_SAIR_MS)
        return { ok: true }
    }
  }

  const abreTela = async (sessao: string, agente: string, somenteVer: boolean) => {
    try {
      const vnc = await telas.abreVnc(agente)
      const canal = new WebSocket(
        `${ws(op.servidor)}/api/maquina/tela?sessao=${encodeURIComponent(sessao)}&token=${encodeURIComponent(op.token)}`,
      )
      canal.binaryType = 'arraybuffer'
      const filtro = somenteVer ? filtroSomenteVer() : null
      const fecha = () => {
        vnc.destroy()
        if (canal.readyState <= WebSocket.OPEN) canal.close()
        if (streams.delete(sessao)) manda({ t: 'tela-fechou', sessao })
      }
      const fila: Buffer[] = []
      vnc.on('data', (d: Buffer) => {
        if (canal.readyState === WebSocket.OPEN) canal.send(d)
        else fila.push(d)
      })
      canal.onopen = () => {
        for (const d of fila.splice(0)) canal.send(d)
      }
      canal.onmessage = (e) => {
        const d = Buffer.from(e.data as ArrayBuffer)
        const passa = filtro ? filtro(d) : d
        if (passa.length) vnc.write(passa)
      }
      canal.onclose = fecha
      vnc.on('close', fecha)
      vnc.on('error', fecha)
      streams.set(sessao, { vnc, canal })
    } catch (e) {
      log(`tela de ${agente}: ${(e as Error).message}`)
      manda({ t: 'tela-fechou', sessao })
    }
  }

  const liga = () => {
    if (parado) return
    clearTimeout(tentativa)
    const s = new WebSocket(`${ws(op.servidor)}/api/maquina/canal?token=${encodeURIComponent(op.token)}`)
    socket = s
    const conexao = andamento.novaConexao()
    s.onopen = () => {
      espera = 500
      const r = computador ? recursosDoComputador() : recursos()
      manda({
        t: 'ola',
        versao: VERSAO_PROTOCOLO,
        sistema: {
          so: `${platform()} ${release()}`,
          host: hostname(),
          cpus: cpus().length,
          memoriaMb: Math.round(totalmem() / 1024 / 1024),
          tela: r.tela,
          navegador: Boolean(r.navegador),
          versao: '0.1.0',
          programas: programasInstalados(),
        },
      })
      log(`ligada em ${op.servidor}`)
      const at = op.atualiza
      if (at) void atualizaPrograma({ servidor: op.servidor, ...at, log })
    }
    s.onmessage = async (e) => {
      let m: DoServidor
      try {
        m = JSON.parse(String(e.data)) as DoServidor
      } catch {
        return
      }
      if (m.t === 'pede') {
        if (m.nomeAgente && 'agente' in m.ordem) telas.nomeia(m.ordem.agente, m.nomeAgente)
        andamento.comeca(conexao, m.id, m.ordem.tipo)
        let resposta: DaMaquina
        try {
          resposta = { t: 'resposta', id: m.id, ok: true, dados: await obedece(m.ordem) }
        } catch (erro) {
          resposta = { t: 'resposta', id: m.id, ok: false, erro: (erro as Error).message }
        }
        if (andamento.termina(conexao, m.id) && socket === s) manda(resposta)
      } else if (m.t === 'abre-tela') abreTela(m.sessao, m.agente, m.somenteVer)
      else if (m.t === 'fecha-tela') {
        const st = streams.get(m.sessao)
        st?.vnc.destroy()
        st?.canal.close()
        streams.delete(m.sessao)
      } else if (m.t === 'pong') {
        if (esperandoPong && m.n === esperandoPong.n) esperandoPong.ok()
      } else if (m.t === 'tchau') {
        log(`o servidor desligou esta máquina: ${m.motivo}`)
        para()
      }
    }
    s.onclose = (e) => {
      const eraAtual = socket === s
      if (eraAtual) socket = null
      for (const o of andamento.interrompidas(conexao))
        log(`ordem interrompida pela queda da conexão: ${o.tipo} (${o.id})`)
      if (parado) return
      if (!eraAtual) return
      if (e.code === CODIGO_TOKEN_RECUSADO) {
        log('o servidor recusou o token desta máquina')
        parado = true
        return
      }
      tentativa = setTimeout(liga, espera)
      espera = Math.min(espera * 2, 15_000)
    }
    s.onerror = () => {}
  }

  let esperandoPong: { n: number; ok: () => void } | null = null
  let ping = 0
  const reconectaAgora = () => {
    espera = 500
    const velha = socket
    socket = null
    velha?.close(4002, 'acordou')
    liga()
  }
  const sono = vigiaSono({
    ...(op.relogioDoSono ?? {}),
    acordou: (ms) => {
      if (parado) return
      const s = socket
      void confereConexao({
        n: ++ping,
        manda: (n) => {
          if (!s || s.readyState !== WebSocket.OPEN) return false
          s.send(JSON.stringify({ t: 'ping', n }))
          return true
        },
        esperaPong: (n, limite) =>
          new Promise((ok) => {
            const t = setTimeout(() => {
              if (esperandoPong?.n === n) esperandoPong = null
              ok(false)
            }, limite)
            esperandoPong = {
              n,
              ok: () => {
                clearTimeout(t)
                esperandoPong = null
                ok(true)
              },
            }
          }),
      }).then((viva) => {
        if (parado || socket !== s) return
        if (viva) {
          log(`o relógio pulou ${Math.round(ms / 1000)} s, mas a conexão está viva; segue`)
          return
        }
        log(`acordou depois de ${Math.round(ms / 1000)} s parada; reconectando`)
        reconectaAgora()
      })
    },
  })

  const para = () => {
    parado = true
    sono.para()
    clearTimeout(tentativa)
    for (const st of streams.values()) {
      st.vnc.destroy()
      st.canal.close()
    }
    streams.clear()
    socket?.close()
    telas.desligaTudo()
  }

  liga()
  return { para, telas }
}
