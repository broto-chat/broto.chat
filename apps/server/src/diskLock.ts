import type { WorkspaceLanguage } from '@broto/types'
import { translateInLanguage } from './http/language'

const GB = 1024 ** 3

export const DISK_NOTICE = 5 * GB
export const DISK_LOCK = 2 * GB
export const DISK_UNLOCK = 3 * GB

export type Disk = { livre: number; total: number } | null

export function shouldLock(free: number | null, lockedNow: boolean): boolean {
  const withoutReading = free === null || !Number.isFinite(free)
  if (withoutReading) return lockedNow
  return lockedNow ? free < DISK_UNLOCK : free < DISK_LOCK
}

export const inGb = (b: number, language: WorkspaceLanguage = 'en') => {
  const n = (b / GB).toFixed(1)
  return `${language === 'pt-BR' ? n.replace('.', ',') : n} GB`
}

export function lockText(free: number, language: WorkspaceLanguage = 'en') {
  return translateInLanguage(
    language,
    'The server disk is almost full ({free} free). The agents stopped so nothing is written halfway, and nothing that changes data is accepted until space is freed. With {restore} free, everything resumes on its own from where it stopped.',
    { free: inGb(free, language), restore: inGb(DISK_UNLOCK, language) },
  )
}

export function passLocked(method: string, path: string) {
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS' || method === 'DELETE') return true
  return [
    '/api/account/sign-in',
    '/api/account/sign-out',
    '/api/account/sign-in-this-computer',
    '/api/server/disk/old-backups',
  ].includes(path)
}

export interface LockOptions {
  ler: () => Disk
  aoTravar: (free: number) => void
  aoDestravar: (free: number) => void
}

export class DiskLock {
  private travadoEm: number | null = null
  private ultimo: Disk = null
  constructor(private readonly o: LockOptions) {}

  get travado() {
    return this.travadoEm !== null
  }

  get estado() {
    return {
      travado: this.travado,
      desde: this.travadoEm,
      livre: this.ultimo?.livre ?? null,
      total: this.ultimo?.total ?? null,
      destravaCom: DISK_UNLOCK,
    }
  }

  check(now = Date.now()) {
    const d = this.o.ler()
    if (d) this.ultimo = d
    const lock = shouldLock(d?.livre ?? null, this.travado)
    if (lock === this.travado) return false
    if (lock) {
      this.travadoEm = now
      this.o.aoTravar(d?.livre ?? 0)
    } else {
      this.travadoEm = null
      this.o.aoDestravar(d?.livre ?? 0)
    }
    return true
  }
}
