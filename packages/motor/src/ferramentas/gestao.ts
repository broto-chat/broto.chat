import {
  dateInTimezone,
  dateTimeInTimezone,
  FIELD_NAME,
  type Id,
  modeName,
  PERMISSIONS,
  policySummary,
} from '@broto/tipos'
import { confereDados } from '../gestao/confere'
import { resumoMudanca } from '../gestao/desfaz'
import { itensDoModelo, MODELOS_TIME } from '../modelosTime'
import type { Ferramenta } from './comum'
import {
  acaoEm,
  achaAgente,
  aplica,
  CAMPOS_TEXTO,
  emNomeDe,
  gerir,
  igual,
  itemDe,
  nomeCanal,
  obj,
  propoe,
  SEM_VOLTA,
  str,
  txt,
  wsDe,
} from './comumGestao'

export const ORDEM = 14

export const ferramentas: Ferramenta[] = [
  {
    nome: 'ver_time',
    grupo: 'gestao',
    nivel: 'ler',
    categoria: 'agentes',
    descricao:
      'Shows the whole team: agents (role, sector, brain, autonomy, state, who looks after them), sectors, main workspace settings and open proposals. Start here before changing anything.',
    parametros: obj({}),
    risco: () => 'low',
    titulo: () => 'View the team',
    async executa(ctx) {
      const ws = wsDe(ctx)
      const setores = ctx.db.departments(ws.id)
      const pessoas = ctx.db.members(ws.id)
      const nomeSetor = (id: Id | null) => setores.find((s) => s.id === id)?.nome ?? 'no sector'
      const nomePessoa = (id: Id | null) => pessoas.find((p) => p.id === id)?.nome ?? 'nobody'
      const rotinas = ctx.db.routines(ws.id)
      const agentes = ctx.db
        .agents(ws.id)
        .filter((a) => !a.arquivado)
        .map(
          (a) =>
            `- ${a.nome}${a.id === ws.ajustes.principalId ? ' (main)' : ''}: ${a.funcao || 'no role'} · ${nomeSetor(a.setorId)} · ${a.provedor}/${a.modelo} · autonomy ${policySummary(a.autonomia)} · ${a.pausado ? 'paused' : a.estado} · looked after by: ${nomePessoa(a.responsavelId)} · ${rotinas.filter((r) => r.agenteId === a.id).length} routines`,
        )
      const abertas = ctx.db.proposals(ws.id, 'open')
      return [
        `Workspace ${ws.nome}: autonomy ${modeName(ws.ajustes.autonomia.modo)} (ceiling ${modeName(ws.ajustes.autonomia.teto)}), visibility ${ws.ajustes.visibilidade}, language ${ws.ajustes.linguagem}, monthly cap ${ws.ajustes.tetoMensal ?? 'no cap'}, time zone ${ws.ajustes.fuso}.`,
        `Agents (${agentes.length}):\n${agentes.join('\n')}`,
        setores.length
          ? `Sectors: ${setores.map((s) => `${s.nome} (led by: ${nomePessoa(s.responsavelId)})`).join(', ')}`
          : 'No sectors.',
        `People: ${pessoas.map((p) => `${p.nome} (${p.cargo})`).join(', ')}`,
        abertas.length ? `Open proposals: ${abertas.map((p) => p.titulo).join('; ')}` : '',
      ]
        .filter(Boolean)
        .join('\n\n')
    },
  },
  {
    nome: 'ver_agente',
    grupo: 'gestao',
    nivel: 'ler',
    categoria: 'agentes',
    descricao:
      'Shows the complete configuration of an agent: instructions, brain, access, autonomy, routines and recent work.',
    parametros: obj({ agente: str('agent name') }, ['agente']),
    risco: () => 'low',
    titulo: (a) => `View ${txt(a.agente)}`,
    async executa(ctx, a) {
      const ag = achaAgente(ctx, txt(a.agente))
      const ws = wsDe(ctx)
      const rotinas = ctx.db.routines(ws.id).filter((r) => r.agenteId === ag.id)
      const execs = ctx.db
        .runs(ws.id, { limite: 60 })
        .filter((x) => x.agenteId === ag.id)
        .slice(0, 5)
      return [
        `${ag.nome} · ${ag.funcao || 'no role'} · ${ag.provedor}/${ag.modelo} (effort ${ag.esforco})${ag.pausado ? ' · PAUSED' : ''}`,
        `Sector: ${ctx.db.departments(ws.id).find((s) => s.id === ag.setorId)?.nome ?? 'none'} · monthly limit: ${ag.limiteMensal ?? 'none'}`,
        `Own autonomy: ${policySummary(ag.autonomia)}`,
        `Access: ${Object.entries(ag.acessos)
          .map(([g, n]) => `${g}=${n}`)
          .join(', ')}`,
        `Instructions:\n${ag.instrucoes || '(empty)'}`,
        rotinas.length
          ? `Routines:\n${rotinas.map((r) => `- ${r.nome} (${r.quando}${r.ativa ? '' : ', off'})`).join('\n')}`
          : 'No routines.',
        execs.length ? `Recent work:\n${execs.map((x) => `- ${x.titulo} (${x.estado})`).join('\n')}` : '',
        `Memory: ${ctx.db.memories(ag.id, 'active').length} memories`,
      ]
        .filter(Boolean)
        .join('\n')
    },
  },
  {
    nome: 'historico_de_mudancas',
    grupo: 'gestao',
    nivel: 'ler',
    categoria: 'agentes',
    descricao:
      'Lists the latest configuration changes (by people and by agents), for one agent or the whole team.',
    parametros: obj({ agente: str('agent name; empty for the whole team') }),
    risco: () => 'low',
    titulo: (a) => (a.agente ? `History of ${txt(a.agente)}` : 'Change history'),
    async executa(ctx, a) {
      const alvo = a.agente ? achaAgente(ctx, txt(a.agente)).id : undefined
      const ms = ctx.db.changes(ctx.agente.workspaceId, { ...(alvo ? { alvoId: alvo } : {}), limite: 25 })
      if (!ms.length) return 'No change recorded.'
      const quem = (tipo: string, id: Id | null) =>
        (id && (tipo === 'agent' ? ctx.db.agent(id)?.nome : ctx.db.person(id)?.nome)) || '?'
      return ms
        .map(
          (m) =>
            `- ${dateTimeInTimezone(m.criadoEm, wsDe(ctx).ajustes.fuso)} · ${quem(m.autorTipo, m.autorId)}: ${resumoMudanca(m)}${m.desfeitaEm ? ' (undone)' : ''}${m.motivo ? ` — ${m.motivo}` : ''}`,
        )
        .join('\n')
    },
  },
  {
    nome: 'criar_agente',
    grupo: 'gestao',
    nivel: 'escrever',
    categoria: 'gestao',
    descricao: `Creates an agent on the team. ${CAMPOS_TEXTO} Write clear instructions: role, what it does on its own, what it never does, how it answers.`,
    parametros: obj(
      {
        dados: { type: 'object', description: 'the agent fields; nome is required' },
        motivo: str('why this agent (goes to the history)'),
      },
      ['dados', 'motivo'],
    ),
    risco: () => 'high',
    titulo: (a) => `Create the agent ${txt((a.dados as Record<string, unknown> | undefined)?.nome)}`,
    async executa(ctx, a) {
      return aplica(ctx, itemDe(ctx, { tipo: 'criar_agente', dados: a.dados }), txt(a.motivo))
    },
  },
  {
    nome: 'alterar_agente',
    grupo: 'gestao',
    nivel: 'escrever',
    categoria: 'gestao',
    descricao: `Changes the configuration of an agent (it can be yourself). ${CAMPOS_TEXTO} Read first with ver_agente: instructions go whole, not only the new snippet.`,
    parametros: obj(
      {
        agente: str('agent name'),
        mudancas: { type: 'object', description: 'only the fields that change' },
        motivo: str('why (goes to the history)'),
      },
      ['agente', 'mudancas', 'motivo'],
    ),
    risco: () => 'high',
    titulo: (a) =>
      `Change ${Object.keys((a.mudancas as object) ?? {})
        .map((k) => FIELD_NAME[k] ?? k)
        .join(', ')} of ${txt(a.agente)}`,
    async executa(ctx, a) {
      return aplica(
        ctx,
        itemDe(ctx, { tipo: 'alterar_agente', agente: a.agente, mudancas: a.mudancas }),
        txt(a.motivo),
      )
    },
  },
  {
    nome: 'alterar_ajustes',
    grupo: 'gestao',
    nivel: 'escrever',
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
    titulo: (a) =>
      `Change ${Object.keys((a.mudancas as object) ?? {})
        .map((k) => FIELD_NAME[k] ?? k)
        .join(', ')} of the workspace`,
    async executa(ctx, a) {
      return aplica(ctx, itemDe(ctx, { tipo: 'alterar_ajustes', mudancas: a.mudancas }), txt(a.motivo))
    },
  },
  {
    nome: 'agendar_rotina_para',
    grupo: 'gestao',
    nivel: 'escrever',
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
    titulo: (a) => `Routine "${txt(a.nome)}" for ${txt(a.agente)}`,
    async executa(ctx, a) {
      return aplica(
        ctx,
        itemDe(ctx, {
          tipo: 'criar_rotina',
          agente: a.agente,
          dados: { nome: a.nome, quando: a.quando, instrucao: a.instrucao },
        }),
        txt(a.motivo),
      )
    },
  },
  {
    nome: 'ver_acessos',
    grupo: 'gestao',
    nivel: 'ler',
    categoria: 'agentes',
    descricao:
      'Shows who can do what: people (role, team roles, sectors, what they see), team roles and their permissions, open invites, vault items (name, who uses it, expiry; never the value), connected apps and machines.',
    parametros: obj({}),
    risco: () => 'low',
    titulo: () => 'View people, roles and access',
    async executa(ctx) {
      const ws = wsDe(ctx)
      const cargos = ctx.db.teamRoles(ws.id)
      const setores = ctx.db.departments(ws.id)
      const agentes = ctx.db.agents(ws.id)
      const nomes = (ids: Id[], de: { id: Id; nome: string }[]) =>
        ids.map((id) => de.find((x) => x.id === id)?.nome ?? '?').join(', ') || 'none'
      const pessoas = ctx.db
        .members(ws.id)
        .map(
          (p) =>
            `- ${p.nome} <${p.email}>: ${p.cargo} · roles: ${nomes(p.cargos, cargos)} · sectors: ${nomes(p.setores, setores)} · sees: ${p.escopo ?? 'workspace default'}`,
        )
      const convites = ctx.db.invites(ws.id)
      const cofre = ctx.db.vault(ws.id)
      const apps = ctx.db.connections(ws.id)
      const maquinas = ctx.db.machines(ws.id)
      return [
        `People:\n${pessoas.join('\n')}`,
        convites.length ? `Open invites: ${convites.map((c) => `${c.email} (${c.cargo})`).join(', ')}` : '',
        cargos.length
          ? `Team roles:\n${cargos.map((c) => `- ${c.nome}: ${c.permissoes.join(', ') || 'no extra permission'}`).join('\n')}`
          : 'No team roles.',
        cofre.length
          ? `Vault (names only):\n${cofre.map((i) => `- ${i.nome} (${i.tipo}) · used by: ${i.agentes ? nomes(i.agentes, agentes) : 'all agents'}${i.expiraEm ? ` · expires ${dateInTimezone(i.expiraEm, wsDe(ctx).ajustes.fuso)}` : ''}`).join('\n')}`
          : 'Vault empty.',
        apps.length
          ? `Apps: ${apps.map((c) => `${c.nome} (${c.estado}, ${c.ferramentas.length} tools)`).join(', ')}`
          : 'No connected app.',
        maquinas.length
          ? `Machines: ${maquinas
              .map(
                (m) =>
                  `${m.nome} (${m.tipo}, ${m.estado}; used by: ${
                    agentes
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
  gerir(
    'gerir_pessoas',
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
      const tipo = acaoEm(a, {
        convidar: 'convidar_pessoa',
        alterar: 'alterar_pessoa',
        remover: 'remover_pessoa',
      })
      const { acao: _, motivo: __, email, pessoa, papel, ...resto } = a
      if (tipo === 'convidar_pessoa') return { tipo, dados: { email, cargo: papel } }
      return { tipo, pessoa, dados: { ...resto, ...(papel !== undefined ? { papel } : {}) } }
    },
    (a) =>
      txt(a.acao) === 'convidar'
        ? `Invite ${txt(a.email)}`
        : txt(a.acao) === 'remover'
          ? `Remove ${txt(a.pessoa)} from the team`
          : `Change the access of ${txt(a.pessoa)}`,
  ),
  gerir(
    'gerir_cargos',
    `Creates, changes or deletes a team role (Sales, Finance…): nome, cor, descricao and permissoes (ids; see ver_acessos). Nobody grants a permission they do not have.`,
    {
      acao: str('criar, alterar or apagar'),
      cargo: str('role name (alterar, apagar)'),
      dados: { type: 'object', description: '{nome, cor, descricao, permissoes: [...]}' },
    },
    (a) => ({
      tipo: acaoEm(a, { criar: 'criar_cargo', alterar: 'alterar_cargo', apagar: 'apagar_cargo' }),
      cargo: a.cargo,
      dados: a.dados ?? {},
    }),
    (a) =>
      `${txt(a.acao) === 'apagar' ? 'Delete' : txt(a.acao) === 'criar' ? 'Create' : 'Change'} the role ${txt(a.cargo) || txt((a.dados as Record<string, unknown>)?.nome)}`,
  ),
  gerir(
    'gerir_setores',
    'Creates, changes or deletes a sector: nome, cor, lider and substituto (name or e-mail of a person), modo_autonomia of the sector. Deleting leaves the agents without a sector (can be undone).',
    {
      acao: str('criar, alterar or apagar'),
      setor: str('sector name (alterar, apagar)'),
      dados: { type: 'object', description: '{nome, cor, lider, substituto, modo_autonomia}' },
    },
    (a) => ({
      tipo: acaoEm(a, { criar: 'criar_setor', alterar: 'alterar_setor', apagar: 'apagar_setor' }),
      setor: a.setor,
      dados: a.dados ?? {},
    }),
    (a) =>
      `${txt(a.acao) === 'apagar' ? 'Delete' : txt(a.acao) === 'criar' ? 'Create' : 'Change'} the sector ${txt(a.setor) || txt((a.dados as Record<string, unknown>)?.nome)}`,
  ),
  gerir(
    'gerir_canais',
    `Creates or changes a channel: nome, tema, who joins and who leaves (people by name or e-mail; agents with @, like @Lia). In a new channel, all people join, plus the agents you list. Can be undone.${SEM_VOLTA}`,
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
        tipo: acaoEm(a, { criar: 'criar_canal', alterar: 'alterar_canal', apagar: 'apagar_canal' }),
        ...resto,
      }
    },
    (a) =>
      txt(a.acao) === 'criar'
        ? `Create the channel #${nomeCanal(a.nome)}`
        : txt(a.acao) === 'apagar'
          ? `Delete the channel #${nomeCanal(a.canal)}`
          : `Change the channel #${nomeCanal(a.canal)}`,
  ),
  gerir(
    'gerir_cofre',
    `Changes a vault item without touching the secret: nome, descricao, agentes (names, or "todos") that can use it and validade (date, or null). The value, the login and the site only change through the screen.${SEM_VOLTA}`,
    {
      acao: str('alterar'),
      item: str('vault item name'),
      dados: { type: 'object', description: '{nome, descricao, agentes, validade}' },
    },
    (a) => ({
      tipo: acaoEm(a, { alterar: 'alterar_cofre', apagar: 'apagar_cofre' }),
      item: a.item,
      dados: a.dados ?? {},
    }),
    (a) => `Change ${txt(a.item)} in the vault`,
  ),
  gerir(
    'gerir_apps',
    `Renames, turns on or turns off a connected app. Address and token only through the screen.${SEM_VOLTA}`,
    {
      acao: str('renomear, ligar or desligar'),
      app: str('app name'),
      nome: str('renomear: the new name'),
    },
    (a) => {
      const t = acaoEm(a, { renomear: 'r', ligar: 'l', desligar: 'd', apagar: 'x' })
      if (t === 'x') return { tipo: 'apagar_conexao', app: a.app }
      return {
        tipo: 'alterar_conexao',
        app: a.app,
        dados: t === 'r' ? { nome: a.nome } : { ligada: t === 'l' },
      }
    },
    (a) => `${txt(a.acao).replace(/^./, (x) => x.toUpperCase())} the app ${txt(a.app)}`,
  ),
  gerir(
    'gerir_maquinas',
    `Renames a machine. To put an agent on a machine, use alterar_agente with maquina.${SEM_VOLTA}`,
    { acao: str('renomear'), maquina: str('machine name'), nome: str('the new name') },
    (a) => {
      const t = acaoEm(a, { renomear: 'alterar_maquina', apagar: 'apagar_maquina' })
      return { tipo: t, maquina: a.maquina, dados: { nome: a.nome } }
    },
    (a) => `Rename the machine ${txt(a.maquina)}`,
  ),
  {
    nome: 'propor_time',
    grupo: 'gestao',
    nivel: 'escrever',
    categoria: 'tarefas',
    descricao: `Assembles a ready-made team in a single proposal (sector and agents with name, role, instructions and access), for a person to apply or decline. Templates: ${MODELOS_TIME.map((m) => `${m.id} (${m.membros.map((x) => `${x.nome}, ${x.funcao}`).join('; ')})`).join(' | ')}. Whoever already exists is left out. For a different team, use propor_mudancas.`,
    parametros: obj(
      {
        modelo: str(`one of: ${MODELOS_TIME.map((m) => m.id).join(', ')}`),
        setor: str('sector name (optional; the default is the template one)'),
      },
      ['modelo'],
    ),
    risco: () => 'low',
    titulo: (a) => `Propose the team for ${txt(a.modelo)}`,
    async executa(ctx, a) {
      const m = MODELOS_TIME.find((x) => igual(x.id, txt(a.modelo)))
      if (!m) throw new Error(`modelo: one of ${MODELOS_TIME.map((x) => x.id).join(', ')}`)
      const ws = wsDe(ctx)
      const setor = txt(a.setor).trim().slice(0, 40) || m.setor.nome
      const itens = itensDoModelo(
        m,
        {
          setor: (n) => ctx.db.departments(ws.id).some((s) => igual(s.nome, n)),
          agente: (n) => Boolean(ctx.db.agentByName(ws.id, n)),
        },
        setor,
      )
      if (!itens.length) throw new Error('that team already exists in full')
      for (const [i, item] of itens.entries()) {
        try {
          confereDados(ctx.db, ws, item)
        } catch (erro) {
          throw new Error(`item ${i + 1}: ${(erro as Error).message}`)
        }
      }
      return propoe(ctx, m.titulo, m.porque, itens)
    },
  },
  {
    nome: 'propor_mudancas',
    grupo: 'gestao',
    nivel: 'escrever',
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
    titulo: (a) => `Propose: ${txt(a.titulo)}`,
    async executa(ctx, a) {
      const brutos = Array.isArray(a.itens) ? (a.itens as Record<string, unknown>[]) : []
      if (!brutos.length) throw new Error('send at least one item')
      if (brutos.length > 30) throw new Error('at most 30 items per proposal')
      const ws = wsDe(ctx)
      const itens = brutos.map((b, i) => {
        try {
          const item = itemDe(ctx, b)
          confereDados(ctx.db, ws, item)
          return item
        } catch (erro) {
          throw new Error(`item ${i + 1}: ${(erro as Error).message}`)
        }
      })
      return propoe(ctx, txt(a.titulo), txt(a.porque), itens)
    },
  },
  {
    nome: 'mandar_fazer',
    grupo: 'gestao',
    nivel: 'escrever',
    categoria: 'agentes',
    descricao:
      'Sends work to one or more agents without waiting for the answer: it becomes a task on the board, assigned and already started. To wait for the result and carry on from here, use chamar_agente.',
    parametros: obj(
      {
        agentes: { type: 'array', items: { type: 'string' }, description: 'agent names' },
        titulo: str('short task title'),
        pedido: str('what to do, with the context and the expected result'),
      },
      ['agentes', 'titulo', 'pedido'],
    ),
    risco: () => 'low',
    titulo: (a) => `Send "${txt(a.titulo)}" to ${(Array.isArray(a.agentes) ? a.agentes : []).join(', ')}`,
    async executa(ctx, a) {
      const nomes = (Array.isArray(a.agentes) ? a.agentes : []).map(txt).filter(Boolean).slice(0, 20)
      if (!nomes.length) throw new Error('say which agents')
      if (!ctx.recebe) throw new Error('cannot send work from here')
      const feitos: string[] = []
      for (const nome of nomes) {
        const alvo = achaAgente(ctx, nome)
        if (alvo.pausado) {
          feitos.push(`${alvo.nome} is paused (not sent)`)
          continue
        }
        const pessoa = emNomeDe(ctx)
        const conversaId = pessoa && ctx.direta ? ctx.direta(pessoa, alvo) : null
        const t = ctx.db.createTask({
          workspaceId: ctx.agente.workspaceId,
          titulo: txt(a.titulo).slice(0, 200),
          descricao: `${txt(a.pedido)}\n\nRequested by ${ctx.agente.nome}.`,
          agenteId: alvo.id,
          conversaId,
        })
        const x = ctx.db.updateTask(t.id, { estado: 'doing' })
        if (x) ctx.avisa({ tipo: 'tarefa', tarefa: x })
        ctx.recebe({
          workspaceId: ctx.agente.workspaceId,
          agenteId: alvo.id,
          tipo: 'task',
          chave: `tarefa:${t.id}`,
          tarefaId: t.id,
          conversaId,
          pessoaId: emNomeDe(ctx),
          texto: `Task #${t.numero}: ${t.titulo}\n\n${txt(a.pedido)}\n\n(Requested by ${ctx.agente.nome}.)`,
          titulo: t.titulo,
        })
        feitos.push(`#${t.numero} for ${alvo.nome}`)
      }
      return `Sent: ${feitos.join('; ')}. Follow it on the task board.`
    },
  },
]
