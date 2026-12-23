import { execFile, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import {
  ARQUIVO_LIBERACAO,
  liberadaPara,
  numeroValido,
  percentualLiberado,
  sorteiaNumero,
} from '@broto/tipos/liberacao'
import { app } from 'electron'
import { registra } from '../computador/computador'
import { config, salva } from '../config/config'
import { tr } from '../i18n'
import { confereAssinatura } from '../seguranca/assinaturaApp'
import { podeSeTrocar } from './trocaPasta'
import { confereSoma } from './verifica'
import {
  aceitaDeNovo,
  desfeitaDepoisDeTentar,
  escolheLancamento,
  recusa,
  recusasValendo,
  valeInstalar,
  versaoSegura,
} from './versoes'

export const REPO = 'broto-chat/broto-chat'
const plataforma = process.platform === 'darwin' ? 'mac' : process.platform === 'win32' ? 'windows' : 'linux'
const marca = () => join(app.getPath('userData'), 'atualizacao.json')
const sorteio = () => join(app.getPath('userData'), 'sorteio-de-atualizacao.json')

function numeroDaInstalacao() {
  try {
    const n = (JSON.parse(readFileSync(sorteio(), 'utf8')) as { numero?: unknown }).numero
    if (numeroValido(n)) return n
  } catch {}
  const numero = sorteiaNumero()
  writeFileSync(sorteio(), JSON.stringify({ numero }), { mode: 0o600 })
  return numero
}

async function leLiberacao(url: string | undefined) {
  if (!url) return null
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(15_000) })
    return r.ok ? await r.text() : ''
  } catch {
    return ''
  }
}

interface Lancamento {
  versao: string
  zip: string
  somas: string | null
  notas: string
}

export function tentaDeNovo(versao: string) {
  const a = config().atualizacao
  salva({
    atualizacao: {
      ...a,
      recusadas: aceitaDeNovo(a.recusadas, versao),
      desfeita: desfeitaDepoisDeTentar(a.desfeita, versao),
    },
  })
  registra({ tipo: 'atualizacao', texto: tr('update.log.canReinstall', { versao }) })
}

interface ReleaseGithub {
  tag_name: string
  body?: string
  draft?: boolean
  prerelease?: boolean
  assets: { name: string; browser_download_url: string }[]
}

export async function procura({ manual = false } = {}): Promise<Lancamento | null> {
  const beta = config().atualizacao.canal === 'beta'
  const r = await fetch(`https://api.github.com/repos/${REPO}/releases${beta ? '?per_page=10' : '/latest'}`, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'broto.chat' },
    signal: AbortSignal.timeout(15_000),
  })
  salva({ atualizacao: { ...config().atualizacao, ultimaVerificacao: Date.now() } })
  if (r.status === 404) return null
  if (!r.ok) throw new Error(tr('update.githubStatus', { status: r.status }))
  const corpo = (await r.json()) as ReleaseGithub | ReleaseGithub[]
  const j = escolheLancamento(Array.isArray(corpo) ? corpo : [corpo], config().atualizacao.canal)
  if (!j) {
    salva({ atualizacao: { ...config().atualizacao, disponivel: null } })
    return null
  }
  const versao = j.tag_name.replace(/^v/, '')
  const nome = `broto.chat-${versao}-${plataforma}-${process.arch}.zip`
  const zip = j.assets.find((a) => a.name === nome)?.browser_download_url
  const recusadas = recusasValendo(config().atualizacao.recusadas, app.getVersion())
  if (!zip || !valeInstalar(versao, app.getVersion(), recusadas)) {
    salva({ atualizacao: { ...config().atualizacao, disponivel: null, recusadas } })
    return null
  }
  if (!manual) {
    const liberacao = j.assets.find((a) => a.name === ARQUIVO_LIBERACAO)?.browser_download_url
    const percentual = percentualLiberado(await leLiberacao(liberacao))
    if (!liberadaPara(numeroDaInstalacao(), percentual)) {
      const a = config().atualizacao
      if (a.disponivel !== versao) salva({ atualizacao: { ...a, disponivel: null, recusadas } })
      return null
    }
  }
  salva({ atualizacao: { ...config().atualizacao, disponivel: versao } })
  return {
    versao,
    zip,
    somas: j.assets.find((a) => a.name === 'SHA256SUMS')?.browser_download_url ?? null,
    notas: j.body ?? '',
  }
}

