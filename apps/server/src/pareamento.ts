import { hash } from './auth'

export const VALIDADE_PAREAMENTO_MS = 2 * 60_000
export const DURACAO_SESSAO_CELULAR_MS = 30 * 24 * 3600_000

export class BilhetesDePareamento {
  private porHash = new Map<string, { pessoaId: string; ate: number }>()

  emite(pessoaId: string): string {
    this.limpa()
    this.cancelaDe(pessoaId)
    const t = `pc_${Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')}`
    this.porHash.set(hash(t), { pessoaId, ate: Date.now() + VALIDADE_PAREAMENTO_MS })
    return t
  }

  gasta(t: string): string | null {
    const h = hash(t)
    const v = this.porHash.get(h)
    this.porHash.delete(h)
    return v && v.ate > Date.now() ? v.pessoaId : null
  }

  espia(t: string): { pessoaId: string; restaS: number } | null {
    const v = this.porHash.get(hash(t))
    if (!v || v.ate <= Date.now()) return null
    return { pessoaId: v.pessoaId, restaS: Math.ceil((v.ate - Date.now()) / 1000) }
  }

  cancelaDe(pessoaId: string) {
    for (const [h, v] of this.porHash) if (v.pessoaId === pessoaId) this.porHash.delete(h)
  }

  private limpa() {
    const agora = Date.now()
    for (const [h, v] of this.porHash) if (v.ate <= agora) this.porHash.delete(h)
  }
}

export function enderecoDoPareamento(publicUrl: string, bilhete: string): string {
  const base = publicUrl.replace(/\/+$/, '')
  return `${base}/parear#bilhete=${encodeURIComponent(bilhete)}`
}
