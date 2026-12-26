import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { brainOfAccount } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'
import { createAiAccounts } from './composition/aiAccounts'
import { createLog } from './observability'

setDefaultTimeout(30_000)

const dir = temporaryFolder('broto-first-account-')
const cfg = config({
  DATA_DIR: dir,
  OLLAMA_URL: 'http://127.0.0.1:1',
  PUBLIC_URL: 'http://broto.test',
  CADASTRO_ABERTO: 'true',
})
const database = new Db()
let app: ReturnType<typeof createApp>
let cookie = ''
let ws = ''
let localServer: string[] | null = null

async function call(method: string, path: string, body?: unknown) {
  const r = await app.app.request(path, {
    method,
    headers: { 'content-type': 'application/json', cookie },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const set = r.headers.get('set-cookie')
  if (set) cookie = set.split(';')[0] ?? ''
  return { status: r.status, data: JSON.parse((await r.text()) || 'null') }
}

const add = (apelido: string, provedor: string) =>
  call('POST', `/api/w/${ws}/ai-accounts`, { provedor, apelido, credencial: 'chave-de-teste-abcd1234' })

beforeAll(async () => {
  app = createApp({
    config: cfg,
    db: database,
    cifra: await createCipher('s'.repeat(32)),
    buscaLocal: (async () => {
      if (!localServer) throw new Error('offline')
      return Response.json({ data: localServer.map((id) => ({ id })) })
    }) as unknown as typeof fetch,
  })
  const signup = await call('POST', '/api/account/signup', {
    nome: 'Dona',
    email: 'dona@first.test',
    senha: 'senha-bem-longa-1',
  })
  ws = signup.data.workspaces[0].id
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

describe('first AI account', () => {
  test('moves the agents in demo mode and leaves the ones with another AI alone', async () => {
    const other = database.createAgent(ws, {
      nome: 'Tutu',
      funcao: 'Help',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'ollama',
      modelo: 'llama3.2',
      responsavelId: database.agentByName(ws, 'Seiva')?.responsavelId ?? '',
    })
    const seiva = database.agentByName(ws, 'Seiva')
    expect(seiva?.provedor).toBe('demo')

    const r = await add('Principal', 'anthropic')
    expect(r.status).toBe(201)
    expect(r.data.agentesMovidos).toEqual([{ id: seiva?.id, nome: 'Seiva' }])
    expect(database.agent(seiva?.id ?? '')).toMatchObject({
      provedor: 'anthropic',
      modelo: 'claude-sonnet-5-5',
    })
    expect(database.agent(other.id)).toMatchObject({ provedor: 'ollama', modelo: 'llama3.2' })
    expect(database.events(ws, 50, { tipo: 'conta_ia.agentes_ligados' })).toHaveLength(1)
  })

  test('a second account moves nobody', async () => {
    const seiva = database.agentByName(ws, 'Seiva')
    database.updateAgent(seiva?.id ?? '', { provedor: 'demo', modelo: 'demo' })
    const r = await add('Outra', 'openai')
    expect(r.data.agentesMovidos).toEqual([])
    expect(database.agent(seiva?.id ?? '')?.provedor).toBe('demo')
  })

  test('each kind of account picks its brain, and none without a known model', () => {
    expect(brainOfAccount({ provedor: 'claude-code' })).toEqual({
      provedor: 'claude-code',
      modelo: 'default',
    })
    expect(brainOfAccount({ provedor: 'ollama', modelo: 'qwen2.5' })).toEqual({
      provedor: 'ollama',
      modelo: 'qwen2.5',
    })
    expect(brainOfAccount({ provedor: 'ollama' })).toBeNull()
    expect(brainOfAccount({ provedor: 'openai', enderecoBase: 'https://models.test/v1' })).toBeNull()
  })
})

describe('first local account', () => {
  test('says what is missing and moves once there is a model', async () => {
    const signup = await call('POST', '/api/account/signup', {
      nome: 'Local',
      email: 'local@first.test',
      senha: 'senha-bem-longa-1',
    })
    ws = signup.data.workspaces[0].id
    const created = await call('POST', `/api/w/${ws}/ai-accounts`, {
      provedor: 'ollama',
      apelido: 'Ollama',
      enderecoBase: 'http://localhost:11434/v1',
    })
    expect(created.data.agentesMovidos).toEqual([])
    const pending = async () => (await call('GET', `/api/w/${ws}/ai-accounts/demo`)).data.pending
    expect((await pending()).missing).toBe('noModels')
    localServer = []
    expect((await pending()).missing).toBe('noModels')
    localServer = ['qwen2.5', 'mistral']
    expect(await pending()).toMatchObject({ missing: 'model', models: ['qwen2.5', 'mistral'] })
    expect(database.agentByName(ws, 'Seiva')?.provedor).toBe('demo')
    const used = await call('POST', `/api/w/${ws}/ai-accounts/${created.data.id}/use`, { modelo: 'mistral' })
    expect(used.data.moved.map((a: { nome: string }) => a.nome)).toEqual(['Seiva'])
    expect(database.agentByName(ws, 'Seiva')).toMatchObject({
      provedor: 'ollama',
      modelo: 'mistral',
      contaIaId: created.data.id,
    })
    expect(await pending()).toBeNull()
  })
})

describe('account that cannot be used yet', () => {
  const fake = 'not-a-real-value'
  const newWorkspace = async (email: string) => {
    const signup = await call('POST', '/api/account/signup', { nome: 'P', email, senha: 'senha-bem-longa-1' })
    ws = signup.data.workspaces[0].id
  }
  const add = (body: Record<string, string>) => call('POST', `/api/w/${ws}/ai-accounts`, body)
  const addLocal = () =>
    add({ provedor: 'ollama', apelido: 'Local', enderecoBase: 'http://localhost:11434/v1' })
  const pending = async () => (await call('GET', `/api/w/${ws}/ai-accounts/demo`)).data.pending

  test('compatible address asks for the model name and moves with it', async () => {
    await newWorkspace('compatible@first.test')
    const created = await add({
      provedor: 'openai',
      apelido: 'Gateway',
      credencial: fake,
      enderecoBase: 'https://models.example.com/v1',
    })
    expect(created.data.agentesMovidos).toEqual([])
    expect(await pending()).toMatchObject({ missing: 'model', models: [] })
    const used = await call('POST', `/api/w/${ws}/ai-accounts/${created.data.id}/use`, { modelo: 'big-one' })
    expect(used.data.moved.length).toBe(1)
    expect(database.agentByName(ws, 'Seiva')).toMatchObject({ provedor: 'openai', modelo: 'big-one' })
  })

  const chosenFor = (nome: string) => {
    const agent = database.agentByName(ws, nome)
    if (!agent) throw new Error('missing agent')
    const accounts = createAiAccounts({
      db: database,
      cfg,
      chaves: { get: () => fake } as never,
      loginsClaude: {} as never,
      log: createLog('error', 'json'),
      avisa: () => {},
    })
    return accounts.contaPara(agent, new Set())
  }
  const addCompatible = () =>
    add({
      provedor: 'openai',
      apelido: 'Gateway',
      credencial: fake,
      enderecoBase: 'https://models.example.com/v1',
    })

  test('official account after a compatible one is the one the moved agents use', async () => {
    await newWorkspace('pinned@first.test')
    await addCompatible()
    const official = await add({ provedor: 'openai', apelido: 'Official', credencial: fake })
    expect(official.data.agentesMovidos.map((a: { nome: string }) => a.nome)).toEqual(['Seiva'])
    expect(database.agentByName(ws, 'Seiva')?.contaIaId).toBe(official.data.id)
    expect(chosenFor('Seiva')).toMatchObject({ tipo: 'conta', id: official.data.id })
  })

  test('compatible account chosen after an official one is the one the moved agents use', async () => {
    await newWorkspace('pinned-compatible@first.test')
    const official = await add({ provedor: 'openai', apelido: 'Official', credencial: fake })
    const gateway = await addCompatible()
    database.updateAgent(database.agentByName(ws, 'Seiva')?.id ?? '', {
      provedor: 'demo',
      modelo: 'demo',
      contaIaId: null,
    })
    await call('POST', `/api/w/${ws}/ai-accounts/${gateway.data.id}/use`, { modelo: 'big-one' })
    expect(official.data.id).not.toBe(gateway.data.id)
    expect(chosenFor('Seiva')).toMatchObject({ tipo: 'conta', id: gateway.data.id })
  })

  test('a second account moves the agents when the first one could not', async () => {
    await newWorkspace('second@first.test')
    localServer = null
    await addLocal()
    const second = await add({ provedor: 'anthropic', apelido: 'Second', credencial: fake })
    expect(second.data.agentesMovidos.map((a: { nome: string }) => a.nome)).toEqual(['Seiva'])
    expect(await pending()).toBeNull()
  })

  test('refused key and limit are named', async () => {
    await newWorkspace('broken@first.test')
    localServer = null
    const created = await addLocal()
    database.updateAiAccount(created.data.id, { estado: 'invalid' })
    expect((await pending()).missing).toBe('refused')
    const until = Date.now() + 3_600_000
    database.updateAiAccount(created.data.id, { estado: 'limit', limiteAte: until })
    expect(await pending()).toMatchObject({ missing: 'limit', until })
  })
})

describe('someone who sees only part of the team', () => {
  test('gets back only the names they can see', async () => {
    cookie = ''
    localServer = ['qwen2.5', 'mistral']
    const owner = await call('POST', '/api/account/signup', {
      nome: 'Ana',
      email: 'ana@scope.test',
      senha: 'senha-bem-longa-1',
    })
    ws = owner.data.workspaces[0].id
    const invite = await call('POST', `/api/w/${ws}/invites`, { email: 'bia@scope.test' })
    database.createAgent(ws, {
      nome: 'Otto',
      funcao: 'Finance',
      cor: 'verde',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      setorId: database.createDepartment(ws, { nome: 'Finance', cor: 'verde' }).id,
    })
    cookie = ''
    const member = await call('POST', '/api/account/signup', {
      nome: 'Bia',
      email: 'bia@scope.test',
      senha: 'senha-bem-longa-1',
      convite: invite.data.link.split('/convite/')[1],
    })
    const role = database.createTeamRole(ws, {
      nome: 'Accounts',
      cor: 'verde',
      descricao: '',
      permissoes: ['chaves.ia'],
    })
    database.changeMemberRoles(ws, member.data.pessoa.id, [role.id])
    database.changeMemberView(ws, member.data.pessoa.id, { escopo: 'proprio' })

    const local = await call('POST', `/api/w/${ws}/ai-accounts`, {
      provedor: 'ollama',
      apelido: 'Ollama',
      enderecoBase: 'http://localhost:11434/v1',
    })
    const used = await call('POST', `/api/w/${ws}/ai-accounts/${local.data.id}/use`, { modelo: 'mistral' })
    expect(used.data.moved.map((a: { nome: string }) => a.nome)).toEqual(['Seiva'])
    expect(database.agentByName(ws, 'Otto')?.provedor).toBe('ollama')

    for (const nome of ['Seiva', 'Otto']) {
      const agent = database.agentByName(ws, nome)
      database.updateAgent(agent?.id ?? '', { provedor: 'demo', modelo: 'demo' })
    }
    database.updateAiAccount(local.data.id, { estado: 'disabled' })
    const added = await add('Principal', 'anthropic')
    expect(added.data.agentesMovidos.map((a: { nome: string }) => a.nome)).toEqual(['Seiva'])
    expect(database.agentByName(ws, 'Otto')?.provedor).toBe('anthropic')
  })
})
