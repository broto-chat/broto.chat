import type { AppSettings } from '@broto/types'
import { compareSemver, type UpdateChannel, validChannel } from '@broto/types/versions'
import type { ConfigApp } from '../config/config'

export function newer(a: string, b: string) {
  return compareSemver(a, b) > 0
}

const SAFE_VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/

export function safeVersion(v: string) {
  if (!SAFE_VERSION.test(v)) throw new Error('versão inválida')
  return v
}

const clear = (v: string) => v.replace(/^v/, '')
const MAXIMUM = 10

export function validInstall(version: string, current: string, declined: readonly string[]) {
  return newer(version, current) && !declined.map(clear).includes(clear(version))
}

export function reject(declined: readonly string[], version: string) {
  const v = clear(version)
  return [...declined.map(clear).filter((x) => x !== v), v].slice(-MAXIMUM)
}

export function acceptAgain(declined: readonly string[], version: string) {
  const v = clear(version)
  return declined.map(clear).filter((x) => x !== v)
}

export function rejectValid(declined: readonly string[], current: string) {
  return declined.map(clear).filter((x) => newer(x, current))
}

export function undoneAfterTrying<T extends { de: string }>(undone: T | null, version: string) {
  return undone && clear(undone.de) === clear(version) ? null : undone
}

interface GithubRelease {
  tag_name?: unknown
  draft?: unknown
  prerelease?: unknown
}

export function chooseRelease<T extends GithubRelease>(list: readonly T[], channel: UpdateChannel): T | null {
  let best: T | null = null
  for (const r of list) {
    if (r.draft === true || typeof r.tag_name !== 'string') continue
    if (!/^v?\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/.test(r.tag_name)) continue
    if (channel !== 'beta' && (r.prerelease === true || r.tag_name.includes('-'))) continue
    if (!best || compareSemver(r.tag_name, String(best.tag_name)) > 0) best = r
  }
  return best
}

export function adjustUpdate(
  current: ConfigApp['atualizacao'],
  request: NonNullable<AppSettings['atualizacao']>,
): ConfigApp['atualizacao'] {
  const newChannel = validChannel(request.canal) ? request.canal : current.canal
  return {
    ...current,
    canal: newChannel,
    ...(typeof request.automatica === 'boolean' ? { automatica: request.automatica } : {}),
    ...(newChannel !== current.canal ? { disponivel: null } : {}),
    ...(request.desfeitaAvisada === true && current.desfeita
      ? { desfeita: { ...current.desfeita, avisada: true } }
      : {}),
  }
}
