import type { Db } from '@broto/db'
import {
  type Agent,
  type ChangeTarget,
  type Conversation,
  changeSummary,
  type Department,
  dateTimeInTimezone,
  type Id,
  type Machine,
  type ManagementChange,
  type Notice,
  type Participant,
  type Permission,
  type TeamMember,
  type TeamRole,
  type Workspace,
} from '@broto/tipos'
import { tradutorNucleo } from '../catalogos/nucleo'
import { mudaConexao, mudaPessoa } from './aplica'
import { type GanchosGestao, permissoesDaPessoa, so } from './confere'

export function permissaoParaDesfazer(m: ManagementChange): Permission {
  const por: Record<ChangeTarget, Permission> = {
    workspace: 'workspace.ajustes',
    rotina: 'rotinas.criar',
    agente: m.acao === 'criar' ? 'agentes.criar' : 'agentes.editar',
    pessoa: 'pessoas.gerenciar',
    convite: 'pessoas.convidar',
    cargo: 'cargos.gerenciar',
    setor: 'equipe.organizar',
    cofre: 'cofre.gerenciar',
    conexao: 'apps.conectar',
    maquina: 'maquinas.gerenciar',
    canal: m.acao === 'criar' ? 'canais.criar' : 'canais.gerenciar',
  }
  return por[m.alvoTipo]
}

export function confereDesfazer(db: Db, ws: Workspace, m: ManagementChange, pessoaId: Id) {
  const perms = permissoesDaPessoa(db, ws, pessoaId)
  const darSo = (novas: Permission[]) => {
    const falta = novas.filter((p) => !perms.has(p))
    if (falta.length) throw new Error(`you cannot grant what you do not have (${falta.join(', ')})`)
  }
  const antes = (m.antes ?? {}) as Record<string, unknown>
  if (m.alvoTipo === 'cargo') {
    const p = (antes.permissoes ?? (antes.cargo as TeamRole | undefined)?.permissoes) as
      | Permission[]
      | undefined
    if (p) darSo(p)
  }
  if (m.alvoTipo === 'pessoa') {
    if (typeof antes.cargo === 'string' && db.role(ws.id, pessoaId) !== 'owner')
      throw new Error("only an owner changes people's roles")
    for (const id of (antes.cargos as Id[] | undefined) ?? []) darSo(db.teamRole(id)?.permissoes ?? [])
  }
}

