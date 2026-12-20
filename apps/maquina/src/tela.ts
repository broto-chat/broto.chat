import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { connect, type Socket } from 'node:net'
import { join } from 'node:path'
import { type Subprocess, spawn, spawnSync } from 'bun'
import { preparaVisual, Sessao, temAreaCompleta } from './areaDeTrabalho'
import { ligaCompartilhada } from './arquivos'
import { preparaDownloads } from './baixados'
import { acharNavegador } from './computador'
import {
  type AcaoPagina,
  argsSemTela,
  eventosDoMouse,
  eventosDoTeclado,
  lancaNavegador,
  type MouseNaPagina,
  type Navegador,
  naPagina,
} from './pagina'

const LARGURA = 1280
const ALTURA = 800

export { tem } from './areaDeTrabalho'

import { tem } from './areaDeTrabalho'

export function recursos() {
  const navegador = acharNavegador()
  return {
    tela: tem('Xtigervnc') && tem('xdotool') && tem('import'),
    navegador,
    janelas: ['openbox', 'xfwm4', 'fluxbox'].find(tem) ?? null,
    areaCompleta: temAreaCompleta(),
  }
}

interface Desktop {
  display: number
  socket: string
  x: Subprocess
  janelas: Subprocess | null
  sessao: Sessao | null
  navegador: Navegador | null
}

export function tamanhoDoPng(base64: string): { largura: number; altura: number } | null {
  const b = Buffer.from(base64.slice(0, 64), 'base64')
  if (b.length < 24 || b.toString('ascii', 1, 4) !== 'PNG') return null
  return { largura: b.readUInt32BE(16), altura: b.readUInt32BE(20) }
}

export function argsDoXtigervnc(display: number, socket: string) {
  return [
    'Xtigervnc',
    `:${display}`,
    '-geometry',
    `${LARGURA}x${ALTURA}`,
    '-depth',
    '24',
    '-rfbport',
    '-1',
    '-rfbunixpath',
    socket,
    '-rfbunixmode',
    '0600',
    '-SecurityTypes',
    'None',
    '-AlwaysShared',
    '-nolisten',
    'tcp',
    '-desktop',
    'broto',
  ]
}

export class Telas {
  private telas = new Map<string, Desktop>()
  private navegadoresSemTela = new Map<string, Navegador>()
  private proximo = 40
  private nomes = new Map<string, string>()
  private pastasComCompartilhadaConferida = new Set<string>()
  constructor(private raiz: string) {}

  pasta(agente: string) {
    const p = join(this.raiz, 'agentes', agente.replace(/[^a-zA-Z0-9_-]/g, ''))
    mkdirSync(p, { recursive: true })
    if (!this.pastasComCompartilhadaConferida.has(p)) {
      ligaCompartilhada(this.raiz, p)
      this.pastasComCompartilhadaConferida.add(p)
    }
    return p
  }

  display(agente: string) {
    return this.telas.get(agente)?.display ?? null
  }

  async garante(agente: string): Promise<Desktop> {
    const ja = this.telas.get(agente)
    if (ja && ja.x.exitCode === null) return ja
    const r = recursos()
    if (!r.tela) throw new Error('esta máquina não tem tela (instale Xtigervnc, xdotool e ImageMagick)')
    let display = this.proximo++
    while (existsSync(`/tmp/.X11-unix/X${display}`) || existsSync(`/tmp/.X${display}-lock`))
      display = this.proximo++
    const socket = join(this.raiz, 'telas', `${agente.replace(/[^a-zA-Z0-9_-]/g, '')}.sock`)
    mkdirSync(join(this.raiz, 'telas'), { recursive: true })
    rmSync(socket, { force: true })
    const x = spawn(argsDoXtigervnc(display, socket), { stdout: 'ignore', stderr: 'ignore' })
    for (let i = 0; i < 50 && !existsSync(socket); i++) await Bun.sleep(100)
    if (!existsSync(socket)) {
      x.kill()
      throw new Error('a tela não ligou')
    }
    const home = this.pasta(agente)
    const env = { ...process.env, DISPLAY: `:${display}`, HOME: home }
    if (tem('xsetroot')) spawnSync(['xsetroot', '-solid', '#14171c'], { env })
    let sessao: Sessao | null = null
    let janelas: Subprocess | null = null
    if (r.areaCompleta) {
      preparaVisual({
        home,
        nome: this.nomes.get(agente) ?? 'agente',
        navegador: r.navegador,
        perfil: join(home, '.navegador'),
        largura: LARGURA,
        altura: ALTURA,
      })
      sessao = new Sessao(env)
      await sessao.liga()
    } else if (r.janelas) janelas = spawn([r.janelas], { env, stdout: 'ignore', stderr: 'ignore' })
    const d: Desktop = { display, socket, x, janelas, sessao, navegador: null }
    this.telas.set(agente, d)
    return d
  }

