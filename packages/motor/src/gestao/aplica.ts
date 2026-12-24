import type { Db } from '@broto/db'
import {
  type Agent,
  appKey,
  BROTO_COLORS,
  type ChangeTarget,
  type Connection,
  type Conversation,
  DEFAULT_ACCESSES,
  type Department,
  describeItem,
  drawBroto,
  type Id,
  type Machine,
  type ManagementChange,
  type ManagementItem,
  type Notice,
  type Participant,
  roleAccesses,
  type TeamMember,
  type TeamRole,
  type Workspace,
} from '@broto/tipos'
import { next } from '@broto/tipos/cron'
import { type Autor, canalDoWs, type GanchosGestao, nomeDe, quemEntra, so } from './confere'

export function aplicaItem(
  db: Db,
  ws: Workspace,
  item: ManagementItem,
  autor: Autor,
  avisa: (a: Notice) => void,
  ganchos: GanchosGestao = {},
): ManagementChange {
  const registra = (
    alvoTipo: ChangeTarget,
    alvoId: Id,
    alvoNome: string,
    acao: ManagementChange['acao'],
    antes: Record<string, unknown> | null,
    depois: Record<string, unknown>,
  ) =>
    db.registerChange({
      workspaceId: ws.id,
      autorTipo: autor.tipo,
      autorId: autor.id,
      emNomeDe: autor.emNomeDe,
      execucaoId: autor.execucaoId ?? null,
      propostaId: autor.propostaId ?? null,
      motivo: autor.motivo ?? '',
      alvoTipo,
      alvoId,
      alvoNome,
      acao,
      antes,
      depois,
    })
  const m = aplicaNoBanco(db, ws, item, autor, avisa, ganchos, registra)
  avisa({ tipo: 'mudanca', mudanca: m })
  db.register({
    workspaceId: ws.id,
    tipo: `gestao.${item.tipo}`,
    atorTipo: autor.tipo,
    atorId: autor.id,
    resumo: describeItem(item, nomeDe(db)),
    dados: {
      mudancaId: m.id,
      emNomeDe: autor.emNomeDe,
      execucaoId: autor.execucaoId ?? null,
      propostaId: autor.propostaId ?? null,
    },
  })
  return m
}

type Registra = (
  alvoTipo: ChangeTarget,
  alvoId: Id,
  alvoNome: string,
  acao: ManagementChange['acao'],
  antes: Record<string, unknown> | null,
  depois: Record<string, unknown>,
) => ManagementChange

