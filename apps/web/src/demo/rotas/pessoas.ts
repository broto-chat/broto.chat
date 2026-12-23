import type { Escopo } from '@broto/tipos'
import { registra } from '../criadores'
import {
  avisa,
  cargosTime,
  convites,
  ErroPedido,
  eu,
  membrosDemo,
  type PessoaD,
  pessoas,
  setores,
} from '../estado'
import { exige, type Pedido, type Resposta } from '../servidor'

export function rotas(p: Pedido): Resposta | undefined {
  const [, , r2, r3] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'pessoas':
      return [
        200,
        {
          membros: membrosDemo(),
          convites: convites.filter((x) => !x.aceitoEm),
          email: false,
        },
      ]
    case 'membros': {
      const alvo = exige(
        pessoas.find((x) => x.id === r3),
        'This person is not on the team.',
      )
      const donos = pessoas.filter((x) => x.cargo === 'owner').length
      if (m === 'PATCH') {
        if (Array.isArray(b.setores) || b.escopo !== undefined) {
          if (Array.isArray(b.setores))
            alvo.setores = (b.setores as string[]).filter((id) => setores.some((s) => s.id === id))
          if (b.escopo !== undefined) alvo.escopo = (b.escopo as Escopo | null) ?? null
          registra('pessoa.visao', `Changed what ${alvo.nome} sees`, { tipo: 'person', id: eu.id })
          avisa({ tipo: 'membros' })
        }
        if (Array.isArray(b.cargos)) {
          alvo.cargos = (b.cargos as string[]).filter((id) => cargosTime.some((c) => c.id === id))
          registra('pessoa.cargo', `Changed the roles of ${alvo.nome}`, { tipo: 'person', id: eu.id })
          avisa({ tipo: 'membros' })
        }
        const cargo = b.cargo as PessoaD['cargo'] | undefined
        if (cargo && cargo !== alvo.cargo) {
          if (alvo.cargo === 'owner' && cargo !== 'owner' && donos < 2)
            throw new ErroPedido(409, 'The team needs at least one owner.')
          alvo.cargo = cargo
          registra('pessoa.cargo', `Changed ${alvo.nome} to ${cargo}`, { tipo: 'person', id: eu.id })
          avisa({ tipo: 'membros' })
        }
        return [200, membrosDemo()]
      }
      if (m === 'DELETE') {
        if (alvo.cargo === 'owner' && donos < 2)
          throw new ErroPedido(409, 'The team needs at least one owner. Hand over ownership before leaving.')
        pessoas.splice(pessoas.indexOf(alvo), 1)
        registra('pessoa.saiu', `Removed ${alvo.nome} from the team`, { tipo: 'person', id: eu.id })
        return [200, { ok: true }]
      }
      break
    }
  }
  return undefined
}
