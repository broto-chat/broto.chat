import { afterEach, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import type { Apps } from './apps'
import { Engine } from './engine'
import type { Provider, RequestRecord } from './history'
import { SEARCH_TOOLS, USE_TOOL } from './toolSearch'
import type { Tool } from './tools/common'

const folders: string[] = []
afterEach(() => {
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

const ofApp = (name: string, level: 'ler' | 'escrever', risk: 'low' | 'high'): Tool => ({
  nome: name,
  grupo: 'app:con1',
  nivel: level,
  descricao: `[Git] ${name.replace('git__', '').replace('_', ' ')} no repositório`,
  parametros: { type: 'object', properties: { repo: { type: 'string' } }, required: ['repo'] },
  risco: () => risk,
  titulo: () => `Git: ${name}`,
  executa: async (_c, a) => `${name} ok em ${String(a.repo)}`,
})

const CONNECTOR = [
  ofApp('git__listar_issue', 'ler', 'low'),
  ofApp('git__fechar_issue', 'escrever', 'high'),
  ...Array.from({ length: 8 }, (_, i) => ofApp(`git__outra_${i}`, 'ler', 'low')),
]

type Call = (name: string, a: Record<string, unknown>) => Promise<{ texto: string; erro?: boolean }>

function prepare(script: (call: Call, list: string[]) => Promise<string>) {
  const dataDir = temporaryFolder('broto-ponte-')
  folders.push(dataDir)
  const db = new Db()
  const p = db.createPerson('a@b.c', 'Ana', 'x')
  const w = db.createWorkspace('Time', p.id)
  const requests: RequestRecord[] = []
  let engine: Engine
  const fakeClaude: Provider = {
    async responde(pd) {
      requests.push(structuredClone({ ...pd, sinal: undefined }))
      const bridge = engine.bridge(pd.ponte?.token ?? '')
      if (!bridge) throw new Error('sem ponte')
      const text = await script(
        (name, a) => bridge.chama(name, a),
        bridge.ferramentas.map((f) => f.nome),
      )
      return { texto: text, chamadas: [], uso: { entrada: 1, saida: 1 } }
    },
  }
  engine = new Engine({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: () => fakeClaude,
    apps: {
      toolsFor: () => CONNECTOR,
      indexFor: () => ['- Git da empresa: Issues e código (10 ferramentas)'],
      appUsage: () => 'Git da empresa: diga sempre o repositório.',
    } as unknown as Apps,
    limiteFerramentas: 5,
    enderecoPonte: () => 'http://localhost:3000',
  })
  const agent = db.createAgent(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'claude-code',
    modelo: 'default',
    acessos: { memoria: 'escrever' },
    responsavelId: p.id,
  })
  const conversation = engine.direct(w.id, p.id, agent)
  const e = db.createRun({
    workspaceId: w.id,
    agenteId: agent.id,
    conversaId: conversation.id,
    pedido: 'veja as issues',
  })
  return { db, motor: engine, e, w, p, pedidos: requests }
}

test("the bridge carries broto's, the search and the dispatcher, never the app's tools", async () => {
  let list: string[] = []
  const { db, motor, e, pedidos } = prepare(async (_call, l) => {
    list = l
    return 'ok'
  })
  motor.enqueue(e)
  await motor.idle()
  expect(db.getRun(e.id)?.estado).toBe('ready')
  expect(list).toContain(SEARCH_TOOLS)
  expect(list).toContain(USE_TOOL)
  expect(list.some((n) => n.startsWith('git__'))).toBe(false)
  expect(pedidos[0]?.sistema).toContain('## Apps conectados')
  expect(pedidos[0]?.sistema).toContain('- Git da empresa: Issues e código (10 ferramentas)')
})

test("search through the bridge returns the app's schema and usage; the dispatcher calls the real one", async () => {
  let finding = ''
  let done = ''
  let outside: { texto: string; erro?: boolean } = { texto: '' }
  const { db, motor, e } = prepare(async (call) => {
    finding = (await call(SEARCH_TOOLS, { consulta: 'listar issue' })).texto
    done = (await call(USE_TOOL, { nome: 'git__listar_issue', argumentos: { repo: 'broto' } })).texto
    outside = await call(USE_TOOL, { nome: 'ver_time_de_outro', argumentos: {} })
    return 'ok'
  })
  motor.enqueue(e)
  await motor.idle()
  expect(db.getRun(e.id)?.estado).toBe('ready')
  expect(finding).toContain('git__listar_issue')
  expect(finding).toContain('esquema: {"type":"object"')
  expect(finding).toContain(`Chame com ${USE_TOOL}`)
  expect(finding).toContain('Como usar: Git da empresa: diga sempre o repositório.')
  expect(done).toContain('git__listar_issue ok em broto')
  expect(outside.erro).toBe(true)
  expect(outside.texto).toContain(SEARCH_TOOLS)
  const steps =
    db
      .getRun(e.id)
      ?.passos.map((p) => p.texto)
      .join('\n') ?? ''
  expect(steps).toContain('git__listar_issue')
  expect(steps).not.toContain(USE_TOOL)
})

test("through the dispatcher, the approval is the real tool's", async () => {
  let response: { texto: string; erro?: boolean } = { texto: '' }
  const { db, motor, e, w, p } = prepare(async (call) => {
    response = await call(USE_TOOL, { nome: 'git__fechar_issue', argumentos: { repo: 'broto' } })
    return 'ok'
  })
  motor.enqueue(e)
  let app = db.approvals(w.id, 'pending')[0]
  for (let i = 0; i < 200 && !app; i++) {
    await Bun.sleep(10)
    app = db.approvals(w.id, 'pending')[0]
  }
  expect(app?.ferramenta).toBe('git__fechar_issue')
  expect(app?.risco).toBe('high')
  motor.decide(app?.id ?? '', 'declined', p.id, 'conversation')
  await motor.idle()
  expect(response.erro).toBe(true)
  expect(response.texto).toContain('declined')
})

test('through the bridge, without an answer from the model verifier the action waits for the ok', async () => {
  let response: { texto: string; erro?: boolean } = { texto: '' }
  const { db, motor, e, w, p } = prepare(async (call) => {
    response = await call(USE_TOOL, { nome: 'git__fechar_issue', argumentos: { repo: 'broto' } })
    return 'ok'
  })
  const settings = db.workspace(w.id)?.ajustes
  if (!settings) throw new Error('sem workspace')
  db.updateWorkspace(w.id, { ajustes: { autonomia: { ...settings.autonomia, verificador: 'modelo' } } })
  db.updateAgent(e.agenteId, { autonomia: { modo: 'automatico', regras: [], temporario: null } })
  motor.enqueue(e)
  let app = db.approvals(w.id, 'pending')[0]
  for (let i = 0; i < 200 && !app; i++) {
    await Bun.sleep(10)
    app = db.approvals(w.id, 'pending')[0]
  }
  expect(app).toMatchObject({ ferramenta: 'git__fechar_issue', liberavel: false })
  expect(response.texto).toBe('')
  motor.decide(app?.id ?? '', 'approved', p.id, 'conversation')
  await motor.idle()
  expect(response.texto).toContain('git__fechar_issue ok em broto')
})
