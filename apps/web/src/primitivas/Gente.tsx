import { agentColor } from '@broto/tokens'
import type { Agent, Department, Role, TeamRole } from '@broto/types'
import { screenLocale, translate } from '@broto/types'
import { Broto } from './Broto'
import { iniciais } from './base'
import type { Opcao } from './Escolha'

interface Membro {
  id: string
  nome: string
  cargo: Role
  cargos: string[]
}

export const NOME_CARGO: Record<Role, string> = {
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

export function AvatarPessoa({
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
      {iniciais(nome)}
    </span>
  )
}

export const opcaoPessoa = (m: Membro, eu?: string, sub?: string): Opcao => ({
  valor: m.id,
  rotulo: m.id === eu ? translate('ui.people.you', { name: m.nome }) : m.nome,
  sub: sub ?? NOME_CARGO[m.cargo],
  marca: <AvatarPessoa nome={m.nome} tamanho={18} />,
})

export const opcoesPessoas = (membros: Membro[], eu?: string, antes: Opcao[] = []): Opcao[] => [
  ...antes,
  ...membros.map((m) => opcaoPessoa(m, eu)),
]

export function MarcaSetor({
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

export const opcoesSetores = (setores: Department[], antes: Opcao[] = []): Opcao[] => [
  ...antes,
  ...setores.map((s) => ({ valor: s.id, rotulo: s.nome, marca: <MarcaSetor setor={s} /> })),
]

export const opcoesAgentesMini = (agentes: Agent[], antes: Opcao[] = []): Opcao[] => [
  ...antes,
  ...agentes.map((a) => ({
    valor: a.id,
    rotulo: a.nome,
    ...(a.funcao ? { sub: a.funcao } : {}),
    marca: <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={18} />,
  })),
]

export function cargosDe(m: Membro, cargosTime: TeamRole[]) {
  const proprios = m.cargos.map((id) => cargosTime.find((c) => c.id === id)?.nome).filter(Boolean)
  return [NOME_CARGO[m.cargo], ...proprios].join(' · ')
}

const usd = (v: number) => v.toLocaleString(screenLocale(), { style: 'currency', currency: 'USD' })

export const dinheiro = (v: number) => (v < 0.01 && v > 0 ? `< ${usd(0.01)}` : usd(v))
