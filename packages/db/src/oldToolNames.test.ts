import { expect, setDefaultTimeout, test } from 'bun:test'
import { RENAMED_GROUPS, RENAMED_TOOLS, TOOL_GROUPS } from '@broto/types'
import { Db } from './index'

setDefaultTimeout(30_000)

const OLD_TOOLS = Object.entries(RENAMED_TOOLS)
const OLD_GROUPS = Object.entries(RENAMED_GROUPS)

function team() {
  const db = new Db()
  const owner = db.createPerson('rita@a.com', 'Rita', 'x')
  const w = db.createWorkspace('Time', owner.id)
  const agent = db.createAgent(w.id, {
    nome: 'Teo',
    funcao: '',
    cor: 'ouro',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
  })
  const conversation = db.createConversation(w.id, 'channel', 'geral', [{ tipo: 'person', id: owner.id }])
  const run = db.createRun({
    workspaceId: w.id,
    agenteId: agent.id,
    conversaId: conversation.id,
    pedido: 'x',
  })
  return { db, w, agent, conversation, run }
}

test('an approval and an effect that name a tool in the old way are stored and read in the new way', () => {
  const { db, w, run, agent } = team()
  for (const [old, fresh] of OLD_TOOLS) {
    const approval = db.createApproval({
      workspaceId: w.id,
      execucaoId: run.id,
      agenteId: agent.id,
      conversaId: null,
      ferramenta: old,
      argumentos: {},
      chamadaId: `a-${old}`,
      titulo: 't',
      resumo: '',
      risco: 'low',
      motivo: '',
      liberavel: true,
    })
    expect(approval.ferramenta, old).toBe(fresh)
    const effect = db.startEffect({
      workspaceId: w.id,
      execucaoId: run.id,
      chamadaId: `e-${old}`,
      ferramenta: old,
      argumentos: {},
    })
    expect(effect.ferramenta, old).toBe(fresh)
    db.sql.query('UPDATE approvals SET tool = ? WHERE id = ?').run(old, approval.id)
    db.sql.query('UPDATE effects SET tool = ? WHERE id = ?').run(old, effect.id)
    expect(db.approval(approval.id)?.ferramenta, old).toBe(fresh)
    expect(db.effect(run.id, `e-${old}`)?.ferramenta, old).toBe(fresh)
  }
})

test('the approved list, the access and the rules of an agent are read and written in the new names', () => {
  const { db, agent } = team()
  const olds = OLD_TOOLS.map(([old]) => old)
  const fresh = OLD_TOOLS.map(([, now]) => now)
  const access = Object.fromEntries(OLD_GROUPS.map(([old]) => [old, 'read' as const]))
  const rules = olds.map((old) => ({ alvo: `ferramenta:${old}` as const, decisao: 'negar' as const }))
  const saved = db.updateAgent(agent.id, {
    sempreAprovado: [...olds, 'git__create_issue@abc'],
    acessos: access,
    autonomia: { modo: null, regras: rules, temporario: null },
  })
  expect(saved?.sempreAprovado).toEqual([...fresh, 'git__create_issue@abc'])
  expect(saved?.autonomia.regras.map((r) => r.alvo as string)).toEqual(
    fresh.map((now) => `ferramenta:${now}`),
  )
  for (const [old, now] of OLD_GROUPS) {
    expect(saved?.acessos[now], old).toBe('read')
    expect(saved?.acessos, old).not.toHaveProperty(old)
  }
  db.sql
    .query('UPDATE agents SET access = ?, always_approved = ?, autonomy = ? WHERE id = ?')
    .run(
      JSON.stringify(Object.fromEntries(OLD_GROUPS.map(([old]) => [old, 'ler']))),
      JSON.stringify(olds),
      JSON.stringify({ modo: null, regras: rules, temporario: null }),
      agent.id,
    )
  const read = db.agent(agent.id)
  expect(read?.sempreAprovado).toEqual(fresh)
  expect(read?.autonomia.regras.map((r) => r.alvo as string)).toEqual(fresh.map((now) => `ferramenta:${now}`))
  for (const [, now] of OLD_GROUPS) expect(read?.acessos[now]).toBe('read')
})

test('a conversation reduction asked with the old group id is kept and read under the new one', () => {
  const { db, agent, conversation } = team()
  const person = db.createPerson('beto@a.com', 'Beto', 'x')
  for (const [old, now] of OLD_GROUPS.filter(([, fresh]) => TOOL_GROUPS.some((g) => g.id === fresh))) {
    db.reduceConversation(conversation.id, agent.id, old, 'none', person.id)
    expect(db.conversationReductions(conversation.id, agent.id)?.[now], old).toBe('none')
    expect(db.conversationReduction(conversation.id, agent.id, old)?.acesso, old).toBe('none')
    db.conversationReductionRollback(conversation.id, agent.id, old)
    expect(db.conversationReduction(conversation.id, agent.id, now), old).toBeNull()
  }
})

test('the steps of a message and of a run, and the data of an event, are read in the new names', () => {
  const { db, w, agent, conversation, run } = team()
  const [old, now] = OLD_TOOLS[0] as [string, string]
  const [oldGroup, newGroup] = OLD_GROUPS[0] as [string, string]
  const m = db.createMessage({
    conversaId: conversation.id,
    autorTipo: 'agent',
    autorId: agent.id,
    texto: 'q',
    partes: [],
  })
  db.sql
    .query('UPDATE messages SET parts = ? WHERE id = ?')
    .run(
      JSON.stringify([{ tipo: 'passos', itens: [{ texto: 'x', estado: 'feito', em: 1, ferramenta: old }] }]),
      m.id,
    )
  const part = db.messages(conversation.id).find((x) => x.id === m.id)?.partes[0]
  expect(part).toMatchObject({ tipo: 'steps', itens: [{ ferramenta: now }] })
  db.sql
    .query('UPDATE runs SET steps = ? WHERE id = ?')
    .run(JSON.stringify([{ texto: 'x', estado: 'feito', em: 1, ferramenta: old }]), run.id)
  expect(db.getRun(run.id)?.passos[0]?.ferramenta).toBe(now)
  const scope = db.register({
    workspaceId: w.id,
    tipo: 'conversa.escopo.reduzido',
    atorTipo: 'person',
    atorId: null,
    resumo: 's',
    dados: {},
  })
  db.sql
    .query('UPDATE events SET data = ? WHERE id = ?')
    .run(JSON.stringify({ grupo: oldGroup, de: 'write' }), scope.id)
  expect(db.events(w.id, 10, { tipo: 'conversa.escopo.' })[0]?.dados).toEqual({
    grupo: newGroup,
    de: 'write',
  })
  const barred = db.register({
    workspaceId: w.id,
    tipo: 'autonomia.barrada',
    atorTipo: 'agent',
    atorId: agent.id,
    resumo: 's',
    dados: {},
  })
  db.sql.query('UPDATE events SET data = ? WHERE id = ?').run(JSON.stringify({ ferramenta: old }), barred.id)
  expect(db.events(w.id, 10, { tipo: 'autonomia.' })[0]?.dados).toEqual({ ferramenta: now })
})