export function desfaz(
  db: Db,
  mudancaId: Id,
  pessoaId: Id,
  avisa: (a: Notice) => void,
  ganchos: GanchosGestao = {},
): ManagementChange {
  const m = db.change(mudancaId)
  if (!m) throw new Error('change not found')
  if (m.desfeitaEm) throw new Error('this change was already undone')
  if (m.acao === 'desfazer') throw new Error('to go back, undo the original change again through the screen')
  const ws = db.workspace(m.workspaceId) as Workspace
  const idioma = db.person(pessoaId)?.idioma
  const depois = db
    .changes(ws.id, { alvoId: m.alvoId, limite: 200 })
    .filter((x) => x.criadoEm > m.criadoEm && !x.desfeitaEm && x.acao !== 'desfazer')
  const mexeu = depois.find((x) => x.acao === 'apagar' || Object.keys(x.depois).some((k) => k in m.depois))
  if (mexeu) throw new Error('this changed again afterwards; undo the newer change first')
  const registra = (antes: Record<string, unknown> | null, dep: Record<string, unknown>, alvoId = m.alvoId) =>
    db.registerChange({
      workspaceId: ws.id,
      alvoTipo: m.alvoTipo,
      alvoId,
      alvoNome: m.alvoNome,
      acao: 'desfazer',
      autorTipo: 'person',
      autorId: pessoaId,
      emNomeDe: pessoaId,
      execucaoId: null,
      propostaId: null,
      motivo: tradutorNucleo(idioma).t('gestao.desfezMotivo', {
        quando: dateTimeInTimezone(m.criadoEm, ws.ajustes.fuso),
      }),
      antes,
      depois: dep,
    })
  const antes = (m.antes ?? {}) as Record<string, unknown>
  const atualDe = (o: object | null) => so(o ?? {}, Object.keys(antes))
  let volta: ManagementChange
  switch (m.alvoTipo) {
    case 'agente': {
      const a = db.agent(m.alvoId)
      if (!a) throw new Error('the agent no longer exists')
      if (m.acao === 'criar') {
        const x = db.updateAgent(a.id, { arquivado: true, estado: 'sleeping' }) as Agent
        volta = registra({ arquivado: false }, { arquivado: true })
        avisa({ tipo: 'agente', agente: x })
      } else {
        const atual = atualDe(a)
        const x = db.updateAgent(a.id, antes as Partial<Agent>) as Agent
        volta = registra(atual, antes)
        avisa({ tipo: 'agente', agente: x })
      }
      break
    }
    case 'workspace': {
      const atual = atualDe(ws.ajustes)
      db.updateWorkspace(ws.id, { ajustes: antes })
      avisa({ tipo: 'workspace' })
      volta = registra(atual, antes)
      break
    }
    case 'rotina':
      if (db.routine(m.alvoId)) db.deleteRoutine(m.alvoId)
      volta = registra(m.depois, { apagada: true })
      break
    case 'convite': {
      if (!db.invites(ws.id).some((c) => c.id === m.alvoId))
        throw new Error(
          'the invitation was already accepted or canceled; if so, remove the person from the team',
        )
      db.deleteInvite(ws.id, m.alvoId)
      avisa({ tipo: 'membros' })
      volta = registra(m.depois, { cancelado: true })
      break
    }
    case 'pessoa': {
      if (m.acao === 'apagar') {
        if (!db.person(m.alvoId)) throw new Error('that person no longer exists')
        if (db.member(ws.id, m.alvoId)) throw new Error('that person already came back to the team')
        db.addMember(ws.id, m.alvoId, (antes.cargo as TeamMember['cargo']) ?? 'member')
        const cargos = new Set(db.teamRoles(ws.id).map((c) => c.id))
        const setores = new Set(db.departments(ws.id).map((s) => s.id))
        mudaPessoa(db, ws.id, m.alvoId, {
          cargos: ((antes.cargos as Id[]) ?? []).filter((id) => cargos.has(id)),
          setores: ((antes.setores as Id[]) ?? []).filter((id) => setores.has(id)),
          escopo: antes.escopo ?? null,
        })
        volta = registra({ removida: true }, { voltou: true })
      } else {
        const alvo = db.member(ws.id, m.alvoId)
        if (!alvo) throw new Error('that person is no longer on the team')
        const atual = atualDe(alvo)
        mudaPessoa(db, ws.id, alvo.id, antes)
        volta = registra(atual, antes)
      }
      avisa({ tipo: 'membros' })
      break
    }
    case 'cargo': {
      if (m.acao === 'criar') {
        const ct = db.teamRole(m.alvoId)
        if (ct) db.deleteTeamRole(ws.id, ct.id)
        if (ct) avisa({ tipo: 'cargoTime', cargo: ct, removido: true })
        volta = registra(m.depois, { apagado: true })
      } else if (m.acao === 'apagar') {
        const velho = antes.cargo as TeamRole
        if (db.teamRoles(ws.id).some((c) => c.nome.toLowerCase() === velho.nome.toLowerCase()))
          throw new Error(`another role ${velho.nome} already exists`)
        const ct = db.createTeamRole(ws.id, velho)
        for (const id of (antes.membros as Id[]) ?? []) {
          const x = db.member(ws.id, id)
          if (x) db.changeMemberRoles(ws.id, id, [...x.cargos, ct.id])
        }
        avisa({ tipo: 'cargoTime', cargo: ct })
        volta = registra({ apagado: true }, { voltou: true, novoId: ct.id }, ct.id)
      } else {
        const ct = db.teamRole(m.alvoId)
        if (!ct) throw new Error('the role no longer exists')
        const atual = atualDe(ct)
        const x = db.updateTeamRole(ct.id, antes) as TeamRole
        avisa({ tipo: 'cargoTime', cargo: x })
        volta = registra(atual, antes)
      }
      avisa({ tipo: 'membros' })
      break
    }
    case 'setor': {
      if (m.acao === 'criar') {
        const st = db.department(m.alvoId)
        if (st) {
          for (const a of db.agents(ws.id, true).filter((x) => x.setorId === st.id)) {
            db.updateAgent(a.id, { setorId: null })
          }
          db.deleteDepartment(st.id)
          avisa({ tipo: 'setor', setor: st, removido: true })
        }
        volta = registra(m.depois, { apagado: true })
      } else if (m.acao === 'apagar') {
        const velho = antes.setor as Department
        if (db.departments(ws.id).some((s) => s.nome.toLowerCase() === velho.nome.toLowerCase()))
          throw new Error(`another sector ${velho.nome} already exists`)
        const novo = db.createDepartment(ws.id, {
          nome: velho.nome,
          cor: velho.cor,
          responsavelId: velho.responsavelId,
        })
        const st = db.updateDepartment(novo.id, {
          substitutoId: velho.substitutoId,
          supervisorId: velho.supervisorId,
          autonomia: velho.autonomia,
        }) as Department
        for (const id of (antes.agentes as Id[]) ?? []) {
          const a = db.agent(id)
          if (a && !a.setorId) {
            const x = db.updateAgent(id, { setorId: st.id })
            if (x) avisa({ tipo: 'agente', agente: x })
          }
        }
        for (const id of (antes.membros as Id[]) ?? []) {
          const x = db.member(ws.id, id)
          if (x) db.changeMemberView(ws.id, id, { setores: [...x.setores, st.id] })
        }
        avisa({ tipo: 'setor', setor: st })
        avisa({ tipo: 'membros' })
        volta = registra({ apagado: true }, { voltou: true, novoId: st.id }, st.id)
      } else {
        const st = db.department(m.alvoId)
        if (!st) throw new Error('the sector no longer exists')
        const atual = atualDe(st)
        const x = db.updateDepartment(st.id, antes as Partial<Department>) as Department
        avisa({ tipo: 'setor', setor: x })
        volta = registra(atual, antes)
      }
      break
    }
    case 'canal': {
      if (m.acao === 'apagar') throw new Error('a deleted channel does not come back, nor do its messages')
      const conv = db.conversation(m.alvoId)
      if (!conv) throw new Error('the channel no longer exists')
      if (m.acao === 'criar') {
        if (db.messages(conv.id).length)
          throw new Error('the channel already has messages; deleting is up to a person, through the screen')
        db.deleteConversation(conv.id)
        avisa({ tipo: 'conversa', conversa: conv, removida: true })
        volta = registra(m.depois, { apagado: true })
        break
      }
      const atual = so(
        conv,
        Object.keys(antes).filter((k) => k === 'nome' || k === 'descricao'),
      )
      const quem = (nomes: unknown): Participant[] =>
        ((nomes as string[]) ?? []).flatMap<Participant>((n) => {
          const ag = n.startsWith('@') ? db.agentByName(ws.id, n.slice(1)) : null
          const pe = n.startsWith('@') ? null : db.members(ws.id).find((x) => x.nome === n)
          return ag
            ? [{ tipo: 'agent' as const, id: ag.id }]
            : pe
              ? [{ tipo: 'person' as const, id: pe.id }]
              : []
        })
      db.updateConversation(conv.id, {
        ...(typeof antes.nome === 'string' ? { nome: antes.nome } : {}),
        ...(typeof antes.descricao === 'string' ? { descricao: antes.descricao } : {}),
      })
      for (const p of quem(antes.entram)) db.addParticipant(conv.id, p)
      for (const p of quem(antes.saem)) db.removeParticipant(conv.id, p)
      avisa({ tipo: 'conversa', conversa: db.conversation(conv.id) as Conversation })
      volta = registra(
        {
          ...atual,
          ...(m.depois.entram ? { saem: m.depois.entram } : {}),
          ...(m.depois.saem ? { entram: m.depois.saem } : {}),
        },
        antes,
      )
      break
    }
    case 'cofre':
    case 'conexao':
    case 'maquina': {
      if (m.acao === 'apagar')
        throw new Error(
          'what was deleted from the vault, apps or machines does not come back; register it again through the screen',
        )
      if (m.alvoTipo === 'cofre') {
        const it = db.vaultItem(m.alvoId)
        if (!it) throw new Error('the vault item no longer exists')
        const atual = atualDe(it)
        const x = db.updateVaultItem(it.id, antes)
        if (x) avisa({ tipo: 'cofre', item: x })
        volta = registra(atual, antes)
      } else if (m.alvoTipo === 'conexao') {
        const c = db.connection(m.alvoId)
        if (!c) throw new Error('the app no longer exists')
        const atual = {
          ...('nome' in antes ? { nome: c.nome } : {}),
          ...('ligada' in antes ? { ligada: c.estado !== 'disconnected' } : {}),
        }
        const x = mudaConexao(db, c, antes as { nome?: string; ligada?: boolean }, ganchos)
        avisa({ tipo: 'conexao', conexao: x })
        volta = registra(atual, antes)
      } else {
        const mq = db.machine(m.alvoId)
        if (!mq) throw new Error('the machine no longer exists')
        const x = db.updateMachine(mq.id, { nome: String(antes.nome ?? mq.nome) }) as Machine
        avisa({ tipo: 'maquina', maquina: x })
        volta = registra({ nome: mq.nome }, antes)
      }
      break
    }
  }
  db.undoneMark(m.id, pessoaId)
  avisa({ tipo: 'mudanca', mudanca: db.change(m.id) as ManagementChange })
  avisa({ tipo: 'mudanca', mudanca: volta })
  db.register({
    workspaceId: ws.id,
    tipo: 'gestao.desfeita',
    atorTipo: 'person',
    atorId: pessoaId,
    resumo: tradutorNucleo(idioma).t('gestao.desfezResumo', { resumo: resumoMudanca(m) }),
    dados: { mudancaId: m.id, desfazId: volta.id },
  })
  return volta
}

export const resumoMudanca = changeSummary
