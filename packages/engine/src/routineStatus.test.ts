import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { Engine } from './engine'
import { SILENCE } from './engine/common'
import type { Provider, RequestRecord } from './history'
import { asksForFullStatus } from './status'

const folders: string[] = []
afterEach(() => {
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

const STATUS = 'Todo dia me diga como estão o backup, o suporte e o site.'
const WATCH = 'Olhe o backup e me avise se mudar.'

function scene(replies: string[]) {
  const dataDir = temporaryFolder('broto-status-')
  folders.push(dataDir)
  const requests: RequestRecord[] = []
  const provider: Provider = {
    async responde(p) {
      requests.push({ ...p, turnos: structuredClone(p.turnos) })
      const texto = replies[Math.min(requests.length - 1, replies.length - 1)] ?? 'ok'
      return { texto, chamadas: [], uso: { entrada: 1, saida: 1 } }
    },
  }
  const db = new Db()
  const person = db.createPerson('a@b.c', 'Ana', 'x')
  const ws = db.createWorkspace('Time', person.id)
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
  const agent = db.createAgent(ws.id, {
    nome: 'Lia',
    funcao: 'Ops',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'claude-code',
    modelo: 'default',
    responsavelId: person.id,
  })
  const conversation = engine.direct(ws.id, person.id, agent)
  const run = async (instruction: string, times: number) => {
    const routine = db.createRoutine({
      workspaceId: ws.id,
      agenteId: agent.id,
      nome: 'Ronda',
      quando: '0 8 * * *',
      instrucao: instruction,
      conversaId: conversation.id,
      proximaEm: Date.now() + 3_600_000,
    })
    for (let i = 0; i < times; i++) {
      engine.fireRoutine(routine)
      await engine.idle()
    }
    return db.messages(conversation.id).map((m) => m.texto)
  }
  const prompt = () => JSON.stringify(requests.at(-1)?.turnos)
  return { run, prompt }
}

describe('routine that asks for the current status', () => {
  test('a status request is told apart from a watch request', () => {
    for (const t of [
      STATUS,
      'Toda manhã, status do backup.',
      'Faça um resumo do suporte às 8h.',
      'Me mande o relatório do site.',
      'Every day tell me how the backup is doing.',
      'Daily status report of the site.',
      'Me diga o status do backup, mesmo se nada mudou.',
      'Send the site status every day, even if nothing changed.',
    ])
      expect(asksForFullStatus(t)).toBe(true)
    for (const t of [
      WATCH,
      'Veja o status do site e me avise se cair.',
      'Me diga como está o backup só quando mudar.',
      'Resumo das novidades do suporte.',
      'Report only if the site is down.',
      'Let me know when the status changes.',
      'olhe',
      'Veja o status do site. Se estiver tudo ok, não responda.',
      'Veja o status do site; se cair, me chame.',
      'Verifique o status do deploy. Me escreva se quebrar.',
      'Vigie a situação do site e não diga nada se estiver normal.',
      'Monitore o status do servidor e me avise de qualquer queda.',
      'Check the site status. Stay quiet if it is up.',
      'Check the site status and report back if it is down.',
      'Veja o status do site e fique em silêncio.',
      'Confira o status do site. Não precisa mandar nada.',
      "Check the site status, don't reply.",
    ])
      expect(asksForFullStatus(t)).toBe(false)
  })

  test('is not given the silence order, and the watch routine still is', async () => {
    const status = scene(['Backup ok.'])
    await status.run(STATUS, 1)
    expect(status.prompt()).not.toContain('nothing new or useful')
    expect(status.prompt()).toContain('send it in full')

    const watch = scene([SILENCE])
    expect(await watch.run(WATCH, 1)).toEqual([])
    expect(watch.prompt()).toContain('nothing new or useful')
  })

  test('two runs in a row publish both, even with nothing changed', async () => {
    const same = 'Backup: continua parado. Suporte: sem novidades. Site: no ar.'
    expect(await scene([same, same]).run(STATUS, 2)).toEqual([same, same])
  })

  test('a full picture that carries the silence mark is still posted', async () => {
    const texts = await scene([`Backup ok. ${SILENCE}`]).run(STATUS, 1)
    expect(texts).toEqual(['Backup ok.'])
  })

  test('the watch routine does not repeat a status with nothing new', async () => {
    const texts = await scene([
      'Continua parado: o backup não respondeu.',
      'O backup segue parado, ainda sem resposta.',
    ]).run(WATCH, 2)
    expect(texts).toHaveLength(1)
  })
})
