import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Db } from '@broto/db'
import { clearVaultData } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { Engine } from './engine'
import type { Call, Provider, RequestRecord, ResponseRecord } from './history'
import { applyItem } from './management/apply'
import { checkItem, type ManagementHooks } from './management/check'
import { undo } from './management/undo'
import { available } from './tools'

const folders: string[] = []
afterEach(() => {
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

function script(
  responses: ((p: RequestRecord) => ResponseRecord)[],
): Provider & { pedidos: RequestRecord[] } {
  const requests: RequestRecord[] = []
  return {
    pedidos: requests,
    async responde(p) {
      requests.push({ ...p, turnos: structuredClone(p.turnos) })
      const r = responses[Math.min(requests.length - 1, responses.length - 1)]
      return r ? r(p) : { texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }
    },
  }
}
const speech = (text: string) => () => ({ texto: text, chamadas: [], uso: { entrada: 1, saida: 1 } })
const call = (name: string, args: Record<string, unknown>) => (): ResponseRecord => ({
  texto: '',
  chamadas: [{ id: `c${Math.random().toString(36).slice(2, 7)}`, nome: name, argumentos: args } as Call],
  uso: { entrada: 1, saida: 1 },
})

function scene(provider: Provider) {
  const dataDir = temporaryFolder('broto-gestao-')
  folders.push(dataDir)
  const db = new Db()
  const owner = db.createPerson('rita@a.com', 'Rita', 'x')
  const w = db.createWorkspace('Time', owner.id)
  const engine = new Engine({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: () => provider,
    juntaMs: 0,
  })
  const fresh = (name: string) =>
    db.createAgent(w.id, {
      nome: name,
      funcao: '',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      responsavelId: owner.id,
    })
  const seiva = fresh('Seiva')
  const teo = fresh('Teo')
  db.updateWorkspace(w.id, { ajustes: { principalId: seiva.id } })
  const conversation = engine.direct(w.id, owner.id, seiva)
  const request = (text: string, personId = owner.id) => {
    const e = db.createRun({
      workspaceId: w.id,
      agenteId: seiva.id,
      conversaId: conversation.id,
      pessoaId: personId,
      pedido: text,
    })
    engine.enqueue(e)
    return e
  }
  return { db, w, dona: owner, seiva, teo, motor: engine, conversa: conversation, pede: request }
}

describe('right hand', () => {
  test('only the main agent has the management tools (without ticking anything)', async () => {
    const provider = script([speech('ok')])
    const { teo, pede, motor } = scene(provider)
    pede('oi')
    await motor.idle()
    const names = provider.pedidos[0]?.ferramentas.map((f) => f.nome) ?? []
    expect(names).toContain('alterar_agente')
    expect(names).toContain('propor_mudancas')
    expect(provider.pedidos[0]?.sistema).toContain('right hand')
    expect(available(teo.acessos).some((f) => f.grupo === 'gestao')).toBe(false)
  })

  test('effort changed by an agent, once approved, is stored in English', async () => {
    for (const [asked, stored] of [
      ['low', 'low'],
      ['high', 'high'],
      ['alto', 'high'],
      ['baixo', 'low'],
      ['medio', 'medium'],
    ]) {
      const provider = script([
        call('alterar_agente', { agente: 'Teo', mudancas: { esforco: asked }, motivo: 'x' }),
        speech('pronto'),
      ])
      const { db, w, dona, teo, pede, motor } = scene(provider)
      db.updateAgent(teo.id, { esforco: stored === 'medium' ? 'low' : 'medium' })
      pede('ajuste o esforço do Teo')
      await motor.idle()
      motor.decide(db.approvals(w.id, 'pending')[0]?.id as string, 'approved', dona.id)
      await motor.idle()
      expect(db.agent(teo.id)?.esforco).toBe(stored as 'low')
      const tool = provider.pedidos[0]?.ferramentas.find((f) => f.nome === 'alterar_agente')
      expect(tool?.descricao).toContain('esforco (low, medium, high)')
    }
  })

  test('an update with former group names applies to the renamed groups', async () => {
    const provider = script([
      call('alterar_agente', {
        agente: 'Teo',
        mudancas: { acessos: { arquivos: 'none', comandos: 'none' } },
        motivo: 'x',
      }),
      speech('pronto'),
    ])
    const { db, w, dona, teo, pede, motor } = scene(provider)
    db.updateAgent(teo.id, { acessos: { ...teo.acessos, files: 'write', commands: 'write' } })
    pede('tire os arquivos e o terminal do Teo')
    await motor.idle()
    motor.decide(db.approvals(w.id, 'pending')[0]?.id as string, 'approved', dona.id)
    await motor.idle()
    expect(db.agent(teo.id)?.acessos).toMatchObject({ files: 'none', commands: 'none' })
  })

  test('by default, changing another agent asks for ok; approved, it applies and enters the history', async () => {
    const provider = script([
      call('alterar_agente', {
        agente: 'Teo',
        mudancas: { modelo: 'claude-sonnet-5-5', provedor: 'anthropic' },
        motivo: 'mais capaz',
      }),
      speech('pronto'),
    ])
    const { db, w, dona, teo, pede, motor } = scene(provider)
    const e = pede('troque o modelo do Teo para o Sonnet')
    await motor.idle()
    const [app] = db.approvals(w.id, 'pending')
    expect(app?.motivo).toContain('Gestão do time')
    expect(db.agent(teo.id)?.modelo).toBe('demo')
    motor.decide(app?.id as string, 'approved', dona.id)
    await motor.idle()
    expect(db.getRun(e.id)?.estado).toBe('ready')
    expect(db.agent(teo.id)?.modelo).toBe('claude-sonnet-5-5')
    const [m] = db.changes(w.id)
    expect(m).toMatchObject({ alvoId: teo.id, autorTipo: 'agent', emNomeDe: dona.id, motivo: 'mais capaz' })
    expect(m?.antes).toEqual({ modelo: 'demo', provedor: 'demo' })
    // o cartão da mudança vai na resposta, com o id para desfazer
    const parts = db.messages(db.getRun(e.id)?.conversaId as string).flatMap((x) => x.partes)
    expect(parts.some((p) => p.tipo === 'change' && p.mudancaId === m?.id)).toBe(true)
    // desfazer volta o valor de antes e também entra no histórico
    undo(db, m?.id as string, dona.id, () => {})
    expect(db.agent(teo.id)?.modelo).toBe('demo')
    expect(db.change(m?.id as string)?.desfeitaEm).not.toBeNull()
    expect(db.changes(w.id)[0]?.acao).toBe('desfazer')
  })

  test("never goes beyond what the person can do: a member without permission does not change another person's agent", async () => {
    const provider = script([
      call('alterar_agente', { agente: 'Teo', mudancas: { pausado: true }, motivo: 'x' }),
      speech('it did not work'),
    ])
    const { db, w, teo, pede, motor } = scene(provider)
    const caio = db.createPerson('caio@a.com', 'Caio', 'x')
    db.addMember(w.id, caio.id, 'member')
    const current = db.workspace(w.id)?.ajustes.autonomia
    if (current)
      db.updateWorkspace(w.id, { ajustes: { autonomia: { ...current, modo: 'autonomo', regras: [] } } })
    pede('pause o Teo', caio.id)
    await motor.idle()
    expect(db.agent(teo.id)?.pausado).toBe(false)
    expect(JSON.stringify(provider.pedidos[1]?.turnos.at(-1))).toContain('does not have permission')
    expect(db.changes(w.id)).toHaveLength(0)
  })

  test('propose gathers several changes without applying anything; creating an agent and a routine validate names and cron', async () => {
    const provider = script([
      call('propor_mudancas', {
        titulo: 'Time de vendas',
        porque: 'Nobody handles proposals today.',
        itens: [
          {
            tipo: 'criar_agente',
            dados: { nome: 'Max', funcao: 'Vendas', instrucoes: 'Prepare propostas.' },
          },
          { tipo: 'alterar_agente', agente: 'Teo', dados: { funcao: 'Dev e suporte' } },
          {
            tipo: 'criar_rotina',
            agente: 'Teo',
            dados: { nome: 'Bom dia', quando: '0 9 * * 1-5', instrucao: 'resuma' },
          },
        ],
      }),
      call('propor_mudancas', {
        titulo: 'x',
        porque: 'y',
        itens: [
          { tipo: 'criar_rotina', agente: 'Teo', dados: { nome: 'a', quando: 'toda hora', instrucao: 'b' } },
        ],
      }),
      speech('ok'),
    ])
    const { db, w, teo, pede, motor } = scene(provider)
    pede('organize o time')
    await motor.idle()
    const [p] = db.proposals(w.id, 'open')
    expect(p?.itens).toHaveLength(3)
    expect(p?.itens[1]).toMatchObject({ tipo: 'alterar_agente', agenteId: teo.id })
    expect(db.agentByName(w.id, 'Max')).toBeNull()
    expect(db.changes(w.id)).toHaveLength(0)
    // a segunda proposta tinha um cron inválido: nada foi criado e o erro voltou ao agente
    expect(db.proposals(w.id)).toHaveLength(1)
  })

  test('a local-only agent does not switch to the cloud through management', () => {
    const { db, w, dona } = scene(script([speech('ok')]))
    const ws = db.workspace(w.id) as NonNullable<ReturnType<typeof db.workspace>>
    const a = db.createAgent(w.id, {
      nome: 'Loc',
      funcao: '',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'ollama',
      modelo: 'llama3',
    })
    db.updateAgent(a.id, { somenteLocal: true })
    const author = { tipo: 'person' as const, id: dona.id, emNomeDe: dona.id }
    expect(() =>
      applyItem(
        db,
        ws,
        { tipo: 'alterar_agente', agenteId: a.id, dados: { provedor: 'anthropic' } },
        author,
        () => {},
      ),
    ).toThrow('local-only')
    expect(db.agent(a.id)?.provedor).toBe('ollama')
  })

  test('propor_time builds department and agents in a single proposal; applying puts each in the new department', async () => {
    const provider = script([call('propor_time', { modelo: 'marketing' }), speech('ok')])
    const { db, w, dona, pede, motor } = scene(provider)
    pede('monte um time de marketing')
    await motor.idle()
    const [p] = db.proposals(w.id, 'open')
    expect(p?.itens.map((i) => i.tipo)).toEqual(['criar_setor', 'criar_agente', 'criar_agente'])
    // nada muda antes de aplicar
    expect(db.agentByName(w.id, 'Max')).toBeNull()
    expect(db.departments(w.id)).toHaveLength(0)
    const ws = db.workspace(w.id) as NonNullable<ReturnType<typeof db.workspace>>
    for (const item of p?.itens ?? [])
      applyItem(db, ws, item, { tipo: 'person', id: dona.id, emNomeDe: dona.id }, () => {})
    const department = db.departments(w.id).find((s) => s.nome === 'Marketing')
    expect(department).toBeTruthy()
    expect(db.agentByName(w.id, 'Max')?.setorId).toBe(department?.id)
    expect(db.agentByName(w.id, 'Rui')?.setorId).toBe(department?.id)
  })

  test('propor_time leaves out who already exists and refuses an unknown model', async () => {
    const provider = script([
      call('propor_time', { modelo: 'circo' }),
      call('propor_time', { modelo: 'desenvolvimento' }),
      speech('ok'),
    ])
    const { db, w, pede, motor } = scene(provider)
    db.createAgent(w.id, {
      nome: 'Paula',
      funcao: 'PM',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
    })
    pede('monte um time')
    await motor.idle()
    expect(JSON.stringify(provider.pedidos[1]?.turnos.at(-1))).toContain('modelo: one of')
    const [p] = db.proposals(w.id, 'open')
    const names = p?.itens.map((i) => (i.tipo === 'criar_agente' ? i.dados.nome : i.tipo))
    expect(names).toEqual(['criar_setor', 'Bia'])
  })

  test("mandar_fazer creates the task already started in the other agent's inbox", async () => {
    const provider = script([
      call('mandar_fazer', { agentes: ['Teo'], titulo: 'Revisar PR', pedido: 'olhe o PR 12' }),
      speech('mandei'),
    ])
    const { db, w, teo, pede, motor } = scene(provider)
    pede('peça ao Teo para revisar o PR 12')
    await motor.idle()
    const [t] = db.tasks(w.id)
    expect(t).toMatchObject({ titulo: 'Revisar PR', agenteId: teo.id })
    expect(db.runs(w.id).some((x) => x.agenteId === teo.id && x.tarefaId === t?.id)).toBe(true)
  })
})

describe('right hand: people, roles, departments, vault, apps and machines', () => {
  const person = (id: string) => ({ tipo: 'person' as const, id, emNomeDe: id })

  test('nobody gives what they do not have, and the owner role does not pass through management', () => {
    const { db, w, dona } = scene(script([]))
    const ws = db.workspace(w.id) as NonNullable<ReturnType<typeof db.workspace>>
    const rh = db.createTeamRole(w.id, {
      nome: 'RH',
      cor: 'bleu',
      descricao: '',
      permissoes: ['pessoas.gerenciar', 'cargos.gerenciar'],
    })
    const caio = db.createPerson('caio@a.com', 'Caio', 'x')
    db.addMember(w.id, caio.id, 'member')
    db.changeMemberRoles(w.id, caio.id, [rh.id])
    const create = (permissions: string[]) =>
      checkItem(
        db,
        ws,
        { tipo: 'criar_cargo', dados: { nome: 'Novo', permissoes: permissions } as never },
        caio.id,
      )
    expect(() => create(['custos.ver'])).toThrow('cannot grant')
    expect(() => create(['pessoas.gerenciar'])).not.toThrow()
    // dar a alguém um cargo com mais do que eu tenho também não
    const fin = db.createTeamRole(w.id, {
      nome: 'Fin',
      cor: 'bleu',
      descricao: '',
      permissoes: ['custos.ver'],
    })
    const ana = db.createPerson('ana@a.com', 'Ana', 'x')
    db.addMember(w.id, ana.id, 'member')
    const change = (data: Record<string, unknown>) =>
      checkItem(db, ws, { tipo: 'alterar_pessoa', pessoaId: ana.id, alvo: 'Ana', dados: data }, caio.id)
    expect(() => change({ cargos: [fin.id] })).toThrow('cannot grant')
    expect(() => change({ cargos: [rh.id] })).not.toThrow()
    expect(() => change({ cargo: 'admin' })).toThrow('only an owner')
    // nem a dona tira um dono (nem a si mesma) por aqui
    const remove = (id: string, who: string) =>
      checkItem(db, ws, { tipo: 'remover_pessoa', pessoaId: id, alvo: '?' }, who)
    expect(() => remove(dona.id, dona.id)).toThrow('screen')
    expect(() => remove(ana.id, caio.id)).not.toThrow()
  })

  test('deleting a role and a department and undoing returns both to whoever had them', () => {
    const { db, w, dona, teo } = scene(script([]))
    const ws = db.workspace(w.id) as NonNullable<ReturnType<typeof db.workspace>>
    const ct = db.createTeamRole(w.id, {
      nome: 'Vendas',
      cor: 'bleu',
      descricao: '',
      permissoes: ['custos.ver'],
    })
    const st = db.createDepartment(w.id, { nome: 'Comercial', cor: 'ouro', responsavelId: dona.id })
    const ana = db.createPerson('ana@a.com', 'Ana', 'x')
    db.addMember(w.id, ana.id, 'member')
    db.changeMemberRoles(w.id, ana.id, [ct.id])
    db.updateAgent(teo.id, { setorId: st.id })
    const m1 = applyItem(
      db,
      ws,
      { tipo: 'apagar_cargo', cargoId: ct.id, alvo: ct.nome },
      person(dona.id),
      () => {},
    )
    const m2 = applyItem(
      db,
      ws,
      { tipo: 'apagar_setor', setorId: st.id, alvo: st.nome },
      person(dona.id),
      () => {},
    )
    expect(db.teamRoles(w.id)).toHaveLength(0)
    expect(db.agent(teo.id)?.setorId).toBeNull()
    expect(db.member(w.id, ana.id)?.cargos).toEqual([])
    undo(db, m1.id, dona.id, () => {})
    undo(db, m2.id, dona.id, () => {})
    const [newRole] = db.teamRoles(w.id)
    expect(newRole).toMatchObject({ nome: 'Vendas', permissoes: ['custos.ver'] })
    expect(db.member(w.id, ana.id)?.cargos).toEqual([newRole?.id as string])
    const [newDepartment] = db.departments(w.id)
    expect(newDepartment?.nome).toBe('Comercial')
    expect(db.agent(teo.id)?.setorId).toBe(newDepartment?.id)
  })

  test('removing someone from the team and undoing restores role, roles, departments and what they see', () => {
    const { db, w, dona } = scene(script([]))
    const ws = db.workspace(w.id) as NonNullable<ReturnType<typeof db.workspace>>
    const ct = db.createTeamRole(w.id, { nome: 'Vendas', cor: 'bleu', descricao: '', permissoes: [] })
    const st = db.createDepartment(w.id, { nome: 'Comercial', cor: 'ouro' })
    const ana = db.createPerson('ana@a.com', 'Ana', 'x')
    db.addMember(w.id, ana.id, 'admin')
    db.changeMemberRoles(w.id, ana.id, [ct.id])
    db.changeMemberView(w.id, ana.id, { setores: [st.id], escopo: 'setores' })
    const m = applyItem(
      db,
      ws,
      { tipo: 'remover_pessoa', pessoaId: ana.id, alvo: 'Ana' },
      person(dona.id),
      () => {},
    )
    expect(db.member(w.id, ana.id)).toBeNull()
    expect(m.acao).toBe('apagar')
    undo(db, m.id, dona.id, () => {})
    expect(db.member(w.id, ana.id)).toMatchObject({
      cargo: 'admin',
      cargos: [ct.id],
      setores: [st.id],
      escopo: 'setores',
    })
  })

  test('invite sends the email through the hook and undoing cancels the invite', () => {
    const { db, w, dona } = scene(script([]))
    const ws = db.workspace(w.id) as NonNullable<ReturnType<typeof db.workspace>>
    const sent: string[] = []
    const hooks: ManagementHooks = { convidou: (c) => sent.push(c.email) }
    const item = { tipo: 'convidar_pessoa' as const, dados: { email: 'bia@a.com', cargo: 'member' as const } }
    checkItem(db, ws, item, dona.id)
    const m = applyItem(db, ws, item, person(dona.id), () => {}, hooks)
    expect(sent).toEqual(['bia@a.com'])
    expect(db.invites(w.id)).toHaveLength(1)
    undo(db, m.id, dona.id, () => {})
    expect(db.invites(w.id)).toHaveLength(0)
  })

  test('vault: the secret never passes; whoever uses it changes and returns; deleting does not return', () => {
    const { db, w, dona, teo } = scene(script([]))
    const ws = db.workspace(w.id) as NonNullable<ReturnType<typeof db.workspace>>
    expect(() => clearVaultData({ valor: 'abc' })).toThrow('can only be changed on screen')
    const it = db.createVaultItem(
      {
        workspaceId: w.id,
        tipo: 'chave',
        nome: 'GITHUB_TOKEN',
        site: '',
        usuario: '',
        descricao: '',
        agentes: null,
        criadoPor: dona.id,
      },
      'cifrado',
    )
    const m = applyItem(
      db,
      ws,
      { tipo: 'alterar_cofre', itemId: it.id, alvo: it.nome, dados: { agentes: [teo.id] } },
      person(dona.id),
      () => {},
    )
    expect(db.vaultItem(it.id)?.agentes).toEqual([teo.id])
    undo(db, m.id, dona.id, () => {})
    expect(db.vaultItem(it.id)?.agentes).toBeNull()
    const app = applyItem(
      db,
      ws,
      { tipo: 'apagar_cofre', itemId: it.id, alvo: it.nome },
      person(dona.id),
      () => {},
    )
    expect(db.vaultItem(it.id)).toBeNull()
    expect(() => undo(db, app.id, dona.id, () => {})).toThrow('does not come back')
  })

  test('through the agent: creates a role directly; deleting an app with no way back only goes by proposal', async () => {
    const provider = script([
      call('gerir_cargos', {
        acao: 'criar',
        dados: { nome: 'Financeiro', permissoes: ['custos.ver'] },
        motivo: 'pediu',
      }),
      call('gerir_apps', { acao: 'apagar', app: 'GitHub', motivo: 'not used' }),
      call('propor_mudancas', {
        titulo: 'Limpar apps',
        porque: 'nobody uses it',
        itens: [{ tipo: 'apagar_conexao', app: 'GitHub' }],
      }),
      call('gerir_apps', { acao: 'desligar', app: 'GitHub', motivo: 'pausa' }),
      speech('ok'),
    ])
    const { db, w, pede, motor } = scene(provider)
    const cx = db.createConnection({
      workspaceId: w.id,
      app: 'github',
      nome: 'GitHub',
      slug: 'github',
      transporte: 'http',
      url: 'https://x',
      args: [],
      autenticacao: 'none',
    })
    const current = db.workspace(w.id)?.ajustes.autonomia
    if (current)
      db.updateWorkspace(w.id, { ajustes: { autonomia: { ...current, modo: 'autonomo', regras: [] } } })
    pede('organize os acessos')
    await motor.idle()
    expect(db.teamRoles(w.id).map((c) => c.nome)).toEqual(['Financeiro'])
    expect(JSON.stringify(provider.pedidos[2]?.turnos.at(-1))).toContain('propor_mudancas')
    const [p] = db.proposals(w.id, 'open')
    expect(p?.itens[0]).toMatchObject({ tipo: 'apagar_conexao', conexaoId: cx.id, alvo: 'GitHub' })
    expect(db.connection(cx.id)?.estado).toBe('disconnected')
    const types = db.changes(w.id).map((m) => m.alvoTipo)
    expect(types).toEqual(['conexao', 'cargo'])
  })
})

describe('right hand: channels', () => {
  test('creating a channel goes through autonomy, everyone plus the agents join, and it undoes', async () => {
    const provider = script([
      call('gerir_canais', {
        acao: 'criar',
        nome: '#Vendas Time',
        tema: 'Propostas e clientes',
        entram: ['@Teo'],
        motivo: 'time de vendas precisa de um lugar',
      }),
      speech('criei'),
    ])
    const { db, w, dona, teo, pede, motor } = scene(provider)
    pede('crie um canal para vendas')
    await motor.idle()
    // gestão do time pede ok no padrão: nada criado antes de aprovar
    const [app] = db.approvals(w.id, 'pending')
    expect(app?.motivo).toContain('Gestão do time')
    expect(db.channels(w.id).some((c) => c.nome === 'vendas-time')).toBe(false)
    motor.decide(app?.id as string, 'approved', dona.id)
    await motor.idle()
    const channel = db.channels(w.id).find((c) => c.nome === 'vendas-time')
    expect(channel?.descricao).toBe('Propostas e clientes')
    const members = db.participants(channel?.id as string)
    expect(members).toContainEqual({ tipo: 'person', id: dona.id })
    expect(members).toContainEqual({ tipo: 'agent', id: teo.id })
    const [m] = db.changes(w.id)
    expect(m).toMatchObject({ alvoTipo: 'canal', acao: 'criar', alvoNome: 'vendas-time' })
    expect(m?.depois.entram).toContain('@Teo')
    undo(db, m?.id as string, dona.id, () => {})
    expect(db.conversation(channel?.id as string)).toBeNull()
  })

  test('alterar canal muda nome, tema e membros e desfazer volta tudo', () => {
    const { db, w, dona, teo } = scene(script([]))
    const ws = db.workspace(w.id) as NonNullable<ReturnType<typeof db.workspace>>
    const c = db.createConversation(w.id, 'channel', 'geral', [{ tipo: 'person', id: dona.id }], {
      descricao: 'Tudo',
    })
    const author = { tipo: 'person' as const, id: dona.id, emNomeDe: dona.id }
    const item = {
      tipo: 'alterar_canal' as const,
      conversaId: c.id,
      alvo: 'geral',
      dados: { nome: 'avisos', descricao: 'Only notices', entram: [{ tipo: 'agent' as const, id: teo.id }] },
    }
    checkItem(db, ws, item, dona.id)
    const m = applyItem(db, ws, item, author, () => {})
    expect(db.conversation(c.id)).toMatchObject({ nome: 'avisos', descricao: 'Only notices' })
    expect(db.participants(c.id)).toContainEqual({ tipo: 'agent', id: teo.id })
    expect(m.antes).toMatchObject({ nome: 'geral', descricao: 'Tudo' })
    undo(db, m.id, dona.id, () => {})
    expect(db.conversation(c.id)).toMatchObject({ nome: 'geral', descricao: 'Tudo' })
    expect(db.participants(c.id)).not.toContainEqual({ tipo: 'agent', id: teo.id })
  })

  describe('data stored before the values became English', () => {
    const rewrite = (db: Db, table: string, column: string, id: string, value: unknown) =>
      db.sql.query(`UPDATE ${table} SET ${column} = ? WHERE id = ?`).run(JSON.stringify(value), id)

    const register = (db: Db, workspaceId: string, targetType: 'pessoa' | 'agente', targetId: string) =>
      db.registerChange({
        workspaceId,
        alvoTipo: targetType,
        alvoId: targetId,
        alvoNome: 'x',
        acao: 'alterar',
        autorTipo: 'person',
        autorId: null,
        emNomeDe: null,
        execucaoId: null,
        propostaId: null,
        motivo: '',
        antes: {},
        depois: {},
      })

    test('undoing a role change gives the owner role back', () => {
      const { db, w, dona } = scene(script([]))
      const caio = db.createPerson('caio@a.com', 'Caio', 'x')
      db.addMember(w.id, caio.id, 'member')
      const m = register(db, w.id, 'pessoa', caio.id)
      rewrite(db, 'changes', 'before_data', m.id, { cargo: 'dono' })
      rewrite(db, 'changes', 'after_data', m.id, { cargo: 'membro' })
      undo(db, m.id, dona.id, () => {})
      expect(db.role(w.id, caio.id)).toBe('owner')
    })

    test('undoing the removal of a person brings back the role', () => {
      const { db, w, dona } = scene(script([]))
      const caio = db.createPerson('caio@a.com', 'Caio', 'x')
      const m = db.registerChange({ ...register(db, w.id, 'pessoa', caio.id), acao: 'apagar' })
      rewrite(db, 'changes', 'before_data', m.id, { cargo: 'membro', cargos: [], setores: [] })
      undo(db, m.id, dona.id, () => {})
      expect(db.role(w.id, caio.id)).toBe('member')
    })

    test('undoing an effort and model change restores values the engine knows', () => {
      const { db, w, dona, teo } = scene(script([]))
      const m = register(db, w.id, 'agente', teo.id)
      rewrite(db, 'changes', 'before_data', m.id, { esforco: 'alto', modelo: 'padrão' })
      rewrite(db, 'changes', 'after_data', m.id, { esforco: 'baixo', modelo: 'x' })
      undo(db, m.id, dona.id, () => {})
      const stored = db.sql.query('SELECT effort, model FROM agents WHERE id = ?').get(teo.id)
      expect(stored).toEqual({ effort: 'high', model: 'default' })
    })

    test('applying an open channel proposal adds the person and the agent as members', () => {
      const { db, w, dona, seiva, teo } = scene(script([]))
      const caio = db.createPerson('caio@a.com', 'Caio', 'x')
      db.addMember(w.id, caio.id, 'member')
      const c = db.createConversation(w.id, 'channel', 'geral', [{ tipo: 'person', id: dona.id }])
      const p = db.createProposal({
        workspaceId: w.id,
        agenteId: seiva.id,
        execucaoId: null,
        conversaId: null,
        titulo: 't',
        porque: 'p',
        itens: [],
      })
      rewrite(db, 'proposals', 'items', p.id, [
        {
          tipo: 'alterar_canal',
          conversaId: c.id,
          alvo: 'geral',
          dados: {
            entram: [
              { tipo: 'pessoa', id: caio.id },
              { tipo: 'agente', id: teo.id },
            ],
          },
        },
      ])
      const ws = db.workspace(w.id) as NonNullable<ReturnType<typeof db.workspace>>
      const author = { tipo: 'person' as const, id: dona.id, emNomeDe: dona.id }
      for (const item of db.proposal(p.id)?.itens ?? []) {
        checkItem(db, ws, item, dona.id)
        applyItem(db, ws, item, author, () => {})
      }
      expect(db.participants(c.id)).toContainEqual({ tipo: 'person', id: caio.id })
      expect(db.participants(c.id)).toContainEqual({ tipo: 'agent', id: teo.id })
    })

    test('a proposal that changes role or effort is read with the current values', () => {
      const { db, w, dona, seiva, teo } = scene(script([]))
      const p = db.createProposal({
        workspaceId: w.id,
        agenteId: seiva.id,
        execucaoId: null,
        conversaId: null,
        titulo: 't',
        porque: 'p',
        itens: [],
      })
      rewrite(db, 'proposals', 'items', p.id, [
        { tipo: 'alterar_pessoa', pessoaId: dona.id, alvo: 'Rita', dados: { cargo: 'membro' } },
        { tipo: 'convidar_pessoa', dados: { email: 'a@b.com', cargo: 'membro' } },
        { tipo: 'alterar_agente', agenteId: teo.id, dados: { esforco: 'medio', modelo: 'padrão' } },
        { tipo: 'criar_rotina', agenteId: teo.id, dados: { nome: 'a', quando: 'uma vez', instrucao: 'b' } },
      ])
      expect(db.proposals(w.id, 'open')[0]?.itens.map((i) => ('dados' in i ? i.dados : null))).toEqual([
        { cargo: 'member' },
        { email: 'a@b.com', cargo: 'member' },
        { esforco: 'medium', modelo: 'default' },
        { nome: 'a', quando: 'once', instrucao: 'b' },
      ])
    })
  })

  test('a repeated name and someone without channel permission are blocked', () => {
    const { db, w, dona } = scene(script([]))
    const ws = db.workspace(w.id) as NonNullable<ReturnType<typeof db.workspace>>
    db.createConversation(w.id, 'channel', 'geral', [{ tipo: 'person', id: dona.id }])
    const other = db.createConversation(w.id, 'channel', 'dev', [{ tipo: 'person', id: dona.id }])
    expect(() => checkItem(db, ws, { tipo: 'criar_canal', dados: { nome: 'Geral' } }, dona.id)).toThrow(
      'already exists',
    )
    const caio = db.createPerson('caio@a.com', 'Caio', 'x')
    db.addMember(w.id, caio.id, 'member')
    const remove = { tipo: 'apagar_canal' as const, conversaId: other.id, alvo: 'dev' }
    expect(() => checkItem(db, ws, remove, caio.id)).toThrow('permission')
    // uma exceção do canal dá a quem não tinha o direito de gerenciar
    db.updateConversation(other.id, { permissoes: [{ alvo: `pessoa:${caio.id}`, gerenciar: 'permitir' }] })
    expect(() => checkItem(db, ws, remove, caio.id)).not.toThrow()
  })

  test('deleting a channel is never direct: only by proposal, applied by a person, with no way back', async () => {
    const provider = script([
      call('gerir_canais', { acao: 'apagar', canal: 'velho', motivo: 'nobody uses it' }),
      call('propor_mudancas', {
        titulo: 'Limpar canais',
        porque: 'The #velho is not used.',
        itens: [{ tipo: 'apagar_canal', canal: 'velho' }],
      }),
      speech('proposto'),
    ])
    const { db, w, dona, pede, motor } = scene(provider)
    const current = db.workspace(w.id)?.ajustes.autonomia
    if (current)
      db.updateWorkspace(w.id, { ajustes: { autonomia: { ...current, modo: 'autonomo', regras: [] } } })
    const old = db.createConversation(w.id, 'channel', 'velho', [{ tipo: 'person', id: dona.id }])
    pede('apague o canal velho')
    await motor.idle()
    expect(JSON.stringify(provider.pedidos[1]?.turnos.at(-1))).toContain('propor_mudancas')
    expect(db.conversation(old.id)).not.toBeNull()
    const [p] = db.proposals(w.id, 'open')
    expect(p?.itens[0]).toMatchObject({ tipo: 'apagar_canal', alvo: 'velho' })
    const ws = db.workspace(w.id) as NonNullable<ReturnType<typeof db.workspace>>
    const m = applyItem(
      db,
      ws,
      p?.itens[0] as NonNullable<typeof p>['itens'][number],
      { tipo: 'person', id: dona.id, emNomeDe: dona.id },
      () => {},
    )
    expect(db.conversation(old.id)).toBeNull()
    expect(() => undo(db, m.id, dona.id, () => {})).toThrow('does not come back')
  })
})

describe('agent created by the right hand', () => {
  test('with no AI chosen, it thinks with the same AI as the main agent', () => {
    const { db, w, dona, seiva } = scene(script([]))
    db.updateAgent(seiva.id, { provedor: 'claude-code', modelo: 'default' })
    const ws = db.workspace(w.id) as NonNullable<ReturnType<typeof db.workspace>>
    const author = { tipo: 'person' as const, id: dona.id, emNomeDe: dona.id }
    applyItem(db, ws, { tipo: 'criar_agente', dados: { nome: 'Max' } }, author, () => {})
    expect(db.agentByName(w.id, 'Max')).toMatchObject({ provedor: 'claude-code', modelo: 'default' })
  })

  test('each one gets their own Broto: different colors, hat and face drawn at random (not all the same)', () => {
    const db = new Db()
    const owner = db.createPerson('ana@a.com', 'Ana', 'x')
    const w = db.createWorkspace('Time', owner.id)
    const author = { tipo: 'person' as const, id: owner.id, emNomeDe: owner.id }
    const names = ['Max', 'Lia', 'Bento', 'Duda', 'Caio']
    for (const name of names)
      applyItem(
        db,
        w,
        { tipo: 'criar_agente', dados: { nome: name, funcao: 'Vendas' } } as never,
        author,
        () => {},
      )
    const created = names.map((n) => db.agentByName(w.id, n))
    const colors = new Set(created.map((a) => a?.cor))
    expect(colors.size).toBe(names.length)
    expect(created.every((a) => a?.expressao)).toBe(true)
    // a cor pedida continua valendo; uma que não existe cai no sorteio
    applyItem(db, w, { tipo: 'criar_agente', dados: { nome: 'Rui', cor: 'rose' } } as never, author, () => {})
    applyItem(
      db,
      w,
      { tipo: 'criar_agente', dados: { nome: 'Zé', cor: 'xadrez' } } as never,
      author,
      () => {},
    )
    expect(db.agentByName(w.id, 'Rui')?.cor).toBe('rose')
    expect(db.agentByName(w.id, 'Zé')?.cor).not.toBe('xadrez')
  })
})
