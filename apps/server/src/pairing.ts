import { hash } from './auth'

export const PAIRING_VALIDITY_MS = 2 * 60_000
export const PHONE_SESSION_DURATION_MS = 30 * 24 * 3600_000

export class PairingTickets {
  private porHash = new Map<string, { pessoaId: string; ate: number }>()

  issue(personId: string): string {
    this.clear()
    this.cancelFor(personId)
    const t = `pc_${Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')}`
    this.porHash.set(hash(t), { pessoaId: personId, ate: Date.now() + PAIRING_VALIDITY_MS })
    return t
  }

  spend(t: string): string | null {
    const h = hash(t)
    const v = this.porHash.get(h)
    this.porHash.delete(h)
    return v && v.ate > Date.now() ? v.pessoaId : null
  }

  spy(t: string): { pessoaId: string; restaS: number } | null {
    const v = this.porHash.get(hash(t))
    if (!v || v.ate <= Date.now()) return null
    return { pessoaId: v.pessoaId, restaS: Math.ceil((v.ate - Date.now()) / 1000) }
  }

  cancelFor(personId: string) {
    for (const [h, v] of this.porHash) if (v.pessoaId === personId) this.porHash.delete(h)
  }

  private clear() {
    const now = Date.now()
    for (const [h, v] of this.porHash) if (v.ate <= now) this.porHash.delete(h)
  }
}

export function pairingAddress(publicUrl: string, ticket: string): string {
  const base = publicUrl.replace(/\/+$/, '')
  return `${base}/parear#bilhete=${encodeURIComponent(ticket)}`
}