function aplicaNoBanco(
  db: Db,
  ws: Workspace,
  item: ManagementItem,
  autor: Autor,
  avisa: (a: Notice) => void,
  ganchos: GanchosGestao,
  registra: Registra,
): ManagementChange {
  switch (item.tipo) {
    case 'criar_agente': {
      const d = item.dados
      const cerebro = ws.ajustes.cerebroPadrao
      const sorteio = drawBroto(
        db.agents(ws.id).map((x) => ({ nome: x.nome, cor: x.cor, chapeu: x.chapeu, expressao: x.expressao })),
      )
      const a = db.createAgent(ws.id, {
        nome: d.nome,
        funcao: d.funcao ?? '',
        cor: d.cor && (BROTO_COLORS as readonly string[]).includes(d.cor) ? d.cor : sorteio.cor,
        chapeu: sorteio.chapeu,
        expressao: sorteio.expressao,
        instrucoes: d.instrucoes ?? '',
        provedor: d.provedor ?? cerebro?.provedor ?? 'demo',
        modelo: d.modelo ?? cerebro?.modelo ?? 'demo',
        ...(d.esforco ? { esforco: d.esforco } : {}),
        acessos: { ...DEFAULT_ACCESSES, ...roleAccesses(d.funcao ?? '', d.acessos ?? {}) },
        responsavelId: d.responsavelId ?? autor.emNomeDe,
        criadoPor: autor.emNomeDe,
        setorId:
          d.setorId ??
          (d.setorNome
            ? (db.departments(ws.id).find((x) => x.nome.toLowerCase() === d.setorNome?.toLowerCase())?.id ??
              null)
            : null),
      })
      const resto = so(d, ['autonomia', 'pausado', 'limiteMensal', 'maquinaId'])
      const final = Object.keys(resto).length
        ? (db.updateAgent(a.id, {
            ...(d.autonomia ? { autonomia: { ...a.autonomia, ...d.autonomia } } : {}),
            ...(d.pausado !== undefined ? { pausado: d.pausado } : {}),
            ...(d.limiteMensal !== undefined ? { limiteMensal: d.limiteMensal } : {}),
            ...(d.maquinaId !== undefined ? { maquinaId: d.maquinaId } : {}),
          }) as Agent)
        : a
      avisa({ tipo: 'agente', agente: final })
      return registra('agente', a.id, a.nome, 'criar', null, d)
    }
    case 'alterar_agente': {
      const a = db.agent(item.agenteId) as Agent
      const d = { ...item.dados } as Record<string, unknown>
      if (
        a.somenteLocal &&
        typeof d.provedor === 'string' &&
        d.provedor !== 'ollama' &&
        d.provedor !== 'demo'
      )
        throw new Error(`${a.nome} is local-only: it cannot switch to the cloud (${d.provedor}).`)
      if (item.dados.acessos) d.acessos = { ...a.acessos, ...item.dados.acessos }
      if (item.dados.autonomia) d.autonomia = { ...a.autonomia, ...item.dados.autonomia }
      const antes = so(a, Object.keys(d))
      const novo = db.updateAgent(a.id, d as Partial<Agent>) as Agent
      avisa({ tipo: 'agente', agente: novo })
      return registra('agente', a.id, a.nome, 'alterar', antes, d)
    }
    case 'alterar_ajustes': {
      const d = { ...item.dados }
      if (d.autonomia) d.autonomia = { ...ws.ajustes.autonomia, ...(d.autonomia as object) }
      const antes = so(ws.ajustes, Object.keys(d))
      db.updateWorkspace(ws.id, { ajustes: d })
      avisa({ tipo: 'workspace' })
      return registra('workspace', ws.id, ws.nome, 'alterar', antes, d)
    }
    case 'criar_rotina': {
      const d = item.dados
      const r = db.createRoutine({
        workspaceId: ws.id,
        agenteId: item.agenteId,
        nome: d.nome.slice(0, 80),
        quando: d.quando,
        instrucao: d.instrucao.slice(0, 8000),
        conversaId: d.conversaId ?? null,
        proximaEm: next(d.quando, Date.now(), ws.ajustes.fuso),
      })
      avisa({ tipo: 'rotina', rotina: r })
      return registra('rotina', r.id, r.nome, 'criar', null, d)
    }
    case 'convidar_pessoa': {
      const c = db.createInvite({
        workspaceId: ws.id,
        email: item.dados.email,
        cargo: item.dados.cargo,
        criadoPor: autor.emNomeDe,
      })
      ganchos.convidou?.(c, ws, autor.emNomeDe)
      avisa({ tipo: 'membros' })
      return registra('convite', c.id, c.email, 'criar', null, { email: c.email, cargo: c.cargo })
    }
    case 'alterar_pessoa': {
      const alvo = db.member(ws.id, item.pessoaId) as TeamMember
      const d = item.dados
      const antes = so(alvo, Object.keys(d))
      mudaPessoa(db, ws.id, alvo.id, { ...d })
      avisa({ tipo: 'membros' })
      return registra('pessoa', alvo.id, alvo.nome, 'alterar', antes, { ...d })
    }
    case 'remover_pessoa': {
      const alvo = db.member(ws.id, item.pessoaId) as TeamMember
      db.removeMember(ws.id, alvo.id)
      avisa({ tipo: 'membros' })
      const antes = so(alvo, ['nome', 'email', 'cargo', 'cargos', 'setores', 'escopo'])
      return registra('pessoa', alvo.id, alvo.nome, 'apagar', antes, { removida: true })
    }
    case 'criar_cargo': {
      const ct = db.createTeamRole(ws.id, {
        nome: item.dados.nome,
        cor: item.dados.cor ?? 'bleu',
        descricao: item.dados.descricao ?? '',
        permissoes: item.dados.permissoes ?? [],
      })
      avisa({ tipo: 'cargoTime', cargo: ct })
      return registra('cargo', ct.id, ct.nome, 'criar', null, { ...item.dados })
    }
    case 'alterar_cargo': {
      const ct = db.teamRole(item.cargoId) as TeamRole
      const antes = so(ct, Object.keys(item.dados))
      const novo = db.updateTeamRole(ct.id, item.dados) as TeamRole
      avisa({ tipo: 'cargoTime', cargo: novo })
      avisa({ tipo: 'membros' })
      return registra('cargo', ct.id, ct.nome, 'alterar', antes, { ...item.dados })
    }
    case 'apagar_cargo': {
      const ct = db.teamRole(item.cargoId) as TeamRole
      const membros = db
        .members(ws.id)
        .filter((x) => x.cargos.includes(ct.id))
        .map((x) => x.id)
      db.deleteTeamRole(ws.id, ct.id)
      avisa({ tipo: 'cargoTime', cargo: ct, removido: true })
      avisa({ tipo: 'membros' })
      return registra('cargo', ct.id, ct.nome, 'apagar', { cargo: ct, membros }, { apagado: true })
    }
    case 'criar_setor': {
      const d = item.dados
      let st = db.createDepartment(ws.id, {
        nome: d.nome,
        cor: d.cor ?? 'ouro',
        responsavelId: d.responsavelId === undefined ? autor.emNomeDe : d.responsavelId,
      })
      if (d.substitutoId !== undefined || d.autonomia)
        st = db.updateDepartment(st.id, {
          ...(d.substitutoId !== undefined ? { substitutoId: d.substitutoId } : {}),
          ...(d.autonomia ? { autonomia: { ...st.autonomia, ...d.autonomia } } : {}),
        }) as Department
      avisa({ tipo: 'setor', setor: st })
      return registra('setor', st.id, st.nome, 'criar', null, { ...d })
    }
    case 'alterar_setor': {
      const st = db.department(item.setorId) as Department
      const d = { ...item.dados } as Record<string, unknown>
      if (item.dados.autonomia) d.autonomia = { ...st.autonomia, ...item.dados.autonomia }
      const antes = so(st, Object.keys(d))
      const novo = db.updateDepartment(st.id, d as Partial<Department>) as Department
      avisa({ tipo: 'setor', setor: novo })
      return registra('setor', st.id, st.nome, 'alterar', antes, d)
    }
    case 'apagar_setor': {
      const st = db.department(item.setorId) as Department
      const agentes = db.agents(ws.id, true).filter((a) => a.setorId === st.id)
      const membros = db
        .members(ws.id)
        .filter((x) => x.setores.includes(st.id))
        .map((x) => x.id)
      db.deleteDepartment(st.id)
      for (const a of agentes) {
        const x = db.agent(a.id)
        if (x) avisa({ tipo: 'agente', agente: x })
      }
      avisa({ tipo: 'setor', setor: st, removido: true })
      const antes = { setor: st, agentes: agentes.map((a) => a.id), membros }
      return registra('setor', st.id, st.nome, 'apagar', antes, { apagado: true })
    }
    case 'criar_canal': {
      const d = item.dados
      const pessoas = d.entram?.some((p) => p.tipo === 'person')
        ? []
        : db.members(ws.id).map((x) => ({ tipo: 'person' as const, id: x.id }))
      const entram = [...pessoas, ...(d.entram ?? [])]
      const conv = db.createConversation(ws.id, 'channel', d.nome, entram, { descricao: d.descricao ?? '' })
      avisa({ tipo: 'conversa', conversa: conv })
      return registra('canal', conv.id, conv.nome, 'criar', null, {
        nome: conv.nome,
        ...(conv.descricao ? { descricao: conv.descricao } : {}),
        entram: entram.map((p) => quemEntra(db, p)),
      })
    }
    case 'alterar_canal': {
      const conv = canalDoWs(db, ws, item.conversaId)
      const d = item.dados
      const jaEsta = (p: Participant) =>
        db.participants(conv.id).some((x) => x.tipo === p.tipo && x.id === p.id)
      const entram = (d.entram ?? []).filter((p) => !jaEsta(p))
      const saem = (d.saem ?? []).filter(jaEsta)
      const antes: Record<string, unknown> = {}
      const depois: Record<string, unknown> = {}
      if (d.nome !== undefined && d.nome !== conv.nome) [antes.nome, depois.nome] = [conv.nome, d.nome]
      if (d.descricao !== undefined && d.descricao !== conv.descricao)
        [antes.descricao, depois.descricao] = [conv.descricao, d.descricao]
      if (entram.length) {
        depois.entram = entram.map((p) => quemEntra(db, p))
        antes.saem = depois.entram
      }
      if (saem.length) {
        depois.saem = saem.map((p) => quemEntra(db, p))
        antes.entram = depois.saem
      }
      if (!Object.keys(depois).length) throw new Error('nothing changes: the channel is already like this')
      db.updateConversation(conv.id, {
        ...(depois.nome ? { nome: String(depois.nome) } : {}),
        ...(depois.descricao !== undefined ? { descricao: String(depois.descricao) } : {}),
      })
      for (const p of entram) db.addParticipant(conv.id, p)
      for (const p of saem) db.removeParticipant(conv.id, p)
      avisa({ tipo: 'conversa', conversa: db.conversation(conv.id) as Conversation })
      return registra('canal', conv.id, conv.nome, 'alterar', antes, depois)
    }
    case 'apagar_canal': {
      const conv = canalDoWs(db, ws, item.conversaId)
      const antes = {
        nome: conv.nome,
        descricao: conv.descricao,
        membros: db.participants(conv.id).map((p) => quemEntra(db, p)),
      }
      db.deleteConversation(conv.id)
      avisa({ tipo: 'conversa', conversa: conv, removida: true })
      return registra('canal', conv.id, conv.nome, 'apagar', antes, { apagado: true })
    }
    case 'alterar_cofre': {
      const it = db.vaultItem(item.itemId)
      if (!it) throw new Error('vault item not found')
      const antes = so(it, Object.keys(item.dados))
      const novo = db.updateVaultItem(it.id, item.dados)
      if (novo) avisa({ tipo: 'cofre', item: novo })
      return registra('cofre', it.id, it.nome, 'alterar', antes, { ...item.dados })
    }
    case 'apagar_cofre': {
      const it = db.vaultItem(item.itemId)
      if (!it) throw new Error('vault item not found')
      db.deleteVaultItem(it.id)
      avisa({ tipo: 'cofre', item: it, removido: true })
      const antes = so(it, ['tipo', 'nome', 'site', 'usuario', 'descricao', 'agentes'])
      return registra('cofre', it.id, it.nome, 'apagar', antes, { apagado: true })
    }
    case 'alterar_conexao': {
      const c = db.connection(item.conexaoId) as Connection
      const antes = {
        ...('nome' in item.dados ? { nome: c.nome } : {}),
        ...('ligada' in item.dados ? { ligada: c.estado !== 'disconnected' } : {}),
      }
      const novo = mudaConexao(db, c, item.dados, ganchos)
      avisa({ tipo: 'conexao', conexao: novo })
      return registra('conexao', c.id, c.nome, 'alterar', antes, { ...item.dados })
    }
    case 'apagar_conexao': {
      const c = db.connection(item.conexaoId) as Connection
      db.deleteConnection(c.id)
      for (const a of db.agents(ws.id, true)) {
        if (!(appKey(c.id) in a.acessos)) continue
        const { [appKey(c.id)]: _, ...resto } = a.acessos
        const novo = db.updateAgent(a.id, { acessos: resto })
        if (novo) avisa({ tipo: 'agente', agente: novo })
      }
      ganchos.conexaoApagada?.(c)
      avisa({ tipo: 'conexao', conexao: c, removida: true })
      return registra('conexao', c.id, c.nome, 'apagar', { nome: c.nome, app: c.app }, { apagada: true })
    }
    case 'alterar_maquina': {
      const mq = db.machine(item.maquinaId) as Machine
      const novo = db.updateMachine(mq.id, { nome: item.dados.nome }) as Machine
      avisa({ tipo: 'maquina', maquina: novo })
      return registra('maquina', mq.id, mq.nome, 'alterar', { nome: mq.nome }, { nome: item.dados.nome })
    }
    case 'apagar_maquina': {
      const mq = db.machine(item.maquinaId) as Machine
      const usam = db.agents(ws.id, true).filter((a) => a.maquinaId === mq.id)
      db.deleteMachine(mq.id)
      db.deleteSecret(ws.id, `maquina:${mq.id}`)
      ganchos.maquinaApagada?.(mq)
      for (const a of usam) {
        const x = db.agent(a.id)
        if (x) avisa({ tipo: 'agente', agente: x })
      }
      avisa({ tipo: 'maquina', maquina: mq, removida: true })
      const antes = { nome: mq.nome, tipo: mq.tipo, agentes: usam.map((a) => a.id) }
      return registra('maquina', mq.id, mq.nome, 'apagar', antes, { apagada: true })
    }
  }
}

