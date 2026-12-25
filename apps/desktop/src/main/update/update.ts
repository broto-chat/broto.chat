import { execFile, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { drawNumber, RELEASE_FILE, releasedFor, releasedPercent, validNumber } from '@broto/types/release'
import { app, dialog } from 'electron'
import { register } from '../computer/computer'
import { config, save } from '../config/config'
import { tr } from '../i18n'
import { checkSignature } from '../security/appSignature'
import { copyFolder } from '../server/copies'
import { clearOrphans, data } from '../server/localServer'
import { canRollBack, restoreSnapshot, takeSnapshot } from './databaseSnapshot'
import { prepareOpening } from './openCheck'
import { canSwap } from './swapFolder'
import { checkSum } from './verify'
import {
  acceptAgain,
  chooseRelease,
  reject,
  rejectValid,
  safeVersion,
  undoneAfterTrying,
  validInstall,
} from './versions'

export const REPO = 'broto-chat/broto.chat'
const platform = process.platform === 'darwin' ? 'mac' : process.platform === 'win32' ? 'windows' : 'linux'
const mark = () => join(app.getPath('userData'), 'atualizacao.json')
const draw = () => join(app.getPath('userData'), 'sorteio-de-atualizacao.json')
const beforeUpdate = () => join(app.getPath('userData'), 'database-before-update')

function installationNumber() {
  try {
    const n = (JSON.parse(readFileSync(draw(), 'utf8')) as { numero?: unknown }).numero
    if (validNumber(n)) return n
  } catch {}
  const number = drawNumber()
  writeFileSync(draw(), JSON.stringify({ numero: number }), { mode: 0o600 })
  return number
}

async function readRelease(url: string | undefined) {
  if (!url) return null
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(15_000) })
    return r.ok ? await r.text() : ''
  } catch {
    return ''
  }
}

interface Release {
  versao: string
  zip: string
  somas: string | null
  notas: string
}

export function tentaDeNovo(version: string) {
  const a = config().atualizacao
  save({
    atualizacao: {
      ...a,
      recusadas: acceptAgain(a.recusadas, version),
      desfeita: undoneAfterTrying(a.desfeita, version),
    },
  })
  register({ tipo: 'atualizacao', texto: tr('update.log.canReinstall', { versao: version }) })
}

interface ReleaseGithub {
  tag_name: string
  body?: string
  draft?: boolean
  prerelease?: boolean
  assets: { name: string; browser_download_url: string }[]
}

export async function procura({ manual = false } = {}): Promise<Release | null> {
  const beta = config().atualizacao.canal === 'beta'
  const r = await fetch(`https://api.github.com/repos/${REPO}/releases${beta ? '?per_page=10' : '/latest'}`, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'broto.chat' },
    signal: AbortSignal.timeout(15_000),
  })
  save({ atualizacao: { ...config().atualizacao, ultimaVerificacao: Date.now() } })
  if (r.status === 404) return null
  if (!r.ok) throw new Error(tr('update.githubStatus', { status: r.status }))
  const body = (await r.json()) as ReleaseGithub | ReleaseGithub[]
  const j = chooseRelease(Array.isArray(body) ? body : [body], config().atualizacao.canal)
  if (!j) {
    save({ atualizacao: { ...config().atualizacao, disponivel: null } })
    return null
  }
  const version = j.tag_name.replace(/^v/, '')
  const nome = `broto.chat-${version}-${platform}-${process.arch}.zip`
  const zip = j.assets.find((a) => a.name === nome)?.browser_download_url
  const declined = rejectValid(config().atualizacao.recusadas, app.getVersion())
  if (!zip || !validInstall(version, app.getVersion(), declined)) {
    save({ atualizacao: { ...config().atualizacao, disponivel: null, recusadas: declined } })
    return null
  }
  if (!manual) {
    const release = j.assets.find((a) => a.name === RELEASE_FILE)?.browser_download_url
    const percent = releasedPercent(await readRelease(release))
    if (!releasedFor(installationNumber(), percent)) {
      const a = config().atualizacao
      if (a.disponivel !== version) save({ atualizacao: { ...a, disponivel: null, recusadas: declined } })
      return null
    }
  }
  save({ atualizacao: { ...config().atualizacao, disponivel: version } })
  return {
    versao: version,
    zip,
    somas: j.assets.find((a) => a.name === 'SHA256SUMS')?.browser_download_url ?? null,
    notas: j.body ?? '',
  }
}

