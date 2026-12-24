import { agentColor } from '@broto/tokens'
import type { Agent, Department, Role, TeamRole } from '@broto/types'
import { screenLocale, translate } from '@broto/types'
import { Broto } from './Broto'
import { initial } from './base'
import type { Option } from './Choice'

interface Member {
  id: string
  nome: string
  cargo: Role
  cargos: string[]
}

export const ROLE_NAME: Record<Role, string> = {
  get owner() {
    return translate('ui.people.owner')
  },
  get admin() {
    return translate('ui.people.admin')
  },
  get member() {
    return translate('ui.people.member')
  },
}

export function AvatarPerson({
  nome,
  tamanho = 24,
  voce,
}: {
  nome: string
  tamanho?: number
  voce?: boolean
}) {
  return (
    <span
      className={`avatar-pessoa ${voce ? 'voce' : ''}`}
      style={{ width: tamanho, height: tamanho, fontSize: Math.max(9, Math.round(tamanho * 0.4)) }}
      aria-hidden
    >
      {initial(nome)}
    </span>
  )
}

export const personOption = (m: Member, eu?: string, sub?: string): Option => ({
  valor: m.id,
  rotulo: m.id === eu ? translate('ui.people.you', { name: m.nome }) : m.nome,
  sub: sub ?? ROLE_NAME[m.cargo],
  marca: <AvatarPerson nome={m.nome} tamanho={18} />,
})

export const peopleOptions = (members: Member[], eu?: string, before: Option[] = []): Option[] => [
  ...before,
  ...members.map((m) => personOption(m, eu)),
]

export function DepartmentMark({
  setor,
  tamanho = 10,
}: {
  setor: Pick<Department, 'cor'> | null
  tamanho?: number
}) {
  return (
    <span
      className="marca-setor"
      style={{
        width: tamanho,
        height: tamanho,
        background: setor ? (agentColor[setor.cor] ?? agentColor.violet) : undefined,
      }}
      aria-hidden
    />
  )
}

export const departmentOptions = (departments: Department[], before: Option[] = []): Option[] => [
  ...before,
  ...departments.map((s) => ({ valor: s.id, rotulo: s.nome, marca: <DepartmentMark setor={s} /> })),
]

export const miniAgentOptions = (agents: Agent[], before: Option[] = []): Option[] => [
  ...before,
  ...agents.map((a) => ({
    valor: a.id,
    rotulo: a.nome,
    ...(a.funcao ? { sub: a.funcao } : {}),
    marca: <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={18} />,
  })),
]

export function rolesOf(m: Member, teamRoles: TeamRole[]) {
  const own = m.cargos.map((id) => teamRoles.find((c) => c.id === id)?.nome).filter(Boolean)
  return [ROLE_NAME[m.cargo], ...own].join(' · ')
}

const usd = (v: number) => v.toLocaleString(screenLocale(), { style: 'currency', currency: 'USD' })

export const dinheiro = (v: number) => (v < 0.01 && v > 0 ? `< ${usd(0.01)}` : usd(v))