const exec = (cmd: string, args: string[]) =>
  new Promise<void>((ok, falha) =>
    execFile(cmd, args, { timeout: 300_000 }, (e, _s, erro) =>
      e ? falha(new Error(String(erro || e.message))) : ok(),
    ),
  )

async function descompacta(zip: string, destino: string) {
  mkdirSync(destino, { recursive: true })
  if (process.platform === 'darwin') return exec('ditto', ['-x', '-k', zip, destino])
  if (process.platform === 'win32')
    return exec('powershell', [
      '-NoProfile',
      '-Command',
      `Expand-Archive -LiteralPath '${zip}' -DestinationPath '${destino}' -Force`,
    ])
  return exec('unzip', ['-q', '-o', zip, '-d', destino]).catch(() =>
    exec('python3', ['-m', 'zipfile', '-e', zip, destino]),
  )
}

function ondeEstou() {
  if (process.platform === 'darwin') return resolve(process.execPath, '..', '..', '..')
  return dirname(process.execPath)
}

let baixando: { versao: string; feitos: number; total: number } | null = null
export const baixandoAgora = () => baixando

async function baixaComProgresso(url: string, versao: string, aoMudar: () => void): Promise<Buffer> {
  const r = await fetch(url, { signal: AbortSignal.timeout(600_000) })
  if (!r.ok || !r.body) throw new Error(tr('update.downloadFailed', { status: r.status }))
  const total = Number(r.headers.get('content-length')) || 0
  const partes: Uint8Array[] = []
  let feitos = 0
  let ultimo = -1
  baixando = { versao, feitos, total }
  aoMudar()
  try {
    const leitor = r.body.getReader()
    for (;;) {
      const { done, value } = await leitor.read()
      if (done) break
      partes.push(value)
      feitos += value.length
      const pct = total ? Math.floor((feitos / total) * 100) : 0
      if (pct !== ultimo) {
        ultimo = pct
        baixando = { versao, feitos, total }
        aoMudar()
      }
    }
  } finally {
    baixando = null
    aoMudar()
  }
  return Buffer.concat(partes)
}

export async function instala(l: Lancamento, aoMudar: () => void = () => {}) {
  if (!app.isPackaged) throw new Error(tr('update.devMode'))
  if (!podeSeTrocar(ondeEstou()))
    throw new Error(tr('update.systemInstall', { versao: l.versao, repo: REPO }))
  const versao = versaoSegura(l.versao)
  registra({ tipo: 'atualizacao', texto: tr('update.log.downloading', { versao }) })
  const tmp = join(tmpdir(), `broto-atualizacao-${versao}`)
  rmSync(tmp, { recursive: true, force: true })
  mkdirSync(tmp, { recursive: true })
  const bytes = await baixaComProgresso(l.zip, versao, aoMudar)
  const somas = l.somas ? await (await fetch(l.somas, { signal: AbortSignal.timeout(60_000) })).text() : null
  confereSoma(bytes, somas, l.zip.split('/').pop() ?? '')
  const zip = join(tmp, 'novo.zip')
  writeFileSync(zip, bytes)
  const aqui = ondeEstou()
  const ao = join(dirname(aqui), `.broto-atualizacao-${versao}`)
  rmSync(ao, { recursive: true, force: true })
  await descompacta(zip, ao)
  const novo =
    process.platform === 'darwin'
      ? join(ao, 'broto.chat.app')
      : join(ao, `broto.chat-${process.platform}-${process.arch}`)
  if (!existsSync(novo)) throw new Error(tr('update.noAppInPackage'))
  if (process.platform === 'darwin') {
    try {
      await confereAssinatura(novo, aqui)
    } catch (e) {
      rmSync(ao, { recursive: true, force: true })
      registra({
        tipo: 'erro',
        texto: tr('update.log.refused', { versao, erro: (e as Error).message }),
      })
      throw e
    }
  }
  const anterior = `${aqui}.anterior`
  writeFileSync(
    marca(),
    JSON.stringify({ de: app.getVersion(), para: versao, aqui, anterior, tentativas: 0, em: Date.now() }),
  )
  if (process.platform === 'win32') {
    const script = join(tmp, 'troca.cmd')
    writeFileSync(
      script,
      [
        '@echo off',
        'timeout /t 3 /nobreak >nul',
        `if exist "${anterior}" rmdir /s /q "${anterior}"`,
        `move "${aqui}" "${anterior}"`,
        `move "${novo}" "${aqui}"`,
        `rmdir /s /q "${ao}"`,
        `start "" "${join(aqui, 'broto.chat.exe')}"`,
      ].join('\r\n'),
    )
    spawn('cmd', ['/c', script], { detached: true, stdio: 'ignore', windowsHide: true }).unref()
    registra({ tipo: 'atualizacao', texto: tr('update.log.installing', { versao }) })
    app.exit(0)
    return
  }
  rmSync(anterior, { recursive: true, force: true })
  renameSync(aqui, anterior)
  renameSync(novo, aqui)
  rmSync(ao, { recursive: true, force: true })
  registra({ tipo: 'atualizacao', texto: tr('update.log.installed', { versao }) })
  app.relaunch({
    execPath:
      process.platform === 'darwin' ? join(aqui, 'Contents', 'MacOS', 'broto.chat') : process.execPath,
  })
  app.exit(0)
}