const exec = (cmd: string, args: string[]) =>
  new Promise<void>((ok, failure) =>
    execFile(cmd, args, { timeout: 300_000 }, (e, _s, error) =>
      e ? failure(new Error(String(error || e.message))) : ok(),
    ),
  )

async function descompacta(zip: string, destination: string) {
  mkdirSync(destination, { recursive: true })
  if (process.platform === 'darwin') return exec('ditto', ['-x', '-k', zip, destination])
  if (process.platform === 'win32')
    return exec('powershell', [
      '-NoProfile',
      '-Command',
      `Expand-Archive -LiteralPath '${zip}' -DestinationPath '${destination}' -Force`,
    ])
  return exec('unzip', ['-q', '-o', zip, '-d', destination]).catch(() =>
    exec('python3', ['-m', 'zipfile', '-e', zip, destination]),
  )
}

function whereAmI() {
  if (process.platform === 'darwin') return resolve(process.execPath, '..', '..', '..')
  return dirname(process.execPath)
}

let downloading: { versao: string; feitos: number; total: number } | null = null
export const baixandoAgora = () => downloading

async function downloadWithProgress(url: string, version: string, onChange: () => void): Promise<Buffer> {
  const r = await fetch(url, { signal: AbortSignal.timeout(600_000) })
  if (!r.ok || !r.body) throw new Error(tr('update.downloadFailed', { status: r.status }))
  const total = Number(r.headers.get('content-length')) || 0
  const parts: Uint8Array[] = []
  let feitos = 0
  let last = -1
  downloading = { versao: version, feitos, total }
  onChange()
  try {
    const reader = r.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      parts.push(value)
      feitos += value.length
      const percent = total ? Math.floor((feitos / total) * 100) : 0
      if (percent !== last) {
        last = percent
        downloading = { versao: version, feitos, total }
        onChange()
      }
    }
  } finally {
    downloading = null
    onChange()
  }
  return Buffer.concat(parts)
}

export async function instala(l: Release, onChange: () => void = () => {}) {
  if (!app.isPackaged) throw new Error(tr('update.devMode'))
  if (!canSwap(whereAmI())) throw new Error(tr('update.systemInstall', { versao: l.versao, repo: REPO }))
  const version = safeVersion(l.versao)
  register({ tipo: 'atualizacao', texto: tr('update.log.downloading', { versao: version }) })
  const tmp = join(tmpdir(), `broto-atualizacao-${version}`)
  rmSync(tmp, { recursive: true, force: true })
  mkdirSync(tmp, { recursive: true })
  const bytes = await downloadWithProgress(l.zip, version, onChange)
  const sums = l.somas ? await (await fetch(l.somas, { signal: AbortSignal.timeout(60_000) })).text() : null
  checkSum(bytes, sums, l.zip.split('/').pop() ?? '')
  const zip = join(tmp, 'novo.zip')
  writeFileSync(zip, bytes)
  const here = whereAmI()
  const on = join(dirname(here), `.broto-atualizacao-${version}`)
  rmSync(on, { recursive: true, force: true })
  await descompacta(zip, on)
  const fresh =
    process.platform === 'darwin'
      ? join(on, 'broto.chat.app')
      : join(on, `broto.chat-${process.platform}-${process.arch}`)
  if (!existsSync(fresh)) throw new Error(tr('update.noAppInPackage'))
  if (process.platform === 'darwin') {
    try {
      await checkSignature(fresh, here)
    } catch (e) {
      rmSync(on, { recursive: true, force: true })
      register({
        tipo: 'erro',
        texto: tr('update.log.refused', { versao: version, erro: (e as Error).message }),
      })
      throw e
    }
  }
  const previous = `${here}.anterior`
  writeFileSync(
    mark(),
    JSON.stringify({
      de: app.getVersion(),
      para: version,
      aqui: here,
      anterior: previous,
      tentativas: 0,
      em: Date.now(),
    }),
  )
  if (process.platform === 'win32') {
    const script = join(tmp, 'troca.cmd')
    writeFileSync(
      script,
      [
        '@echo off',
        'timeout /t 3 /nobreak >nul',
        `if exist "${previous}" rmdir /s /q "${previous}"`,
        `move "${here}" "${previous}"`,
        `move "${fresh}" "${here}"`,
        `rmdir /s /q "${on}"`,
        `start "" "${join(here, 'broto.chat.exe')}"`,
      ].join('\r\n'),
    )
    spawn('cmd', ['/c', script], { detached: true, stdio: 'ignore', windowsHide: true }).unref()
    register({ tipo: 'atualizacao', texto: tr('update.log.installing', { versao: version }) })
    app.exit(0)
    return
  }
  rmSync(previous, { recursive: true, force: true })
  renameSync(here, previous)
  renameSync(fresh, here)
  rmSync(on, { recursive: true, force: true })
  register({ tipo: 'atualizacao', texto: tr('update.log.installed', { versao: version }) })
  app.relaunch({
    execPath:
      process.platform === 'darwin' ? join(here, 'Contents', 'MacOS', 'broto.chat') : process.execPath,
  })
  app.exit(0)
}

