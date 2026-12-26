import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import type { AccountErrorCode } from './accountError'
import { AccountError } from './accountError'
import { Engine } from './engine'
import type { Provider } from './history'

const folders: string[] = []
afterEach(() => {
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

async function failing(code: AccountErrorCode, rollback?: number) {
  const dataDir = temporaryFolder('broto-account-failure-')
  folders.push(dataDir)
  const db = new Db()
  const person = db.createPerson('ana@b.c', 'Ana', 'x')
  const ws = db.createWorkspace('Time', person.id)
  const engine = new Engine({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: (): Provider => ({
      responde: () => Promise.reject(new AccountError(code, 'Claude', 'raw', rollback)),
    }),
  })
  const agent = db.createAgent(ws.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: {},
    responsavelId: person.id,
  })
  const conversation = engine.direct(ws.id, person.id, agent)
  const run = db.createRun({
    workspaceId: ws.id,
    agenteId: agent.id,
    conversaId: conversation.id,
    pessoaId: person.id,
    pedido: 'do it',
  })
  if (code === 'falha_do_provedor') db.updateRun(run.id, { tentativas: 99 })
  engine.enqueue(db.getRun(run.id) ?? run)
  await engine.idle()
  const message = db.messages(conversation.id).find((m) => m.autorTipo === 'agent')
  const part = message?.partes.find((p) => p.tipo === 'error')
  return { run: db.getRun(run.id), part, agent, person }
}

describe('AI account failure', () => {
  test.each<AccountErrorCode>([
    'sem_conta',
    'credito_esgotado',
    'pedido_grande_demais',
    'contexto_estourado',
  ])('%s is kept on the run and on the message', async (code) => {
    const { run, part, agent } = await failing(code)
    expect(run?.estado).toBe('failed')
    expect(run?.accountFailure).toEqual({ codigo: code, provedor: 'Claude' })
    expect(part).toMatchObject({ codigo: code, provedor: 'Claude', agentId: agent.id })
    expect(part).not.toHaveProperty('runId')
  })

  test('a provider failure can be asked again by who asked', async () => {
    const { run, part, person } = await failing('falha_do_provedor')
    expect(part).toMatchObject({ runId: run?.id, askerId: person.id })
  })

  test.each<AccountErrorCode>(['conta_desconectada', 'login_expirado', 'limite_esgotado'])(
    '%s waits with a notice that carries the code',
    async (code) => {
      const { run, part, agent } = await failing(code, Date.now() + 3_600_000)
      expect(run?.estado).toBe('queued')
      expect(part).toMatchObject({ codigo: code, provedor: 'Claude', agentId: agent.id, waiting: true })
    },
  )
})
