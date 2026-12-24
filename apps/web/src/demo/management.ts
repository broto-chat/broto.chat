import type { Agent, Department, Invite, ManagementChange, ManagementItem, TeamRole } from '@broto/types'
import { agent, createAgent, createRoutine } from './criadores'
import {
  connections,
  demoChanges,
  departments,
  eu,
  invites,
  newId,
  notify,
  now,
  people,
  RequestError,
  teamRoles,
  ws,
} from './state'

export function applyDemo(
  item: ManagementItem,
  author: { tipo: 'person' | 'agent'; id: string },
  proposalId: string | null,
  reason = '',
) {
  const base = {
    id: newId('mu'),
    workspaceId: ws.id,
    autorTipo: author.tipo,
    autorId: author.id,
    emNomeDe: eu.id,
    execucaoId: null,
    propostaId: proposalId,
    motivo: reason,
    desfeitaEm: null,
    desfeitaPor: null,
    criadoEm: now(),
  }
  let m: ManagementChange
  if (item.tipo === 'criar_agente') {
    const { autonomia, ...resto } = item.dados
    const a = createAgent({ ...resto, responsavelId: eu.id })
    if (autonomia) a.autonomia = { ...a.autonomia, ...autonomia }
    notify({ tipo: 'agente', agente: a })
    m = {
      ...base,
      alvoTipo: 'agente',
      alvoId: a.id,
      alvoNome: a.nome,
      acao: 'criar',
      antes: null,
      depois: item.dados,
    }
  } else if (item.tipo === 'alterar_agente') {
    const a = agent(item.agenteId)
    if (!a) throw new RequestError(404, 'Agent not found.')
    const d: Record<string, unknown> = { ...item.dados }
    if (item.dados.autonomia) d.autonomia = { ...a.autonomia, ...item.dados.autonomia }
    const before = Object.fromEntries(Object.keys(d).map((k) => [k, a[k as keyof Agent]]))
    Object.assign(a, d)
    notify({ tipo: 'agente', agente: a })
    m = {
      ...base,
      alvoTipo: 'agente',
      alvoId: a.id,
      alvoNome: a.nome,
      acao: 'alterar',
      antes: before,
      depois: d,
    }
  } else if (item.tipo === 'alterar_ajustes') {
    const before = Object.fromEntries(
      Object.keys(item.dados).map((k) => [k, ws.ajustes[k as keyof typeof ws.ajustes]]),
    )
    Object.assign(ws.ajustes, item.dados)
    m = {
      ...base,
      alvoTipo: 'workspace',
      alvoId: ws.id,
      alvoNome: ws.nome,
      acao: 'alterar',
      antes: before,
      depois: item.dados,
    }
  } else if (item.tipo === 'criar_rotina') {
    const r = createRoutine({ agenteId: item.agenteId, ...item.dados })
    notify({ tipo: 'rotina', rotina: r })
    m = {
      ...base,
      alvoTipo: 'rotina',
      alvoId: r.id,
      alvoNome: r.nome,
      acao: 'criar',
      antes: null,
      depois: item.dados,
    }
  } else m = applyDemoTeam(item, base)
  demoChanges.unshift(m)
  notify({ tipo: 'mudanca', mudanca: m })
  return m
}

