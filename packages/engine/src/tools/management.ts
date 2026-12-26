import {
  dateInTimezone,
  dateTimeInTimezone,
  FIELD_NAME,
  type Id,
  modelItems,
  modeName,
  PERMISSIONS,
  policySummary,
  TEAM_MODELS,
} from '@broto/types'
import { checkData } from '../management/check'
import { summaryChange } from '../management/undo'
import { onceKey, type Tool } from './common'
import {
  actionIn,
  apply,
  channelName,
  equal,
  findAgent,
  inNameOf,
  itemOf,
  manage,
  obj,
  propose,
  str,
  TEXT_FIELDS,
  txt,
  WITHOUT_ROLLBACK,
  wsOf,
} from './commonManagement'

export const MANAGEMENT_ORDER = 14

export const managementTools: Tool[] = [
  {
    nome: 'view_team',
    grupo: 'management',
    nivel: 'read',
    categoria: 'agentes',
    descricao:
      'Shows the whole team: agents (role, sector, brain, autonomy, state, who looks after them), sectors, main workspace settings and open proposals. Start here before changing anything.',
    parametros: obj({}),
    risco: () => 'low',
    titulo: (_, t) => t('titulo.equipe.ver'),
    async executa(ctx) {
      const ws = wsOf(ctx)
      const departments = ctx.db.departments(ws.id)
      const people = ctx.db.members(ws.id)
      const departmentName = (id: Id | null) => departments.find((s) => s.id === id)?.nome ?? 'no sector'
      const personName = (id: Id | null) => people.find((p) => p.id === id)?.nome ?? 'nobody'
      const routines = ctx.db.routines(ws.id)
      const agents = ctx.db
        .agents(ws.id)
        .filter((a) => !a.arquivado)
        .map(
          (a) =>
            `- ${a.nome}${a.id === ws.ajustes.principalId ? ' (main)' : ''}: ${a.funcao || 'no role'} · ${departmentName(a.setorId)} · ${a.provedor}/${a.modelo} · autonomy ${policySummary(a.autonomia)} · ${a.pausado ? 'paused' : a.estado} · looked after by: ${personName(a.responsavelId)} · ${routines.filter((r) => r.agenteId === a.id).length} routines`,
        )
      const openItems = ctx.db.proposals(ws.id, 'open')
      return [
        `Workspace ${ws.nome}: autonomy ${modeName(ws.ajustes.autonomia.modo)} (ceiling ${modeName(ws.ajustes.autonomia.teto)}), visibility ${ws.ajustes.visibilidade}, language ${ws.ajustes.linguagem}, monthly cap ${ws.ajustes.tetoMensal ?? 'no cap'}, time zone ${ws.ajustes.fuso}.`,
        `Agents (${agents.length}):\n${agents.join('\n')}`,
        departments.length
          ? `Sectors: ${departments.map((s) => `${s.nome} (led by: ${personName(s.responsavelId)})`).join(', ')}`
          : 'No sectors.',
        `People: ${people.map((p) => `${p.nome} (${p.cargo})`).join(', ')}`,
        openItems.length ? `Open proposals: ${openItems.map((p) => p.titulo).join('; ')}` : '',
      ]
        .filter(Boolean)
        .join('\n\n')
    },
  },
  {
    nome: 'view_agent',
    grupo: 'management',
    nivel: 'read',
    categoria: 'agentes',
    descricao:
      'Shows the complete configuration of an agent: instructions, brain, access, autonomy, routines and recent work.',
    parametros: obj({ agente: str('agent name') }, ['agente']),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.equipe.verAgente', { agente: txt(a.agente) }),
    async executa(ctx, a) {
      const agentEntry = findAgent(ctx, txt(a.agente))
      const ws = wsOf(ctx)
      const routines = ctx.db.routines(ws.id).filter((r) => r.agenteId === agentEntry.id)
      const runs = ctx.db
        .runs(ws.id, { limite: 60 })
        .filter((x) => x.agenteId === agentEntry.id)
        .slice(0, 5)
      return [
        `${agentEntry.nome} · ${agentEntry.funcao || 'no role'} · ${agentEntry.provedor}/${agentEntry.modelo} (effort ${agentEntry.esforco})${agentEntry.pausado ? ' · PAUSED' : ''}`,
        `Sector: ${ctx.db.departments(ws.id).find((s) => s.id === agentEntry.setorId)?.nome ?? 'none'} · monthly limit: ${agentEntry.limiteMensal ?? 'none'}`,
        `Own autonomy: ${policySummary(agentEntry.autonomia)}`,
        `Access: ${Object.entries(agentEntry.acessos)
          .map(([g, n]) => `${g}=${n}`)
          .join(', ')}`,
        `Instructions:\n${agentEntry.instrucoes || '(empty)'}`,
        routines.length
          ? `Routines:\n${routines.map((r) => `- ${r.nome} (${r.quando}${r.ativa ? '' : ', off'})`).join('\n')}`
          : 'No routines.',
        runs.length ? `Recent work:\n${runs.map((x) => `- ${x.titulo} (${x.estado})`).join('\n')}` : '',
        `Memory: ${ctx.db.memories(agentEntry.id, 'active').length} memories`,
      ]
        .filter(Boolean)
        .join('\n')
    },
  },
  {
    nome: 'change_history',
    grupo: 'management',
    nivel: 'read',
    categoria: 'agentes',
    descricao:
      'Lists the latest configuration changes (by people and by agents), for one agent or the whole team.',
    parametros: obj({ agente: str('agent name; empty for the whole team') }),
    risco: () => 'low',
    titulo: (a, t) =>
      a.agente ? t('titulo.equipe.historicoDe', { agente: txt(a.agente) }) : t('titulo.equipe.historico'),
    async executa(ctx, a) {
      const target = a.agente ? findAgent(ctx, txt(a.agente)).id : undefined
      const ms = ctx.db.changes(ctx.agente.workspaceId, { ...(target ? { alvoId: target } : {}), limite: 25 })
      if (!ms.length) return 'No change recorded.'
      const who = (type: string, id: Id | null) =>
        (id && (type === 'agent' ? ctx.db.agent(id)?.nome : ctx.db.person(id)?.nome)) || '?'
      return ms
        .map(
          (m) =>
            `- ${dateTimeInTimezone(m.criadoEm, wsOf(ctx).ajustes.fuso)} · ${who(m.autorTipo, m.autorId)}: ${summaryChange(m)}${m.desfeitaEm ? ' (undone)' : ''}${m.motivo ? ` — ${m.motivo}` : ''}`,
        )
        .join('\n')
    },
  },
  {
    nome: 'create_agent',
    grupo: 'management',
    nivel: 'write',
    categoria: 'gestao',
    descricao: `Creates an agent on the team. ${TEXT_FIELDS} Write clear instructions: role, what it does on its own, what it never does, how it answers.`,
    parametros: obj(
      {
        dados: { type: 'object', description: 'the agent fields; nome is required' },
        motivo: str('why this agent (goes to the history)'),
      },
      ['dados', 'motivo'],
    ),
    risco: () => 'high',
    titulo: (a, t) =>
      t('titulo.equipe.criarAgente', { nome: txt((a.dados as Record<string, unknown> | undefined)?.nome) }),
    async executa(ctx, a) {
      return apply(ctx, itemOf(ctx, { tipo: 'criar_agente', dados: a.dados }), txt(a.motivo))
    },
  },
  {
    nome: 'update_agent',
    grupo: 'management',
    nivel: 'write',
    categoria: 'gestao',
    descricao: `Changes the configuration of an agent (it can be yourself). ${TEXT_FIELDS} Read first with view_agent: instructions go whole, not only the new snippet.`,
    parametros: obj(
      {
        agente: str('agent name'),
        mudancas: { type: 'object', description: 'only the fields that change' },
        motivo: str('why (goes to the history)'),
      },
      ['agente', 'mudancas', 'motivo'],
    ),
    risco: () => 'high',
    titulo: (a, t) =>
      t('titulo.equipe.mudarAgente', {
        campos: Object.keys((a.mudancas as object) ?? {})
          .map((k) => FIELD_NAME[k] ?? k)
          .join(', '),
        agente: txt(a.agente),
      }),
    async executa(ctx, a) {
      return apply(
        ctx,
        itemOf(ctx, { tipo: 'alterar_agente', agente: a.agente, mudancas: a.mudancas }),
        txt(a.motivo),
      )
    },
  },
  {
    nome: 'update_settings',
    grupo: 'management',
    nivel: 'write',
    categoria: 'gestao',
    descricao:
      'Changes workspace settings: autonomia ({modo, teto, regras}), linguagem (simples or tecnica), tetoMensal (US$ or null), visibilidade (tudo, setores, proprio) and fuso.',
    parametros: obj(
      {
        mudancas: { type: 'object', description: 'only the settings that change' },
        motivo: str('why (goes to the history)'),
      },
      ['mudancas', 'motivo'],
    ),
    risco: () => 'high',
    titulo: (a, t) =>
      t('titulo.equipe.mudarWorkspace', {
        campos: Object.keys((a.mudancas as object) ?? {})
          .map((k) => FIELD_NAME[k] ?? k)
          .join(', '),
      }),
    async executa(ctx, a) {
      return apply(ctx, itemOf(ctx, { tipo: 'alterar_ajustes', mudancas: a.mudancas }), txt(a.motivo))
    },
  },
  {
    nome: 'schedule_routine_for',
    grupo: 'management',
    nivel: 'write',
    categoria: 'gestao',
    descricao:
      'Creates a scheduled routine for another agent: it carries out the instruction at the set time (5-field cron, in the workspace time zone).',
    parametros: obj(
      {
        agente: str('agent name'),
        nome: str('short routine name'),
        quando: str('cron: "0 9 * * 1-5" = weekdays at 9am'),
        instrucao: str('what it does each time'),
        motivo: str('why'),
      },
      ['agente', 'nome', 'quando', 'instrucao', 'motivo'],
    ),
    risco: () => 'medium',
    titulo: (a, t) => t('titulo.equipe.rotina', { nome: txt(a.nome), agente: txt(a.agente) }),
    async executa(ctx, a) {
      return apply(
        ctx,
        itemOf(ctx, {
          tipo: 'criar_rotina',
          agente: a.agente,
          dados: { nome: a.nome, quando: a.quando, instrucao: a.instrucao },
        }),
        txt(a.motivo),
      )
    },
  },
  {
    nome: 'view_access',
    grupo: 'management',
    nivel: 'read',
    categoria: 'agentes',
    descricao:
      'Shows who can do what: people (role, team roles, sectors, what they see), team roles and their permissions, open invites, vault items (name, who uses it, expiry; never the value), connected apps and machines.',
    parametros: obj({}),
    risco: () => 'low',
    titulo: (_, t) => t('titulo.equipe.verPessoas'),
    async executa(ctx) {
      const ws = wsOf(ctx)
      const roles = ctx.db.teamRoles(ws.id)
      const departments = ctx.db.departments(ws.id)
      const agents = ctx.db.agents(ws.id)
      const names = (ids: Id[], ofOf: { id: Id; nome: string }[]) =>
        ids.map((id) => ofOf.find((x) => x.id === id)?.nome ?? '?').join(', ') || 'none'
      const people = ctx.db
        .members(ws.id)
        .map(
          (p) =>
            `- ${p.nome} <${p.email}>: ${p.cargo} · roles: ${names(p.cargos, roles)} · sectors: ${names(p.setores, departments)} · sees: ${p.escopo ?? 'workspace default'}`,
        )
      const invites = ctx.db.invites(ws.id)
      const vault = ctx.db.vault(ws.id)
      const apps = ctx.db.connections(ws.id)
      const machines = ctx.db.machines(ws.id)
      return [
        `People:\n${people.join('\n')}`,
        invites.length ? `Open invites: ${invites.map((c) => `${c.email} (${c.cargo})`).join(', ')}` : '',
        roles.length
          ? `Team roles:\n${roles.map((c) => `- ${c.nome}: ${c.permissoes.join(', ') || 'no extra permission'}`).join('\n')}`
          : 'No team roles.',
        vault.length
          ? `Vault (names only):\n${vault.map((i) => `- ${i.nome} (${i.tipo}) · used by: ${i.agentes ? names(i.agentes, agents) : 'all agents'}${i.expiraEm ? ` · expires ${dateInTimezone(i.expiraEm, wsOf(ctx).ajustes.fuso)}` : ''}`).join('\n')}`
          : 'Vault empty.',
        apps.length
          ? `Apps: ${apps.map((c) => `${c.nome} (${c.estado}, ${c.ferramentas.length} tools)`).join(', ')}`
          : 'No connected app.',
        machines.length
          ? `Machines: ${machines
              .map(
                (m) =>
                  `${m.nome} (${m.tipo}, ${m.estado}; used by: ${
                    agents
                      .filter((a) => a.maquinaId === m.id)
                      .map((a) => a.nome)
                      .join(', ') || 'nobody'
                  })`,
              )
              .join(', ')}`
          : 'No machine.',
        `Permissions a role can grant: ${PERMISSIONS.map((p) => `${p.id} (${p.titulo.toLowerCase()})`).join(', ')}`,
      ]
        .filter(Boolean)
        .join('\n\n')
    },
  },
  manage(
    'manage_people',
    'Invites a person (admin or membro), changes the role (admin or membro; owner only through the screen), the team roles, the sectors and what they see (tudo, setores, proprio, null = default), or removes someone from the team. Never gives anyone what the requester does not have.',
    {
      acao: str('convidar, alterar or remover'),
      pessoa: str('name or e-mail (alterar, remover)'),
      email: str('convidar: the e-mail'),
      papel: str('admin or membro'),
      cargos: {
        type: 'array',
        items: { type: 'string' },
        description: 'names of the team roles (the whole list)',
      },
      setores: {
        type: 'array',
        items: { type: 'string' },
        description: 'names of the sectors (the whole list)',
      },
      escopo: str('tudo, setores, proprio, or null for the default'),
    },
    (a) => {
      const type = actionIn(a, {
        convidar: 'convidar_pessoa',
        alterar: 'alterar_pessoa',
        remover: 'remover_pessoa',
      })
      const { acao: _, motivo: __, email, pessoa, papel, ...resto } = a
      if (type === 'convidar_pessoa') return { tipo: type, dados: { email, cargo: papel } }
      return { tipo: type, pessoa, dados: { ...resto, ...(papel !== undefined ? { papel } : {}) } }
    },
    (a, t) =>
      txt(a.acao) === 'convidar'
        ? t('titulo.equipe.convidar', { email: txt(a.email) })
        : txt(a.acao) === 'remover'
          ? t('titulo.equipe.remover', { pessoa: txt(a.pessoa) })
          : t('titulo.equipe.alterar', { pessoa: txt(a.pessoa) }),
  ),
  manage(
    'manage_roles',
    `Creates, changes or deletes a team role (Sales, Finance…): nome, cor, descricao and permissoes (ids; see view_access). Nobody grants a permission they do not have.`,
    {
      acao: str('criar, alterar or apagar'),
      cargo: str('role name (alterar, apagar)'),
      dados: { type: 'object', description: '{nome, cor, descricao, permissoes: [...]}' },
    },
    (a) => ({
      tipo: actionIn(a, { criar: 'criar_cargo', alterar: 'alterar_cargo', apagar: 'apagar_cargo' }),
      cargo: a.cargo,
      dados: a.dados ?? {},
    }),
    (a, t) =>
      t(
        txt(a.acao) === 'apagar'
          ? 'titulo.cargo.apagar'
          : txt(a.acao) === 'criar'
            ? 'titulo.cargo.criar'
            : 'titulo.cargo.alterar',
        { nome: txt(a.cargo) || txt((a.dados as Record<string, unknown>)?.nome) },
      ),
  ),
  manage(
    'manage_departments',
    'Creates, changes or deletes a sector: nome, cor, lider and substituto (name or e-mail of a person), modo_autonomia of the sector. Deleting leaves the agents without a sector (can be undone).',
    {
      acao: str('criar, alterar or apagar'),
      setor: str('sector name (alterar, apagar)'),
      dados: { type: 'object', description: '{nome, cor, lider, substituto, modo_autonomia}' },
    },
    (a) => ({
      tipo: actionIn(a, { criar: 'criar_setor', alterar: 'alterar_setor', apagar: 'apagar_setor' }),
      setor: a.setor,
      dados: a.dados ?? {},
    }),
    (a, t) =>
      t(
        txt(a.acao) === 'apagar'
          ? 'titulo.setor.apagar'
          : txt(a.acao) === 'criar'
            ? 'titulo.setor.criar'
            : 'titulo.setor.alterar',
        { nome: txt(a.setor) || txt((a.dados as Record<string, unknown>)?.nome) },
      ),
  ),
  manage(
    'manage_channels',
    `Creates or changes a channel: nome, tema, who joins and who leaves (people by name or e-mail; agents with @, like @Lia). In a new channel, all people join, plus the agents you list. Can be undone.${WITHOUT_ROLLBACK}`,
    {
      acao: str('criar or alterar'),
      canal: str('alterar: the current channel name'),
      nome: str('criar: the name; alterar: the new name (optional)'),
      tema: str('the channel topic, in one sentence'),
      entram: { type: 'array', items: { type: 'string' }, description: 'who joins (@Agent or person)' },
      saem: { type: 'array', items: { type: 'string' }, description: 'who leaves (only when changing)' },
    },
    (a) => {
      const { acao: _, motivo: __, ...resto } = a
      return {
        tipo: actionIn(a, { criar: 'criar_canal', alterar: 'alterar_canal', apagar: 'apagar_canal' }),
        ...resto,
      }
    },
    (a, t) =>
      txt(a.acao) === 'criar'
        ? t('titulo.canal.criar', { nome: channelName(a.nome) })
        : txt(a.acao) === 'apagar'
          ? t('titulo.canal.apagar', { nome: channelName(a.canal) })
          : t('titulo.canal.alterar', { nome: channelName(a.canal) }),
  ),
  manage(
    'manage_vault',
    `Changes a vault item without touching the secret: nome, descricao, agentes (names, or "todos") that can use it and validade (date, or null). The value, the login and the site only change through the screen.${WITHOUT_ROLLBACK}`,
    {
      acao: str('alterar'),
      item: str('vault item name'),
      dados: { type: 'object', description: '{nome, descricao, agentes, validade}' },
    },
    (a) => ({
      tipo: actionIn(a, { alterar: 'alterar_cofre', apagar: 'apagar_cofre' }),
      item: a.item,
      dados: a.dados ?? {},
    }),
    (a, t) => t('titulo.cofre.alterar', { item: txt(a.item) }),
  ),
  manage(
    'manage_apps',
    `Renames, turns on or turns off a connected app. Address and token only through the screen.${WITHOUT_ROLLBACK}`,
    {
      acao: str('renomear, ligar or desligar'),
      app: str('app name'),
      nome: str('renomear: the new name'),
    },
    (a) => {
      const t = actionIn(a, { renomear: 'r', ligar: 'l', desligar: 'd', apagar: 'x' })
      if (t === 'x') return { tipo: 'apagar_conexao', app: a.app }
      return {
        tipo: 'alterar_conexao',
        app: a.app,
        dados: t === 'r' ? { nome: a.nome } : { ligada: t === 'l' },
      }
    },
    (a, t) =>
      t(
        txt(a.acao) === 'ligar'
          ? 'titulo.app.ligar'
          : txt(a.acao) === 'desligar'
            ? 'titulo.app.desligar'
            : txt(a.acao) === 'apagar'
              ? 'titulo.app.apagar'
              : 'titulo.app.renomear',
        { app: txt(a.app) },
      ),
  ),
  manage(
    'manage_machines',
    `Renames a machine. To put an agent on a machine, use update_agent with maquina.${WITHOUT_ROLLBACK}`,
    { acao: str('renomear'), maquina: str('machine name'), nome: str('the new name') },
    (a) => {
      const t = actionIn(a, { renomear: 'alterar_maquina', apagar: 'apagar_maquina' })
      return { tipo: t, maquina: a.maquina, dados: { nome: a.nome } }
    },
    (a, t) => t('titulo.maquina.renomear', { nome: txt(a.maquina) }),
  ),
  {
    nome: 'propose_team',
    grupo: 'management',
    nivel: 'write',
    categoria: 'tarefas',
    descricao: `Assembles a ready-made team in a single proposal (sector and agents with name, role, instructions and access), for a person to apply or decline. Templates: ${TEAM_MODELS.map((m) => `${m.id} (${m.membros.map((x) => `${x.nome}, ${x.funcao}`).join('; ')})`).join(' | ')}. Whoever already exists is left out. For a different team, use propose_changes.`,
    parametros: obj(
      {
        modelo: str(`one of: ${TEAM_MODELS.map((m) => m.id).join(', ')}`),
        setor: str('sector name (optional; the default is the template one)'),
      },
      ['modelo'],
    ),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.equipe.proporTime', { modelo: txt(a.modelo) }),
    async executa(ctx, a) {
      const m = TEAM_MODELS.find((x) => equal(x.id, txt(a.modelo)))
      if (!m) throw new Error(`modelo: one of ${TEAM_MODELS.map((x) => x.id).join(', ')}`)
      const ws = wsOf(ctx)
      const department = txt(a.setor).trim().slice(0, 40) || m.setor.nome
      const items = modelItems(
        m,
        {
          setor: (n) => ctx.db.departments(ws.id).some((s) => equal(s.nome, n)),
          agente: (n) => Boolean(ctx.db.agentByName(ws.id, n)),
        },
        department,
      )
      if (!items.length) throw new Error('that team already exists in full')
      for (const [i, item] of items.entries()) {
        try {
          checkData(ctx.db, ws, item)
        } catch (error) {
          throw new Error(`item ${i + 1}: ${(error as Error).message}`)
        }
      }
      return propose(ctx, m.titulo, m.porque, items)
    },
  },
  {
    nome: 'propose_changes',
    grupo: 'management',
    nivel: 'write',
    categoria: 'tarefas',
    descricao:
      'Proposes a set of changes for a person to apply or decline all at once (nothing changes before that). Use it for reorganizations, big changes, or when the requester cannot apply them. Each item: {tipo, dados: {...}} plus the reference to the target by name (agente, pessoa, cargo, setor, item, app or maquina). Types: criar_agente, alterar_agente, alterar_ajustes, criar_rotina, convidar_pessoa (dados: email, cargo), alterar_pessoa (pessoa; dados: papel, cargos, setores, escopo), remover_pessoa, criar_cargo, alterar_cargo, apagar_cargo, criar_setor, alterar_setor, apagar_setor, alterar_cofre, apagar_cofre, alterar_conexao (app; dados: nome, ligada), apagar_conexao, alterar_maquina (dados: nome), apagar_maquina, criar_canal (dados: nome, tema, entram), alterar_canal (canal; dados: nome, tema, entram, saem), apagar_canal (canal). Deleting a channel, vault item, app or machine only goes through here.',
    parametros: obj(
      {
        titulo: str('short proposal title'),
        porque: str('the problem and what improves, in a few sentences'),
        itens: { type: 'array', items: { type: 'object' }, description: 'the changes' },
      },
      ['titulo', 'porque', 'itens'],
    ),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.equipe.propor', { titulo: txt(a.titulo) }),
    async executa(ctx, a) {
      const raw = Array.isArray(a.itens) ? (a.itens as Record<string, unknown>[]) : []
      if (!raw.length) throw new Error('send at least one item')
      if (raw.length > 30) throw new Error('at most 30 items per proposal')
      const ws = wsOf(ctx)
      const items = raw.map((b, i) => {
        try {
          const item = itemOf(ctx, b)
          checkData(ctx.db, ws, item)
          return item
        } catch (error) {
          throw new Error(`item ${i + 1}: ${(error as Error).message}`)
        }
      })
      return propose(ctx, txt(a.titulo), txt(a.porque), items)
    },
  },
  {
    nome: 'delegate_work',
    grupo: 'management',
    nivel: 'write',
    categoria: 'agentes',
    descricao:
      'Sends work to one or more agents without waiting for the answer: it becomes a task on the board, assigned and already started. To wait for the result and carry on from here, use call_agent.',
    parametros: obj(
      {
        agentes: { type: 'array', items: { type: 'string' }, description: 'agent names' },
        titulo: str('short task title'),
        pedido: str('what to do, with the context and the expected result'),
      },
      ['agentes', 'titulo', 'pedido'],
    ),
    risco: () => 'low',
    titulo: (a, t) =>
      t('titulo.equipe.enviar', {
        titulo: txt(a.titulo),
        agentes: (Array.isArray(a.agentes) ? a.agentes : []).join(', '),
      }),
    async executa(ctx, a) {
      const names = (Array.isArray(a.agentes) ? a.agentes : []).map(txt).filter(Boolean).slice(0, 20)
      if (!names.length) throw new Error('say which agents')
      if (!ctx.recebe) throw new Error('cannot send work from here')
      const done: string[] = []
      for (const name of names) {
        const target = findAgent(ctx, name)
        if (target.pausado) {
          done.push(`${target.nome} is paused (not sent)`)
          continue
        }
        const key = onceKey('sent', target.id, txt(a.titulo).slice(0, 200), txt(a.pedido))
        const before = ctx.db.runDone(ctx.execucao.id, key)
        const same = before ? ctx.db.task(before) : null
        if (same) {
          done.push(`#${same.numero} for ${target.nome} (already sent in this run)`)
          continue
        }
        const person = inNameOf(ctx)
        const conversationId = person && ctx.direta ? ctx.direta(person, target) : null
        const t = ctx.db.createTask({
          workspaceId: ctx.agente.workspaceId,
          titulo: txt(a.titulo).slice(0, 200),
          descricao: `${txt(a.pedido)}\n\nRequested by ${ctx.agente.nome}.`,
          agenteId: target.id,
          conversaId: conversationId,
        })
        ctx.db.markRunDone(ctx.execucao.id, key, t.id)
        const x = ctx.db.updateTask(t.id, { estado: 'doing' })
        if (x) ctx.avisa({ tipo: 'tarefa', tarefa: x })
        ctx.recebe({
          workspaceId: ctx.agente.workspaceId,
          agenteId: target.id,
          tipo: 'task',
          chave: `tarefa:${t.id}`,
          tarefaId: t.id,
          conversaId: conversationId,
          pessoaId: inNameOf(ctx),
          texto: `Task #${t.numero}: ${t.titulo}\n\n${txt(a.pedido)}\n\n(Requested by ${ctx.agente.nome}.)`,
          titulo: t.titulo,
        })
        done.push(`#${t.numero} for ${target.nome}`)
      }
      return `Sent: ${done.join('; ')}. Follow it on the task board.`
    },
  },
]
