import { createHash, randomBytes } from 'node:crypto'
import type { Id } from '@broto/types'

export const PASSWORD_LINK_VALIDITY_MS = 30 * 60_000

const hash = (token: string) => createHash('sha256').update(token).digest('hex')

export class PasswordRequests {
  private porHash = new Map<string, { pessoaId: Id; ate: number }>()
  private hashDe = new Map<Id, string>()

  constructor(
    private validadeMs = PASSWORD_LINK_VALIDITY_MS,
    private agora: () => number = Date.now,
    private maximoDePedidos = 10_000,
  ) {}

  create(personId: Id): string {
    this.forget(personId)
    this.prune()
    const token = randomBytes(32).toString('base64url')
    const h = hash(token)
    this.porHash.set(h, { pessoaId: personId, ate: this.agora() + this.validadeMs })
    this.hashDe.set(personId, h)
    return token
  }

  spend(token: string): Id | null {
    const h = hash(token)
    const p = this.porHash.get(h)
    if (!p) return null
    this.porHash.delete(h)
    if (this.hashDe.get(p.pessoaId) === h) this.hashDe.delete(p.pessoaId)
    return p.ate > this.agora() ? p.pessoaId : null
  }

  forget(personId: Id) {
    const h = this.hashDe.get(personId)
    if (h) this.porHash.delete(h)
    this.hashDe.delete(personId)
  }

  get tamanho() {
    return this.porHash.size
  }

  private prune() {
    const now = this.agora()
    for (const [h, p] of this.porHash)
      if (p.ate <= now) {
        this.porHash.delete(h)
        if (this.hashDe.get(p.pessoaId) === h) this.hashDe.delete(p.pessoaId)
      }
    this.takeMaximumMoreOldAbove()
  }

  private takeMaximumMoreOldAbove() {
    while (this.porHash.size >= this.maximoDePedidos) {
      const [h, p] = this.porHash.entries().next().value as [string, { pessoaId: Id }]
      this.porHash.delete(h)
      if (this.hashDe.get(p.pessoaId) === h) this.hashDe.delete(p.pessoaId)
    }
  }
}