function applyDemoTeam(
  item: ManagementItem,
  base: Omit<ManagementChange, 'alvoTipo' | 'alvoId' | 'alvoNome' | 'acao' | 'antes' | 'depois'>,
): ManagementChange {
  const only = (o: object, ks: string[]) =>
    Object.fromEntries(ks.map((k) => [k, (o as Record<string, unknown>)[k]]))
  if (item.tipo === 'convidar_pessoa') {
    const cv: Invite = {
      id: newId('cv'),
      workspaceId: ws.id,
      email: item.dados.email,
      cargo: item.dados.cargo,
      token: newId('t'),
      criadoPor: eu.id,
      criadoEm: now(),
      aceitoEm: null,
    }
    invites.unshift(cv)
    notify({ tipo: 'membros' })
    return {
      ...base,
      alvoTipo: 'convite',
      alvoId: cv.id,
      alvoNome: cv.email,
      acao: 'criar',
      antes: null,
      depois: { ...item.dados },
    }
  }
  if (item.tipo === 'alterar_pessoa') {
    const pe = people.find((x) => x.id === item.pessoaId)
    if (!pe) throw new RequestError(404, 'Person not found.')
    const before = only(
      { ...pe, setores: pe.setores ?? [], escopo: pe.escopo ?? null },
      Object.keys(item.dados),
    )
    Object.assign(pe, item.dados)
    notify({ tipo: 'membros' })
    return {
      ...base,
      alvoTipo: 'pessoa',
      alvoId: pe.id,
      alvoNome: pe.nome,
      acao: 'alterar',
      antes: before,
      depois: { ...item.dados },
    }
  }
  if (item.tipo === 'criar_cargo') {
    const ct: TeamRole = {
      id: newId('ct'),
      workspaceId: ws.id,
      nome: item.dados.nome,
      cor: item.dados.cor ?? 'bleu',
      descricao: item.dados.descricao ?? '',
      permissoes: item.dados.permissoes ?? [],
      criadoEm: now(),
    }
    teamRoles.push(ct)
    notify({ tipo: 'cargoTime', cargo: ct })
    return {
      ...base,
      alvoTipo: 'cargo',
      alvoId: ct.id,
      alvoNome: ct.nome,
      acao: 'criar',
      antes: null,
      depois: { ...item.dados },
    }
  }
  if (item.tipo === 'alterar_cargo') {
    const ct = teamRoles.find((x) => x.id === item.cargoId)
    if (!ct) throw new RequestError(404, 'Role not found.')
    const before = only(ct, Object.keys(item.dados))
    Object.assign(ct, item.dados)
    notify({ tipo: 'cargoTime', cargo: ct })
    return {
      ...base,
      alvoTipo: 'cargo',
      alvoId: ct.id,
      alvoNome: ct.nome,
      acao: 'alterar',
      antes: before,
      depois: { ...item.dados },
    }
  }
  if (item.tipo === 'criar_setor') {
    const st: Department = {
      id: newId('se'),
      workspaceId: ws.id,
      nome: item.dados.nome,
      cor: item.dados.cor ?? 'ouro',
      responsavelId: item.dados.responsavelId ?? eu.id,
      substitutoId: item.dados.substitutoId ?? null,
      supervisorId: null,
      autonomia: { modo: null, regras: [], temporario: null },
      ordem: departments.length,
      criadoEm: now(),
    }
    departments.push(st)
    notify({ tipo: 'setor', setor: st })
    return {
      ...base,
      alvoTipo: 'setor',
      alvoId: st.id,
      alvoNome: st.nome,
      acao: 'criar',
      antes: null,
      depois: { ...item.dados },
    }
  }
  if (item.tipo === 'alterar_conexao') {
    const cx = connections.find((x) => x.id === item.conexaoId)
    if (!cx) throw new RequestError(404, 'App not found.')
    const before = {
      ...(item.dados.nome ? { nome: cx.nome } : {}),
      ...(item.dados.ligada !== undefined ? { ligada: cx.estado !== 'disconnected' } : {}),
    }
    if (item.dados.nome) cx.nome = item.dados.nome
    if (item.dados.ligada !== undefined) cx.estado = item.dados.ligada ? 'connected' : 'disconnected'
    notify({ tipo: 'conexao', conexao: cx })
    return {
      ...base,
      alvoTipo: 'conexao',
      alvoId: cx.id,
      alvoNome: cx.nome,
      acao: 'alterar',
      antes: before,
      depois: { ...item.dados },
    }
  }
  throw new RequestError(409, 'In the demo this only works in the installed version.')
}
