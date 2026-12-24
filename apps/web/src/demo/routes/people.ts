import type { Scope } from '@broto/types'
import { register } from '../criadores'
import { ensure, type RequestRecord, type ResponseRecord } from '../server'
import {
  type DPerson,
  demoMembers,
  departments,
  eu,
  invites,
  notify,
  people,
  RequestError,
  teamRoles,
} from '../state'

export function peopleRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'pessoas':
      return [
        200,
        {
          membros: demoMembers(),
          convites: invites.filter((x) => !x.aceitoEm),
          email: false,
        },
      ]
    case 'membros': {
      const target = ensure(
        people.find((x) => x.id === r3),
        'This person is not on the team.',
      )
      const owners = people.filter((x) => x.cargo === 'owner').length
      if (m === 'PATCH') {
        if (Array.isArray(b.setores) || b.escopo !== undefined) {
          if (Array.isArray(b.setores))
            target.setores = (b.setores as string[]).filter((id) => departments.some((s) => s.id === id))
          if (b.escopo !== undefined) target.escopo = (b.escopo as Scope | null) ?? null
          register('pessoa.visao', `Changed what ${target.nome} sees`, { tipo: 'person', id: eu.id })
          notify({ tipo: 'membros' })
        }
        if (Array.isArray(b.cargos)) {
          target.cargos = (b.cargos as string[]).filter((id) => teamRoles.some((c) => c.id === id))
          register('pessoa.cargo', `Changed the roles of ${target.nome}`, { tipo: 'person', id: eu.id })
          notify({ tipo: 'membros' })
        }
        const role = b.cargo as DPerson['cargo'] | undefined
        if (role && role !== target.cargo) {
          if (target.cargo === 'owner' && role !== 'owner' && owners < 2)
            throw new RequestError(409, 'The team needs at least one owner.')
          target.cargo = role
          register('pessoa.cargo', `Changed ${target.nome} to ${role}`, { tipo: 'person', id: eu.id })
          notify({ tipo: 'membros' })
        }
        return [200, demoMembers()]
      }
      if (m === 'DELETE') {
        if (target.cargo === 'owner' && owners < 2)
          throw new RequestError(
            409,
            'The team needs at least one owner. Hand over ownership before leaving.',
          )
        people.splice(people.indexOf(target), 1)
        register('pessoa.saiu', `Removed ${target.nome} from the team`, { tipo: 'person', id: eu.id })
        return [200, { ok: true }]
      }
      break
    }
  }
  return undefined
}
