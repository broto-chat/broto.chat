import type { Convite } from '@broto/tipos'
import { registra } from '../criadores'
import { agora, convites, ErroPedido, eu, novoId, pessoas, ws } from '../estado'
import type { Pedido, Resposta } from '../servidor'

export function rotas(p: Pedido): Resposta | undefined {
  const [, , r2, r3] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'convites': {
      if (m === 'DELETE') {
        const i = convites.findIndex((x) => x.id === r3)
        if (i >= 0) convites.splice(i, 1)
        return [200, { ok: true }]
      }
      const email = String(b.email ?? '')
        .trim()
        .toLowerCase()
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new ErroPedido(400, 'Invalid email.')
      if (pessoas.some((x) => x.email === email))
        throw new ErroPedido(409, 'This person is already on the team.')
      const cv: Convite = {
        id: novoId('cv'),
        workspaceId: ws.id,
        email,
        cargo: b.cargo === 'admin' ? 'admin' : 'membro',
        token: Array.from(crypto.getRandomValues(new Uint8Array(18)), (x) => (x % 36).toString(36)).join(''),
        criadoPor: eu.id,
        criadoEm: agora(),
        aceitoEm: null,
      }
      convites.unshift(cv)
      registra('pessoa.convidada', `Invited ${email}`, { tipo: 'person', id: eu.id })
      return [201, { convite: cv, link: `${location.origin}/convite/${cv.token}`, enviado: false }]
    }
  }
  return undefined
}