function forgetUpdate() {
  rmSync(mark(), { force: true })
  rmSync(beforeUpdate(), { recursive: true, force: true })
}

export async function confereAoAbrir() {
  if (!existsSync(mark())) return
  const m = JSON.parse(readFileSync(mark(), 'utf8')) as {
    de: string
    para: string
    aqui: string
    anterior: string
    tentativas: number
    database?: string
  }
  if (app.getVersion() !== m.para) {
    forgetUpdate()
    return
  }
  const step = await prepareOpening(m, {
    canSwapApp: () => existsSync(m.anterior) && process.platform !== 'win32',
    clearOrphans,
    takeSnapshot: () => (takeSnapshot(data, beforeUpdate()) ? beforeUpdate() : undefined),
    snapshotFailed: (e) =>
      register({ tipo: 'erro', texto: tr('update.log.snapshotFailed', { erro: e.message }) }),
    save: () => writeFileSync(mark(), JSON.stringify(m)),
    canRollBack: (snapshot) => canRollBack(data, snapshot),
    noRollback: () => register({ tipo: 'erro', texto: tr('update.log.noRollback', { para: m.para }) }),
    restore: (snapshot) => {
      const stamp = new Date().toISOString().replaceAll(':', '-')
      restoreSnapshot(data, snapshot, join(copyFolder(), `antes-de-voltar-${stamp}.db`))
    },
    restoreFailed: (e) => {
      register({ tipo: 'erro', texto: tr('update.log.restoreFailed', { erro: e.message }) })
      dialog.showErrorBox(
        tr('app.stopped'),
        tr('update.restoreFailed', { erro: e.message, copia: beforeUpdate() }),
      )
    },
  })
  if (step !== 'swap') return
  register({ tipo: 'atualizacao', texto: tr('update.log.rollback', { para: m.para, de: m.de }) })
  const a = config().atualizacao
  save({
    atualizacao: {
      ...a,
      disponivel: null,
      recusadas: reject(a.recusadas, m.para),
      desfeita: { de: m.para, para: m.de, em: Date.now(), avisada: false },
    },
  })
  const broken = `${m.aqui}.quebrada`
  rmSync(broken, { recursive: true, force: true })
  renameSync(m.aqui, broken)
  renameSync(m.anterior, m.aqui)
  forgetUpdate()
  app.relaunch({
    execPath:
      process.platform === 'darwin' ? join(m.aqui, 'Contents', 'MacOS', 'broto.chat') : process.execPath,
  })
  app.exit(0)
}

export function confirma() {
  if (!existsSync(mark())) return
  const m = JSON.parse(readFileSync(mark(), 'utf8')) as { para: string; anterior: string }
  if (app.getVersion() !== m.para) return
  forgetUpdate()
  rmSync(m.anterior, { recursive: true, force: true })
  register({ tipo: 'atualizacao', texto: tr('update.log.updated', { para: m.para }) })
}

export function agendaAtualizacao(withoutWork: () => Promise<boolean>, onFind?: (version: string) => void) {
  let warned: string | null = null
  const check = async () => {
    const a = config().atualizacao
    const needsSearch = (a.ultimaVerificacao ?? 0) <= Date.now() - 6 * 3600_000
    const installHour = a.automatica && new Date().getHours() === 4
    if (!needsSearch && !(installHour && a.disponivel)) return
    try {
      const l = await procura()
      if (l && l.versao !== warned) {
        warned = l.versao
        onFind?.(l.versao)
      }
      if (l && installHour && (await withoutWork())) await instala(l)
    } catch (e) {
      register({ tipo: 'erro', texto: tr('update.log.error', { erro: (e as Error).message }) })
    }
  }
  setTimeout(check, 60_000)
  return setInterval(check, 15 * 60_000)
}
