import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { PROTOCOL_VERSION } from '@broto/types'
import { t } from './i18n'

export interface UpdateOptions {
  servidor: string
  arquivo: string
  reinicia: () => void
  log?: (msg: string) => void
  busca?: typeof fetch
}

export function safeDestination(server: string): boolean {
  try {
    const u = new URL(server)
    if (u.protocol === 'https:') return true
    if (u.protocol !== 'http:') return false
    return ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname) || u.hostname.endsWith('.localhost')
  } catch {
    return false
  }
}

const sha = (t: string | Uint8Array) => createHash('sha256').update(t).digest('hex')

export async function updateProgram(
  op: UpdateOptions,
): Promise<'igual' | 'atualizou' | 'ignorou' | 'falhou'> {
  const log = op.log ?? (() => {})
  const search = op.busca ?? fetch
  const base = op.servidor.replace(/\/$/, '')
  if (!safeDestination(base)) return 'ignorou'
  try {
    if (!existsSync(op.arquivo)) return 'ignorou'
    confirmStart(op.arquivo)
    const my = sha(readFileSync(op.arquivo))
    const r = await search(`${base}/api/machine/program.json`, {
      signal: AbortSignal.timeout(10_000),
      redirect: 'error',
    })
    if (!r.ok) return 'ignorou'
    const m = (await r.json()) as { protocolo?: number; sha256?: string }
    if (typeof m.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(m.sha256)) return 'ignorou'
    if (m.sha256 === my) return 'igual'
    if (typeof m.protocolo !== 'number' || m.protocolo < PROTOCOL_VERSION) return 'ignorou'
    const tentado = `${op.arquivo}.tentado`
    if (existsSync(tentado) && readFileSync(tentado, 'utf8').trim() === m.sha256) return 'ignorou'
    const p = await search(`${base}/api/machine/program.js`, {
      signal: AbortSignal.timeout(60_000),
      redirect: 'error',
    })
    if (!p.ok) return 'falhou'
    const fresh = new Uint8Array(await p.arrayBuffer())
    if (sha(fresh) !== m.sha256) {
      log(t('update.hash'))
      return 'falhou'
    }
    writeFileSync(tentado, m.sha256)
    copyFileSync(op.arquivo, `${op.arquivo}.anterior`)
    writeFileSync(`${op.arquivo}.novo`, fresh)
    writeFileSync(`${op.arquivo}.prova`, 'trocado')
    renameSync(`${op.arquivo}.novo`, op.arquivo)
    log(t('update.done', { hash: m.sha256.slice(0, 8) }))
    op.reinicia()
    return 'atualizou'
  } catch (e) {
    log(t('update.failed', { mensagem: (e as Error).message }))
    return 'falhou'
  }
}

export function restoreIfStuck(file: string, log: (msg: string) => void = () => {}): boolean {
  const proof = `${file}.prova`
  try {
    if (!existsSync(proof)) return false
    if (readFileSync(proof, 'utf8').trim() === 'trocado') {
      writeFileSync(proof, 'iniciado')
      return false
    }
    const previous = `${file}.anterior`
    if (!existsSync(previous)) {
      rmSync(proof, { force: true })
      return false
    }
    copyFileSync(previous, `${file}.novo`)
    renameSync(`${file}.novo`, file)
    rmSync(proof, { force: true })
    log(t('update.noStart'))
    return true
  } catch (e) {
    log(t('update.restoreFailed', { mensagem: (e as Error).message }))
    return false
  }
}

export function confirmStart(file: string): void {
  try {
    rmSync(`${file}.prova`, { force: true })
  } catch {}
}