  private env(d: Desktop, agente: string) {
    return d.sessao?.env ?? { ...process.env, DISPLAY: `:${d.display}`, HOME: this.pasta(agente) }
  }

  nomeia(agente: string, nome: string) {
    this.nomes.set(agente, nome)
  }

  ligada(agente: string) {
    const d = this.telas.get(agente)
    return Boolean(d && d.x.exitCode === null) || Boolean(this.navegadoresSemTela.get(agente)?.aberto)
  }

  private navegadorSemTelaAberto(agente: string) {
    const n = this.navegadoresSemTela.get(agente)
    return n?.aberto ? n : null
  }

  private exigePagina(agente: string) {
    const n = this.navegadorSemTelaAberto(agente)
    if (n) return n
    throw new Error(
      'esta máquina não tem área de trabalho: abra uma página com navegador_abrir e a foto, o mouse e o teclado passam a agir dentro dela',
    )
  }

  async miniatura(agente: string, largura = 480) {
    const n = this.navegadorSemTelaAberto(agente)
    if (n) {
      const metricas = await n
        .naAba<{ cssLayoutViewport: { clientWidth: number; clientHeight: number } }>('Page.getLayoutMetrics')
        .catch(() => null)
      const v = metricas?.cssLayoutViewport
      if (!v?.clientWidth || !v.clientHeight) return null
      const escala = largura / v.clientWidth
      const r = await n
        .naAba<{ data: string }>('Page.captureScreenshot', {
          format: 'jpeg',
          quality: 72,
          clip: { x: 0, y: 0, width: v.clientWidth, height: v.clientHeight, scale: escala },
        })
        .catch(() => null)
      return r ? { jpg: r.data, largura, altura: Math.round(v.clientHeight * escala) } : null
    }
    const d = this.telas.get(agente)
    if (!d || d.x.exitCode !== null) return null
    const p = spawnSync(
      [
        'import',
        '-display',
        `:${d.display}`,
        '-window',
        'root',
        '-resize',
        `${largura}x`,
        '-quality',
        '72',
        'jpeg:-',
      ],
      { env: this.env(d, agente) },
    )
    if (p.exitCode !== 0) return null
    const altura = Math.round((ALTURA * largura) / LARGURA)
    return { jpg: Buffer.from(p.stdout).toString('base64'), largura, altura }
  }

  async foto(agente: string) {
    if (!recursos().tela) {
      const r = await this.exigePagina(agente).naAba<{ data: string }>('Page.captureScreenshot', {
        format: 'png',
      })
      return { png: r.data, ...(tamanhoDoPng(r.data) ?? { largura: LARGURA, altura: ALTURA }) }
    }
    const d = await this.garante(agente)
    const p = spawnSync(['import', '-display', `:${d.display}`, '-window', 'root', 'png:-'], {
      env: this.env(d, agente),
    })
    if (p.exitCode !== 0) throw new Error(`não deu para ver a tela: ${p.stderr.toString().slice(0, 200)}`)
    return { png: Buffer.from(p.stdout).toString('base64'), largura: LARGURA, altura: ALTURA }
  }

  private xdo(d: Desktop, agente: string, args: string[]) {
    const p = spawnSync(['xdotool', ...args], { env: this.env(d, agente) })
    if (p.exitCode !== 0) throw new Error(p.stderr.toString().slice(0, 200) || 'xdotool falhou')
  }

