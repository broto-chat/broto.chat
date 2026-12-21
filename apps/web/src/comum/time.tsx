import {
  type Agente,
  type ContextoPermissao,
  gerenciaAgente,
  type Permissao,
  permissoesDe,
  podeAprovar,
  quemCuida,
} from '@broto/tipos'
import type { Painel } from '../cliente/api'
import { api } from '../cliente/api'
import { vai } from '../cliente/rota'
import { pega } from '../cliente/store'
import { avisa, avisaErro } from '../primitivas/Avisos'
import { plural, t } from './i18n'

export function meuContexto(p: Painel, eu: string): ContextoPermissao {
  const m = p.membros.find((x) => x.id === eu)
  return {
    cargo: p.cargo,
    cargos: m?.cargos ?? [],
    todos: p.workspace.ajustes.permissoesTodos,
    cargosTime: p.cargosTime,
  }
}

export const minhasPermissoes = (p: Painel): Set<Permissao> => new Set(p.permissoes)

export const gerencio = (p: Painel, eu: string, a: Agente) => gerenciaAgente(eu, a, minhasPermissoes(p))

export const aprovo = (p: Painel, eu: string, a: Agente) => podeAprovar(eu, a, p.setores, minhasPermissoes(p))

export const cuidaDe = (p: Painel, a: Agente) => quemCuida(a, p.setores)

export const nomePessoa = (p: Painel, id: string | null | undefined, eu?: string) => {
  if (!id) return null
  if (id === eu) return t('common.team.you')
  return p.membros.find((m) => m.id === id)?.nome ?? t('common.team.someoneLeft')
}

export async function conversaCom(a: Agente) {
  const { ws, painel } = pega()
  if (!ws || !painel) return
  try {
    const c =
      painel.conversas.find((x) => x.tipo === 'direta' && x.agenteId === a.id) ??
      (await api.conversaCom(ws, a.id))
    vai(`/w/${ws}/c/${c.id}`)
  } catch (e) {
    avisaErro(e)
  }
}

export async function mudaEmLote(
  agentes: Agente[],
  mudanca: Partial<
    Pick<Agente, 'setorId' | 'responsavelId' | 'respondeA' | 'provedor' | 'modelo' | 'pausado'>
  >,
  texto: (nomes: string) => string,
) {
  const ws = pega().ws
  if (!ws || !agentes.length) return
  const campos = Object.keys(mudanca) as (keyof typeof mudanca)[]
  const antes = agentes.map((a) => ({ id: a.id, ...Object.fromEntries(campos.map((k) => [k, a[k]])) }))
  try {
    const r = await api.lote(
      ws,
      agentes.map((a) => ({ id: a.id, ...mudanca })),
    )
    if (r.feitos.length) {
      const nomes = juntaNomes(r.feitos.map((a) => a.nome))
      const feitos = new Set(r.feitos.map((a) => a.id))
      avisa(texto(nomes), {
        desfazer: async () => {
          await api.lote(
            ws,
            antes.filter((x) => feitos.has(x.id)),
          )
        },
      })
    }
    if (r.recusados.length)
      avisa(
        plural('common.team.refused', r.recusados.length, {
          names: juntaNomes(r.recusados.map((x) => x.nome)),
          reason: r.recusados[0]?.motivo ?? '',
        }),
        { erro: true },
      )
    return r
  } catch (e) {
    avisaErro(e)
  }
}

export function juntaNomes(nomes: string[]) {
  if (nomes.length <= 1) return nomes[0] ?? ''
  if (nomes.length > 3)
    return t('common.team.andMore', { names: nomes.slice(0, 2).join(', '), n: nomes.length - 2 })
  return t('common.team.and', { names: nomes.slice(0, -1).join(', '), last: nomes.at(-1) ?? '' })
}

export interface No {
  agente: Agente
  filhos: No[]
}
export function arvore(agentes: Agente[]): No[] {
  const ids = new Set(agentes.map((a) => a.id))
  const por = new Map<string, Agente[]>()
  for (const a of agentes) {
    const pai = a.respondeA && ids.has(a.respondeA) ? a.respondeA : ''
    por.set(pai, [...(por.get(pai) ?? []), a])
  }
  const monta = (pai: string, vistos: Set<string>): No[] =>
    (por.get(pai) ?? [])
      .filter((a) => !vistos.has(a.id))
      .map((a) => ({ agente: a, filhos: monta(a.id, new Set([...vistos, a.id])) }))
  return monta('', new Set())
}

export const estaTrabalhando = (a: Agente) => a.estado === 'trabalhando' || a.estado === 'pensando'

export { permissoesDe }
