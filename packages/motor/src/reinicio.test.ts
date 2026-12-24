import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/tipos/temporary'
import { Engine } from './engine'

const folders: string[] = []
const engines: Engine[] = []
afterEach(async () => {
  // espera qualquer execução em segundo plano antes de apagar o banco (evita "disk I/O error" solto)
  await Promise.all(engines.splice(0).map((m) => m.idle()))
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

/** Um "processo" do motor sobre o mesmo arquivo de banco: derrubar é abrir outro e largar o antigo. */
function processHandle(file: string, workerId: string) {
  const db = new Db(file)
  const dataDir = temporaryFolder('broto-reinicio-')
  folders.push(dataDir)
  const engine = new Engine({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    workerId,
    leaseMs: 1000,
    juntaMs: 0,
  })
  engines.push(engine)
  return { db, motor: engine }
}

function scene() {
  const dir = temporaryFolder('broto-banco-')
  folders.push(dir)
  const file = join(dir, 'broto.db')
  const a = processHandle(file, 'a')
  const p = a.db.createPerson('a@b.c', 'Ana', 'x')
  const w = a.db.createWorkspace('Time', p.id)
  const agent = a.db.createAgent(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: { comandos: 'escrever' },
    responsavelId: p.id,
  })
  const conversation = a.motor.direct(w.id, p.id, agent)
  return { arquivo: file, a, p, w, agente: agent, conversa: conversation }
}

describe('engine crash and restart', () => {
  test('a run in the middle returns to the queue, warns in the conversation, leaves a trace and finishes', async () => {
    const { arquivo, a, p, w, agente, conversa } = scene()
    a.db.createMessage({ conversaId: conversa.id, autorTipo: 'person', autorId: p.id, texto: 'oi' })
    const e = a.db.createRun({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      pedido: 'oi',
    })
    // o processo "a" pegou o trabalho e caiu sem renovar o lease
    expect(a.db.getFromQueue('a', 1000)?.id).toBe(e.id)
    const b = processHandle(arquivo, 'b')
    expect(b.db.getRun(e.id)?.estado).toBe('running')
    b.motor.hit(Date.now() + 5000)
    expect(b.db.getRun(e.id)?.estado).toBe('queued')
    const notice = b.db.messages(conversa.id).at(-1)
    expect(notice?.texto).toContain('reiniciado')
    expect(notice?.execucaoId).toBe(e.id)
    expect(b.db.events(w.id, 500).some((r) => r.tipo === 'execucao.interrompida')).toBe(true)
    await b.motor.idle()
    expect(b.db.getRun(e.id)?.estado).toBe('ready')
    // outra batida não interrompe de novo
    b.motor.hit(Date.now() + 9000)
    expect(b.db.events(w.id, 500).filter((r) => r.tipo === 'execucao.interrompida')).toHaveLength(1)
  })

  test('a pending approval and a queued message survive the restart', async () => {
    const { arquivo, a, p, w, agente, conversa } = scene()
    a.db.createMessage({
      conversaId: conversa.id,
      autorTipo: 'person',
      autorId: p.id,
      texto: 'rode `echo ola`',
    })
    const e = a.db.createRun({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      pedido: 'rode `echo ola`',
    })
    a.motor.enqueue(e)
    await a.motor.idle()
    expect(a.db.getRun(e.id)?.estado).toBe('waiting')
    // chega mais uma mensagem enquanto espera: fica na caixa de entrada
    a.motor.receive({
      workspaceId: w.id,
      agenteId: agente.id,
      tipo: 'message',
      conversaId: conversa.id,
      texto: 'e depois?',
    })
    // reinício: outro processo, mesmo banco
    const b = processHandle(arquivo, 'b')
    b.motor.hit()
    expect(b.db.getRun(e.id)?.estado).toBe('waiting')
    const [app] = b.db.approvals(w.id, 'pending')
    expect(app?.ferramenta).toBe('rodar_comando')
    expect(b.db.inputEvents(w.id).filter((v) => v.estado === 'pending')).toHaveLength(1)
    b.motor.decide(app?.id ?? '', 'approved', p.id)
    await b.motor.idle()
    expect(b.db.getRun(e.id)?.estado).toBe('ready')
    expect(b.db.messages(conversa.id).some((m) => m.texto.includes('ola'))).toBe(true)
    expect(b.db.inputEvents(w.id).some((v) => v.estado === 'pending')).toBe(false)
  })
})