  async mouse(agente: string, o: MouseNaPagina) {
    if (!recursos().tela) {
      const n = this.exigePagina(agente)
      for (const c of eventosDoMouse(o)) await n.naAba(c.metodo, c.params)
      return { ok: true }
    }
    const d = await this.garante(agente)
    const vai = (x?: number, y?: number) =>
      x !== undefined && y !== undefined
        ? ['mousemove', '--sync', String(Math.round(x)), String(Math.round(y))]
        : []
    const v = vai(o.x, o.y)
    if (o.acao === 'mover') this.xdo(d, agente, v)
    else if (o.acao === 'clicar') this.xdo(d, agente, [...v, ...(v.length ? [] : []), 'click', '1'])
    else if (o.acao === 'duplo') this.xdo(d, agente, [...v, 'click', '--repeat', '2', '1'])
    else if (o.acao === 'direito') this.xdo(d, agente, [...v, 'click', '3'])
    else if (o.acao === 'arrastar' && o.ate)
      this.xdo(d, agente, [...v, 'mousedown', '1', ...vai(o.ate.x, o.ate.y), 'mouseup', '1'])
    else if (o.acao === 'rolar') {
      const botao = { cima: '4', baixo: '5', esquerda: '6', direita: '7' }[o.direcao ?? 'baixo'] ?? '5'
      this.xdo(d, agente, [
        ...v,
        'click',
        '--repeat',
        String(Math.min(30, Math.max(1, o.quantidade ?? 5))),
        botao,
      ])
    } else throw new Error(`ação de mouse desconhecida: ${o.acao}`)
    return { ok: true }
  }

  async teclado(agente: string, o: { texto?: string | undefined; teclas?: string | undefined }) {
    if (!recursos().tela) {
      const n = this.exigePagina(agente)
      const teclas = o.teclas ? eventosDoTeclado(o.teclas) : []
      if (o.texto) await n.naAba('Input.insertText', { text: o.texto })
      for (const c of teclas) await n.naAba(c.metodo, c.params)
      return { ok: true }
    }
    const d = await this.garante(agente)
    if (o.texto) this.xdo(d, agente, ['type', '--delay', '8', '--', o.texto])
    if (o.teclas) this.xdo(d, agente, ['key', '--', ...o.teclas.split(/\s+/).filter(Boolean)])
    return { ok: true }
  }

