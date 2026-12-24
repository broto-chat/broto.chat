import type { Invite } from '@broto/types'
import { register } from '../criadores'
import type { RequestRecord, ResponseRecord } from '../server'
import { eu, invites, newId, now, people, RequestError, ws } from '../state'

export function invitesRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'convites': {
      if (m === 'DELETE') {
        const i = invites.findIndex((x) => x.id === r3)
        if (i >= 0) invites.splice(i, 1)
        return [200, { ok: true }]
      }
      const email = String(b.email ?? '')
        .trim()
        .toLowerCase()
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new RequestError(400, 'Invalid email.')
      if (people.some((x) => x.email === email))
        throw new RequestError(409, 'This person is already on the team.')
      const cv: Invite = {
        id: newId('cv'),
        workspaceId: ws.id,
        email,
        cargo: b.cargo === 'admin' ? 'admin' : 'member',
        token: Array.from(crypto.getRandomValues(new Uint8Array(18)), (x) => (x % 36).toString(36)).join(''),
        criadoPor: eu.id,
        criadoEm: now(),
        aceitoEm: null,
      }
      invites.unshift(cv)
      register('pessoa.convidada', `Invited ${email}`, { tipo: 'person', id: eu.id })
      return [201, { convite: cv, link: `${location.origin}/convite/${cv.token}`, enviado: false }]
    }
  }
  return undefined
}