export function mudaPessoa(db: Db, wsId: Id, pessoaId: Id, d: Record<string, unknown>) {
  if (typeof d.cargo === 'string') db.changeRole(wsId, pessoaId, d.cargo as TeamMember['cargo'])
  if (Array.isArray(d.cargos)) db.changeMemberRoles(wsId, pessoaId, d.cargos as Id[])
  if ('setores' in d || 'escopo' in d)
    db.changeMemberView(wsId, pessoaId, {
      ...(Array.isArray(d.setores) ? { setores: d.setores as Id[] } : {}),
      ...('escopo' in d ? { escopo: (d.escopo as TeamMember['escopo']) ?? null } : {}),
    })
}

export function mudaConexao(
  db: Db,
  c: Connection,
  d: { nome?: string | undefined; ligada?: boolean | undefined },
  ganchos: GanchosGestao,
): Connection {
  const novo = db.updateConnection(c.id, {
    ...(d.nome ? { nome: d.nome } : {}),
    ...(d.ligada === false ? { estado: 'disconnected' as const } : {}),
    ...(d.ligada === true && c.estado === 'disconnected' ? { estado: 'new' as const } : {}),
  }) as Connection
  if (d.ligada !== undefined) ganchos.conexaoMudou?.(novo, d.ligada)
  return novo
}
