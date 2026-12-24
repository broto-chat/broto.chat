import type { WorkspaceLanguage } from '@broto/types'
import { translateInLanguage } from './http/language'

const GB = 1024 ** 3

export const DISCO_AVISO = 5 * GB
export const DISCO_TRAVA = 2 * GB
export const DISCO_DESTRAVA = 3 * GB

export type Disco = { livre: number; total: number } | null

export function deveTravar(livre: number | null, travadoAgora: boolean): boolean {
  const semLeitura = livre === null || !Number.isFinite(livre)
  if (semLeitura) return travadoAgora
  return travadoAgora ? livre < DISCO_DESTRAVA : livre < DISCO_TRAVA
}

export const emGb = (b: number, idioma: WorkspaceLanguage = 'en') => {
  const n = (b / GB).toFixed(1)
  return `${idioma === 'pt-BR' ? n.replace('.', ',') : n} GB`
}

export function textoDaTrava(livre: number, idioma: WorkspaceLanguage = 'en') {
  return translateInLanguage(
    idioma,
    'The server disk is almost full ({free} free). The agents stopped so nothing is written halfway, and nothing that changes data is accepted until space is freed. With {restore} free, everything resumes on its own from where it stopped.',
    { free: emGb(livre, idioma), restore: emGb(DISCO_DESTRAVA, idioma) },
  )
}

export function passaTravado(metodo: string, caminho: string) {
  if (metodo === 'GET' || metodo === 'HEAD' || metodo === 'OPTIONS' || metodo === 'DELETE') return true
  return [
    '/api/account/sign-in',
    '/api/account/sign-out',
    '/api/account/sign-in-this-computer',
    '/api/server/disk/old-backups',
  ].includes(caminho)
}

export interface OpcoesTrava {
  ler: () => Disco
  aoTravar: (livre: number) => void
  aoDestravar: (livre: number) => void
}

export class TravaDeDisco {
  private travadoEm: number | null = null
  private ultimo: Disco = null
  constructor(private readonly o: OpcoesTrava) {}

  get travado() {
    return this.travadoEm !== null
  }

  get estado() {
    return {
      travado: this.travado,
      desde: this.travadoEm,
      livre: this.ultimo?.livre ?? null,
      total: this.ultimo?.total ?? null,
      destravaCom: DISCO_DESTRAVA,
    }
  }

  confere(agora = Date.now()) {
    const d = this.o.ler()
    if (d) this.ultimo = d
    const travar = deveTravar(d?.livre ?? null, this.travado)
    if (travar === this.travado) return false
    if (travar) {
      this.travadoEm = agora
      this.o.aoTravar(d?.livre ?? 0)
    } else {
      this.travadoEm = null
      this.o.aoDestravar(d?.livre ?? 0)
    }
    return true
  }
}