export function confereAoAbrir() {
  if (!existsSync(marca())) return
  const m = JSON.parse(readFileSync(marca(), 'utf8')) as {
    de: string
    para: string
    aqui: string
    anterior: string
    tentativas: number
  }
  if (app.getVersion() !== m.para) {
    rmSync(marca(), { force: true })
    return
  }
  m.tentativas++
  writeFileSync(marca(), JSON.stringify(m))
  if (m.tentativas <= 2 || !existsSync(m.anterior) || process.platform === 'win32') return
  registra({ tipo: 'atualizacao', texto: tr('update.log.rollback', { para: m.para, de: m.de }) })
  const a = config().atualizacao
  salva({
    atualizacao: {
      ...a,
      disponivel: null,
      recusadas: recusa(a.recusadas, m.para),
      desfeita: { de: m.para, para: m.de, em: Date.now(), avisada: false },
    },
  })
  const quebrada = `${m.aqui}.quebrada`
  rmSync(quebrada, { recursive: true, force: true })
  renameSync(m.aqui, quebrada)
  renameSync(m.anterior, m.aqui)
  rmSync(marca(), { force: true })
  app.relaunch({
    execPath:
      process.platform === 'darwin' ? join(m.aqui, 'Contents', 'MacOS', 'broto.chat') : process.execPath,
  })
  app.exit(0)
}

export function confirma() {
  if (!existsSync(marca())) return
  const m = JSON.parse(readFileSync(marca(), 'utf8')) as { para: string; anterior: string }
  if (app.getVersion() !== m.para) return
  rmSync(marca(), { force: true })
  rmSync(m.anterior, { recursive: true, force: true })
  registra({ tipo: 'atualizacao', texto: tr('update.log.updated', { para: m.para }) })
}

export function agendaAtualizacao(semTrabalho: () => Promise<boolean>, aoAchar?: (versao: string) => void) {
  let avisada: string | null = null
  const confere = async () => {
    const a = config().atualizacao
    const precisaProcurar = (a.ultimaVerificacao ?? 0) <= Date.now() - 6 * 3600_000
    const horaDeInstalar = a.automatica && new Date().getHours() === 4
    if (!precisaProcurar && !(horaDeInstalar && a.disponivel)) return
    try {
      const l = await procura()
      if (l && l.versao !== avisada) {
        avisada = l.versao
        aoAchar?.(l.versao)
      }
      if (l && horaDeInstalar && (await semTrabalho())) await instala(l)
    } catch (e) {
      registra({ tipo: 'erro', texto: tr('update.log.error', { erro: (e as Error).message }) })
    }
  }
  setTimeout(confere, 60_000)
  return setInterval(confere, 15 * 60_000)
}
