// Aprovações presas ao pedido (#533): ordem, id e versão, decisão duplicada e pedido expirado.

import { afterEach, describe, expect, test } from 'bun:test'
import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { Engine } from './engine'
import type { Call, Provider, RequestRecord, ResponseRecord } from './history'

const folders: string[] = []
afterEach(() => {
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

const usage = { entrada: 1, saida: 1 }

/** Primeiro pede os comandos de uma vez; depois só responde. */
function script(commands: string[]): Provider & { pedidos: RequestRecord[] } {
  const requests: RequestRecord[] = []
  return {
    pedidos: requests,
    async responde(p): Promise<ResponseRecord> {
      requests.push(p)
      if (requests.length > 1) return { texto: 'feito', chamadas: [], uso: usage }
      return {
        texto: '',
        chamadas: commands.map(
          (command, i) =>
            ({ id: `c${i + 1}`, nome: 'rodar_comando', argumentos: { comando: command } }) as Call,
        ),
        uso: usage,
      }
    },
  }
}

function scene(commands: string[]) {
  const dataDir = temporaryFolder('broto-aprov-')
  folders.push(dataDir)
  const db = new Db()
  const p = db.createPerson('ana@a.com', 'Ana', 'x')
  const w = db.createWorkspace('Time', p.id)
  const provider = script(commands)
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
  const agent = db.createAgent(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: { comandos: 'escrever' },
    responsavelId: p.id,
  })
  const conversation = engine.direct(w.id, p.id, agent)
  db.createMessage({ conversaId: conversation.id, autorTipo: 'person', autorId: p.id, texto: 'rode' })
  const e = db.createRun({
    workspaceId: w.id,
    agenteId: agent.id,
    conversaId: conversation.id,
    pedido: 'rode',
  })
  engine.enqueue(e)
  const ignored = () => db.events(w.id, 100, { tipo: 'aprovacao.ignorada' })
  return { db, p, w, motor: engine, e, provedor: provider, dataDir, ignoradas: ignored }
}

describe('approvals tied to the request (#533)', () => {
  test('decided out of order, they run in the order they were requested', async () => {
    const file = join(temporaryFolder('broto-ordem-'), 'ordem.txt')
    folders.push(file.replace(/\/ordem\.txt$/, ''))
    const { db, p, w, motor, e } = scene([
      `echo um >> ${file}`,
      `echo dois >> ${file}`,
      `echo tres >> ${file}`,
    ])
    await motor.idle()
    expect(db.getRun(e.id)?.estado).toBe('waiting')
    const apps = db.runApprovals(e.id)
    expect(apps.map((a) => a.chamadaId)).toEqual(['c1', 'c2', 'c3'])
    // decide do último para o primeiro: nada roda antes de todas estarem decididas
    motor.decide(apps[2]?.id ?? '', 'approved', p.id, 'phone')
    motor.decide(apps[1]?.id ?? '', 'approved', p.id, 'conversation')
    await motor.idle()
    expect(db.getRun(e.id)?.estado).toBe('waiting')
    motor.decide(apps[0]?.id ?? '', 'approved', p.id, 'inbox')
    await motor.idle()
    expect(db.getRun(e.id)?.estado).toBe('ready')
    expect(readFileSync(file, 'utf8').trim().split('\n')).toEqual(['um', 'dois', 'tres'])
    expect(db.events(w.id, 100, { tipo: 'comando.executado' })).toHaveLength(3)
  })

  test('two decisions at the same time (Conversation and notch) give a single execution', async () => {
    const file = join(temporaryFolder('broto-dupla-'), 'vezes.txt')
    folders.push(file.replace(/\/vezes\.txt$/, ''))
    const { db, p, w, motor, e, provedor, ignoradas } = scene([`echo vez >> ${file}`])
    await motor.idle()
    const [app] = db.runApprovals(e.id)
    const version = app?.versao
    // as duas chegam antes de o motor andar
    const a = motor.decide(app?.id ?? '', 'approved', p.id, 'conversation', { versao: version })
    const b = motor.decide(app?.id ?? '', 'approved', p.id, 'phone', { versao: version })
    expect(a?.estado).toBe('approved')
    expect(b).toBeNull()
    await motor.idle()
    expect(db.getRun(e.id)?.estado).toBe('ready')
    expect(readFileSync(file, 'utf8').trim().split('\n')).toEqual(['vez'])
    expect(provedor.pedidos).toHaveLength(2)
    expect(db.events(w.id, 100, { tipo: 'aprovacao.aprovada' })).toHaveLength(1)
    const [ig] = ignoradas()
    expect(ig?.dados).toMatchObject({ aprovacaoId: app?.id, motivo: 'ja_resolvida', onde: 'phone' })
  })

  test('a duplicate decision after done does not run again and stays in the trace', async () => {
    const file = join(temporaryFolder('broto-dup-'), 'vezes.txt')
    folders.push(file.replace(/\/vezes\.txt$/, ''))
    const { db, p, motor, e, ignoradas } = scene([`echo vez >> ${file}`])
    await motor.idle()
    const [app] = db.runApprovals(e.id)
    motor.decide(app?.id ?? '', 'approved', p.id, 'conversation')
    await motor.idle()
    // chega atrasada (notch sem rede) e, de quebra, com a decisão contrária
    expect(motor.decide(app?.id ?? '', 'declined', p.id, 'phone')).toBeNull()
    await motor.idle()
    expect(db.approval(app?.id ?? '')?.estado).toBe('approved')
    expect(readFileSync(file, 'utf8').trim().split('\n')).toEqual(['vez'])
    expect(ignoradas()[0]?.dados).toMatchObject({
      motivo: 'ja_resolvida',
      tentou: 'declined',
      estado: 'approved',
    })
  })

  test('an old version does not decide and stays in the trace; the right version decides', async () => {
    const { db, p, motor, e, ignoradas } = scene(['echo um'])
    await motor.idle()
    const [app] = db.runApprovals(e.id)
    const seen = app?.versao ?? ''
    expect(seen).toMatch(/^[0-9a-f]{16}$/)
    // o pedido mudou depois que a pessoa viu (outro comando no lugar)
    db.sql.run('UPDATE approvals SET arguments = ? WHERE id = ?', [
      JSON.stringify({ comando: 'echo outro' }),
      app?.id ?? '',
    ])
    const fresh = db.approval(app?.id ?? '')?.versao
    expect(fresh).not.toBe(seen)
    expect(motor.decide(app?.id ?? '', 'approved', p.id, 'phone', { versao: seen })).toBeNull()
    expect(db.approval(app?.id ?? '')?.estado).toBe('pending')
    expect(db.getRun(e.id)?.estado).toBe('waiting')
    expect(ignoradas()[0]?.dados).toMatchObject({
      motivo: 'versao_velha',
      versaoPedido: fresh,
      versaoDecisao: seen,
    })
    expect(motor.decide(app?.id ?? '', 'approved', p.id, 'phone', { versao: fresh })?.estado).toBe('approved')
  })

  test('a decision for an expired request is ignored and the execution does not return twice', async () => {
    const { db, p, motor, e, provedor, ignoradas } = scene(['echo um'])
    await motor.idle()
    const [app] = db.runApprovals(e.id)
    expect(motor.expire(app?.id ?? '')?.estado).toBe('expired')
    expect(motor.decide(app?.id ?? '', 'approved', p.id, 'conversation', { versao: app?.versao })).toBeNull()
    await motor.idle()
    expect(db.approval(app?.id ?? '')?.estado).toBe('expired')
    expect(db.getRun(e.id)?.estado).toBe('ready')
    expect(provedor.pedidos).toHaveLength(2)
    expect(ignoradas()[0]?.dados).toMatchObject({ motivo: 'ja_resolvida', estado: 'expired' })
  })

  test('a request that does not exist decides nothing', () => {
    const { motor, p } = scene(['echo um'])
    expect(motor.decide('nao-existe', 'approved', p.id)).toBeNull()
  })
})

describe('aprovar o resto deste trabalho', () => {
  test('with the work released, the next request that backtracks runs without asking', async () => {
    const dataDir = temporaryFolder('broto-aprov-trab-')
    folders.push(dataDir)
    const db = new Db()
    const p = db.createPerson('t@a.com', 'Ana', 'x')
    const w = db.createWorkspace('Time', p.id)
    let rollback = 0
    const provider: Provider = {
      async responde(): Promise<ResponseRecord> {
        rollback++
        if (rollback > 2) return { texto: 'feito', chamadas: [], uso: usage }
        const command = rollback === 1 ? 'echo um' : 'echo dois'
        return {
          texto: '',
          chamadas: [{ id: `c${rollback}`, nome: 'rodar_comando', argumentos: { comando: command } } as Call],
          uso: usage,
        }
      },
    }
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
    const agent = db.createAgent(w.id, {
      nome: 'Teo',
      funcao: 'Dev',
      cor: 'turquoise',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      acessos: { comandos: 'escrever' },
      responsavelId: p.id,
    })
    const conversation = engine.direct(w.id, p.id, agent)
    const e = db.createRun({
      workspaceId: w.id,
      agenteId: agent.id,
      conversaId: conversation.id,
      pedido: 'rode',
    })
    engine.enqueue(e)
    await engine.idle()
    const [first] = db.approvals(w.id, 'pending')
    expect(first?.liberavel).toBe(true)
    engine.trabalhoLiberado.add(e.id)
    engine.decide(first?.id as string, 'approved', p.id)
    await engine.idle()
    expect(db.approvals(w.id, 'pending')).toHaveLength(0)
    expect(db.getRun(e.id)?.estado).toBe('ready')
    expect(rollback).toBe(3)
  })
})

describe('resume after a decision', () => {
  async function finished() {
    const s = scene(['echo ok'])
    const bia = s.db.createPerson('bia@a.com', 'Bia', 'x')
    s.db.addMember(s.w.id, bia.id, 'member')
    s.db.updateRun(s.e.id, { estado: 'stopped' })
    const conversation = s.db.getRun(s.e.id)?.conversaId ?? null
    const first = s.db.createRun({
      workspaceId: s.w.id,
      agenteId: s.e.agenteId,
      conversaId: conversation,
      pessoaId: bia.id,
      pedido: 'rode',
    })
    s.motor.enqueue(first)
    await s.motor.idle()
    const app = s.db.runApprovals(first.id)[0]
    if (!app) throw new Error('no approval')
    s.db.updateRun(first.id, { estado: 'ready' })
    const later = () => s.db.runs(s.w.id).filter((r) => r.id !== first.id && r.id !== s.e.id)
    return { ...s, bia, first, app, conversation, later }
  }

  test('uses the original context', async () => {
    const { motor, p, bia, app, later } = await finished()
    motor.decide(app.id, 'approved', p.id, 'inbox')
    await motor.idle()
    expect(later().map((r) => r.pessoaId)).toEqual([bia.id])
  })

  test('is grouped apart from new messages', async () => {
    const { motor, p, w, bia, app, conversation, first, later } = await finished()
    motor.decide(app.id, 'approved', p.id, 'inbox')
    motor.receive({
      workspaceId: w.id,
      agenteId: first.agenteId,
      tipo: 'message',
      conversaId: conversation,
      pessoaId: p.id,
      texto: 'outra coisa',
      prontoEm: Date.now(),
    })
    await motor.idle()
    expect(
      later()
        .map((r) => r.pessoaId)
        .sort(),
    ).toEqual([bia.id, p.id].sort())
  })

  test('records when it cannot resume', async () => {
    const { db, motor, p, w, bia, app, later } = await finished()
    db.removeMember(w.id, bia.id)
    motor.decide(app.id, 'approved', p.id, 'inbox')
    await motor.idle()
    expect(later()).toHaveLength(0)
    const [record] = db.events(w.id, 100, { tipo: 'aprovacao.sem_continuacao' })
    expect(record?.dados).toMatchObject({ aprovacaoId: app.id, pessoaId: bia.id })
  })
})