  async navegador(agente: string, url: string) {
    const r = recursos()
    if (!r.navegador)
      throw new Error('esta máquina não tem navegador (instale o Google Chrome ou o Chromium)')
    if (!r.tela) return this.navegadorSemTela(agente, url, r.navegador)
    const d = await this.garante(agente)
    const perfil = join(this.pasta(agente), '.navegador')
    const args = [
      `--user-data-dir=${perfil}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-dev-shm-usage',
      '--password-store=basic',
      '--test-type',
      '--disable-background-networking',
      '--disable-component-update',
      ...(d.sessao ? ['--start-maximized'] : ['--window-position=0,0', `--window-size=${LARGURA},${ALTURA}`]),
      ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []),
      url,
    ]
    if (d.navegador?.aberto) {
      try {
        await d.navegador.abre(url)
        return { ok: true }
      } catch {
        d.navegador.kill()
        d.navegador = null
        await Bun.sleep(500)
      }
    }
    spawnSync(['pkill', '-f', '--', `--user-data-dir=${perfil}`])
    preparaDownloads(perfil, this.pasta(agente))
    d.navegador = lancaNavegador(r.navegador, args, this.env(d, agente))
    await Bun.sleep(1500)
    return { ok: true }
  }

  private async navegadorSemTela(agente: string, url: string, bin: string) {
    const aberto = this.navegadoresSemTela.get(agente)
    if (aberto?.aberto) {
      try {
        await aberto.abre(url)
        return { ok: true }
      } catch {
        aberto.kill()
        this.navegadoresSemTela.delete(agente)
        await Bun.sleep(500)
      }
    }
    const perfil = join(this.pasta(agente), '.navegador')
    if (process.platform !== 'win32') spawnSync(['pkill', '-f', '--', `--user-data-dir=${perfil}`])
    preparaDownloads(perfil, this.pasta(agente))
    const args = argsSemTela(perfil, url, LARGURA, ALTURA, process.getuid?.() === 0)
    this.navegadoresSemTela.set(agente, lancaNavegador(bin, args))
    await Bun.sleep(1500)
    return { ok: true }
  }

  async fechaNavegador(agente: string) {
    const sem = this.navegadoresSemTela.get(agente)
    if (sem) {
      sem.kill()
      this.navegadoresSemTela.delete(agente)
      await Bun.sleep(500)
    }
    const d = this.telas.get(agente)
    if (d?.navegador) {
      d.navegador.kill()
      d.navegador = null
      await Bun.sleep(500)
    }
    return { ok: true }
  }

  async pagina(agente: string, a: AcaoPagina) {
    const nav = this.navegadorSemTelaAberto(agente) ?? this.telas.get(agente)?.navegador
    if (!nav?.aberto)
      throw new Error('o navegador não está aberto: abra uma página antes com navegador_abrir')
    return naPagina(nav, a)
  }

  async abreVnc(agente: string): Promise<Socket> {
    const d = await this.garante(agente)
    return await new Promise((ok, falha) => {
      const s = connect(d.socket)
      s.once('connect', () => ok(s))
      s.once('error', falha)
    })
  }

  desliga(agente: string) {
    this.navegadoresSemTela.get(agente)?.kill()
    this.navegadoresSemTela.delete(agente)
    const d = this.telas.get(agente)
    if (!d) return
    d.navegador?.kill()
    d.janelas?.kill()
    d.sessao?.desliga()
    d.x.kill()
    this.telas.delete(agente)
  }

  abertas() {
    const soNavegador = [...this.navegadoresSemTela.keys()].filter((a) => !this.telas.has(a)).length
    return this.telas.size + soNavegador
  }

  desligaTudo() {
    for (const a of new Set([...this.telas.keys(), ...this.navegadoresSemTela.keys()])) this.desliga(a)
  }
}

const RFB = {
  SetPixelFormat: 0,
  SetEncodings: 2,
  FramebufferUpdateRequest: 3,
  KeyEvent: 4,
  PointerEvent: 5,
  ClientCutText: 6,
  EnableContinuousUpdates: 150,
  ClientFence: 248,
  Xvp: 250,
  SetDesktopSize: 251,
  QemuTeclaEstendida: 255,
}

const MENSAGENS_DE_QUEM_SO_VE = new Set<number>([
  RFB.SetPixelFormat,
  RFB.SetEncodings,
  RFB.FramebufferUpdateRequest,
  RFB.EnableContinuousUpdates,
  RFB.ClientFence,
])

const BYTES_DA_VERSAO_RFB = 12
const BYTES_DO_TIPO_DE_SEGURANCA = 1
const BYTES_DO_CLIENT_INIT = 1

export function filtroSomenteVer() {
  let inicio = BYTES_DA_VERSAO_RFB + BYTES_DO_TIPO_DE_SEGURANCA + BYTES_DO_CLIENT_INIT
  let resto = Buffer.alloc(0)
  return (pedaco: Buffer): Buffer => {
    let buf = Buffer.concat([resto, pedaco])
    const sai: Buffer[] = []
    if (inicio > 0) {
      const n = Math.min(inicio, buf.length)
      sai.push(buf.subarray(0, n))
      buf = buf.subarray(n)
      inicio -= n
    }
    while (buf.length > 0) {
      const tipo = buf[0] as number
      let tam = 0
      if (tipo === RFB.SetPixelFormat) tam = 20
      else if (tipo === RFB.SetEncodings) {
        if (buf.length < 4) break
        tam = 4 + 4 * buf.readUInt16BE(2)
      } else if (tipo === RFB.FramebufferUpdateRequest) tam = 10
      else if (tipo === RFB.KeyEvent) tam = 8
      else if (tipo === RFB.PointerEvent) tam = 6
      else if (tipo === RFB.ClientCutText) {
        if (buf.length < 8) break
        tam = 8 + buf.readUInt32BE(4)
      } else if (tipo === RFB.EnableContinuousUpdates) tam = 10
      else if (tipo === RFB.ClientFence) {
        if (buf.length < 9) break
        tam = 9 + (buf[8] as number)
      } else if (tipo === RFB.SetDesktopSize) {
        if (buf.length < 7) break
        tam = 8 + 16 * (buf[6] as number)
      } else if (tipo === RFB.Xvp) tam = 4
      else if (tipo === RFB.QemuTeclaEstendida) tam = 12
      else return Buffer.concat(sai)
      if (buf.length < tam) break
      if (MENSAGENS_DE_QUEM_SO_VE.has(tipo)) sai.push(buf.subarray(0, tam))
      buf = buf.subarray(tam)
    }
    resto = Buffer.from(buf)
    return Buffer.concat(sai)
  }
}
