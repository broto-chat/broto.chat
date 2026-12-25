import { translate } from './i18n'

export const NEWER_DATABASE_EXIT = 78

export const MINIMUM_VERSION_APP = '0.0.0'

export const MINIMUM_VERSION_SERVER = '0.0.0'

export function compareVersions(a: string, b: string): number {
  const p = (v: string) =>
    v
      .split('-')[0]
      ?.split('.')
      .map((n) => Number.parseInt(n, 10) || 0) ?? []
  const x = p(a)
  const y = p(b)
  for (let i = 0; i < Math.max(x.length, y.length, 3); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0)
    if (d !== 0) return d
  }
  return 0
}

export type VersionsHealthServer = { versao?: string; versaoMinimaApp?: string }

export function versionNotice(
  app: string,
  health: VersionsHealthServer,
  minimumServer: string = MINIMUM_VERSION_SERVER,
): { quem: 'app' | 'servidor'; texto: string } | null {
  if (health.versaoMinimaApp && compareVersions(app, health.versaoMinimaApp) < 0)
    return {
      quem: 'app',
      texto: translate('versions.appOld', { app, min: health.versaoMinimaApp }),
    }
  if (health.versao && compareVersions(health.versao, minimumServer) < 0)
    return {
      quem: 'servidor',
      texto: translate('versions.serverOld', { versao: health.versao, min: minimumServer }),
    }
  return null
}

export interface StepAfter {
  tipo: string
  texto: string
  ir?: string
}

export interface VersionNotes {
  versao: string
  desde: string | null
  notas: string[]
  versoes: { versao: string; notas: string[] }[]
  passos: StepAfter[]
  visto: boolean
}

export interface ClaudeCodeVersion {
  instalada: string | null
  maisNova: string | null
  atrasada: boolean
}

export type DiskLevel = 'ok' | 'quase'

export interface DiskFree {
  livre: number
  total: number
  nivel: DiskLevel
}

export function diskLevel(free: number, total: number): DiskLevel {
  return free < Math.min(total * 0.1, 5 * 1024 ** 3) ? 'quase' : 'ok'
}

export type UpdateChannel = 'estavel' | 'beta'

export const UPDATE_CHANNELS: readonly UpdateChannel[] = ['estavel', 'beta']

export function validChannel(v: unknown): v is UpdateChannel {
  return v === 'estavel' || v === 'beta'
}

export const isReleasePre = (v: string) => /^v?\d+\.\d+\.\d+-[0-9A-Za-z.]+$/.test(v)

export function compareSemver(a: string, b: string): number {
  const cut = (v: string) => {
    const [core = '', ...rest] = v.replace(/^v/, '').split('-')
    return { n: core.split('.').map((x) => Number.parseInt(x, 10) || 0), pre: rest.join('-') }
  }
  const x = cut(a)
  const y = cut(b)
  for (let i = 0; i < 3; i++) {
    const d = (x.n[i] ?? 0) - (y.n[i] ?? 0)
    if (d !== 0) return d
  }
  if (x.pre === y.pre) return 0
  if (!x.pre) return 1
  if (!y.pre) return -1
  const px = x.pre.split('.')
  const py = y.pre.split('.')
  for (let i = 0; i < Math.max(px.length, py.length); i++) {
    const u = px[i]
    const w = py[i]
    if (u === undefined) return -1
    if (w === undefined) return 1
    const nu = /^\d+$/.test(u)
    const nw = /^\d+$/.test(w)
    if (nu && nw) {
      if (Number(u) !== Number(w)) return Number(u) - Number(w)
    } else if (nu !== nw) return nu ? -1 : 1
    else if (u !== w) return u < w ? -1 : 1
  }
  return 0
}
