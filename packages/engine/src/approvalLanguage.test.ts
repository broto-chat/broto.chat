// The approval card and the steps speak the language of the person (#1228).

import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Db } from '@broto/db'
import type { WorkspaceLanguage } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { Engine } from './engine'
import type { Call, Provider, RequestRecord, ResponseRecord } from './history'

const folders: string[] = []
afterEach(() => {
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

const usage = { entrada: 1, saida: 1 }

/** Primeiro pede os comandos de uma vez; depois só responde. */
function script(commands: string[], tool?: Call): Provider & { pedidos: RequestRecord[] } {
  const requests: RequestRecord[] = []
  return {
    pedidos: requests,
    async responde(p): Promise<ResponseRecord> {
      requests.push(p)
      if (requests.length > 1) return { texto: 'feito', chamadas: [], uso: usage }
      return {
        texto: '',
        chamadas: tool
          ? [tool]
          : commands.map(
              (command, i) =>
                ({ id: `c${i + 1}`, nome: 'rodar_comando', argumentos: { comando: command } }) as Call,
            ),
        uso: usage,
      }
    },
  }
}

function scene(language: WorkspaceLanguage, tool?: Call) {
  const dataDir = temporaryFolder('broto-aprov-')
  folders.push(dataDir)
  const db = new Db()
  const p = db.createPerson('ana@a.com', 'Ana', 'x')
  db.updatePerson(p.id, { idioma: language })
  const w = db.createWorkspace('Time', p.id)
  const provider = script(['ls /tmp'], tool)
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
    acessos: { comandos: 'escrever', gestao: 'escrever' },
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
  return { db, p, motor: engine, e }
}

describe('the approval speaks the language of the person (#1228)', () => {
  for (const [language, title, summary, reason, message] of [
    [
      'pt-BR',
      'Rodar `ls /tmp`',
      'Comando: ls /tmp',
      'O workspace está no modo Equilibrado (risco alto)',
      'Preciso do seu ok: Rodar `ls /tmp`.',
    ],
    [
      'en',
      'Run `ls /tmp`',
      'Command: ls /tmp',
      'The workspace is in Balanced mode (risk high)',
      'I need your OK: Run `ls /tmp`.',
    ],
  ] as const) {
    test(`title, summary, reason, message and step in ${language}`, async () => {
      const { db, motor, e } = scene(language)
      await motor.idle()
      const [approval] = db.runApprovals(e.id)
      expect(approval).toMatchObject({ titulo: title, resumo: summary, motivo: reason })
      expect(db.getRun(e.id)?.passos.map((p) => p.texto)).toEqual([title])
      expect(db.messages(e.conversaId ?? '').at(-1)?.texto).toBe(message)
    })
  }
})

describe('the change card speaks the language of the person (#1228)', () => {
  const create: Call = {
    id: 'c1',
    nome: 'criar_agente',
    argumentos: { dados: { nome: 'Max' }, motivo: 'ajuda' },
  }
  const rename: Call = {
    id: 'c1',
    nome: 'alterar_agente',
    argumentos: { agente: 'Teo', mudancas: { funcao: 'QA' }, motivo: 'ajuda' },
  }
  for (const [language, call, title] of [
    ['pt-BR', create, 'agente Max'],
    ['en', create, 'the agent Max'],
    ['pt-BR', rename, 'função de Teo'],
    ['en', rename, 'function of Teo'],
  ] as const) {
    test(`${call.nome} in ${language}`, async () => {
      const { db, motor, e, p } = scene(language, call)
      await motor.idle()
      for (const a of db.runApprovals(e.id)) await motor.decide(a.id, 'approved', p.id)
      await motor.idle()
      const parts = db.messages(e.conversaId ?? '').flatMap((m) => m.partes)
      expect(parts.find((x) => x.tipo === 'change')).toMatchObject({ titulo: title })
    })
  }
})
