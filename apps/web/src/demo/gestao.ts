import type { Agent, Department, Invite, ManagementChange, ManagementItem, TeamRole } from '@broto/tipos'
import { agente, criaAgente, criaRotina } from './criadores'
import {
  agora,
  avisa,
  cargosTime,
  conexoes,
  convites,
  ErroPedido,
  eu,
  mudancasDemo,
  novoId,
  pessoas,
  setores,
  ws,
} from './estado'

export function aplicaDemo(
  item: ManagementItem,
  autor: { tipo: 'person' | 'agent'; id: string },
  propostaId: string | null,
  motivo = '',
) {
  const base = {
    id: novoId('mu'),
    workspaceId: ws.id,
    autorTipo: autor.tipo,
    autorId: autor.id,
    emNomeDe: eu.id,
    execucaoId: null,
    propostaId,
    motivo,
    desfeitaEm: null,
    desfeitaPor: null,
    criadoEm: agora(),
  }
  let m: ManagementChange
  if (item.tipo === 'criar_agente') {
    const { autonomia, ...resto } = item.dados
    const a = criaAgente({ ...resto, responsavelId: eu.id })
    if (autonomia) a.autonomia = { ...a.autonomia, ...autonomia }
    avisa({ tipo: 'agente', agente: a })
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
    const a = agente(item.agenteId)
    if (!a) throw new ErroPedido(404, 'Agent not found.')
    const d: Record<string, unknown> = { ...item.dados }
    if (item.dados.autonomia) d.autonomia = { ...a.autonomia, ...item.dados.autonomia }
    const antes = Object.fromEntries(Object.keys(d).map((k) => [k, a[k as keyof Agent]]))
    Object.assign(a, d)
    avisa({ tipo: 'agente', agente: a })
    m = { ...base, alvoTipo: 'agente', alvoId: a.id, alvoNome: a.nome, acao: 'alterar', antes, depois: d }
  } else if (item.tipo === 'alterar_ajustes') {
    const antes = Object.fromEntries(
      Object.keys(item.dados).map((k) => [k, ws.ajustes[k as keyof typeof ws.ajustes]]),
    )
    Object.assign(ws.ajustes, item.dados)
    m = {
      ...base,
      alvoTipo: 'workspace',
      alvoId: ws.id,
      alvoNome: ws.nome,
      acao: 'alterar',
      antes,
      depois: item.dados,
    }
  } else if (item.tipo === 'criar_rotina') {
    const r = criaRotina({ agenteId: item.agenteId, ...item.dados })
    avisa({ tipo: 'rotina', rotina: r })
    m = {
      ...base,
      alvoTipo: 'rotina',
      alvoId: r.id,
      alvoNome: r.nome,
      acao: 'criar',
      antes: null,
      depois: item.dados,
    }
  } else m = aplicaEquipeDemo(item, base)
  mudancasDemo.unshift(m)
  avisa({ tipo: 'mudanca', mudanca: m })
  return m
}

function aplicaEquipeDemo(
  item: ManagementItem,
  base: Omit<ManagementChange, 'alvoTipo' | 'alvoId' | 'alvoNome' | 'acao' | 'antes' | 'depois'>,
): ManagementChange {
  const so = (o: object, ks: string[]) =>
    Object.fromEntries(ks.map((k) => [k, (o as Record<string, unknown>)[k]]))
  if (item.tipo === 'convidar_pessoa') {
    const cv: Invite = {
      id: novoId('cv'),
      workspaceId: ws.id,
      email: item.dados.email,
      cargo: item.dados.cargo,
      token: novoId('t'),
      criadoPor: eu.id,
      criadoEm: agora(),
      aceitoEm: null,
    }
    convites.unshift(cv)
    avisa({ tipo: 'membros' })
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
    const pe = pessoas.find((x) => x.id === item.pessoaId)
    if (!pe) throw new ErroPedido(404, 'Person not found.')
    const antes = so({ ...pe, setores: pe.setores ?? [], escopo: pe.escopo ?? null }, Object.keys(item.dados))
    Object.assign(pe, item.dados)
    avisa({ tipo: 'membros' })
    return {
      ...base,
      alvoTipo: 'pessoa',
      alvoId: pe.id,
      alvoNome: pe.nome,
      acao: 'alterar',
      antes,
      depois: { ...item.dados },
    }
  }
  if (item.tipo === 'criar_cargo') {
    const ct: TeamRole = {
      id: novoId('ct'),
      workspaceId: ws.id,
      nome: item.dados.nome,
      cor: item.dados.cor ?? 'bleu',
      descricao: item.dados.descricao ?? '',
      permissoes: item.dados.permissoes ?? [],
      criadoEm: agora(),
    }
    cargosTime.push(ct)
    avisa({ tipo: 'cargoTime', cargo: ct })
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
    const ct = cargosTime.find((x) => x.id === item.cargoId)
    if (!ct) throw new ErroPedido(404, 'Role not found.')
    const antes = so(ct, Object.keys(item.dados))
    Object.assign(ct, item.dados)
    avisa({ tipo: 'cargoTime', cargo: ct })
    return {
      ...base,
      alvoTipo: 'cargo',
      alvoId: ct.id,
      alvoNome: ct.nome,
      acao: 'alterar',
      antes,
      depois: { ...item.dados },
    }
  }
  if (item.tipo === 'criar_setor') {
    const st: Department = {
      id: novoId('se'),
      workspaceId: ws.id,
      nome: item.dados.nome,
      cor: item.dados.cor ?? 'ouro',
      responsavelId: item.dados.responsavelId ?? eu.id,
      substitutoId: item.dados.substitutoId ?? null,
      supervisorId: null,
      autonomia: { modo: null, regras: [], temporario: null },
      ordem: setores.length,
      criadoEm: agora(),
    }
    setores.push(st)
    avisa({ tipo: 'setor', setor: st })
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
    const cx = conexoes.find((x) => x.id === item.conexaoId)
    if (!cx) throw new ErroPedido(404, 'App not found.')
    const antes = {
      ...(item.dados.nome ? { nome: cx.nome } : {}),
      ...(item.dados.ligada !== undefined ? { ligada: cx.estado !== 'disconnected' } : {}),
    }
    if (item.dados.nome) cx.nome = item.dados.nome
    if (item.dados.ligada !== undefined) cx.estado = item.dados.ligada ? 'connected' : 'disconnected'
    avisa({ tipo: 'conexao', conexao: cx })
    return {
      ...base,
      alvoTipo: 'conexao',
      alvoId: cx.id,
      alvoNome: cx.nome,
      acao: 'alterar',
      antes,
      depois: { ...item.dados },
    }
  }
  throw new ErroPedido(409, 'In the demo this only works in the installed version.')
}
