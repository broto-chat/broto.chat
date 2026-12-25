/**
 * O que o broto põe no contexto de todo passo de um agente: o texto do sistema e as definições
 * das ferramentas. Cada passo reenvia isso, então crescer custa em toda execução. Os números ficam
 * em pinned-context.json; crescer falha, e encolher também, até o arquivo ser regravado com
 * BROTO_GRAVAR_CONTEXTO=1 bun test packages/engine/src/pinnedContext.test.ts (o diff mostra a mudança).
 */
import { afterAll, expect, test } from 'bun:test'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { Engine } from './engine'
import type { Provider, RequestRecord } from './history'
import { TOOLS } from './tools'

const FILE = join(import.meta.dir, '..', 'pinned-context.json')
const dataDir = temporaryFolder('broto-contexto-')
afterAll(() => rmSync(dataDir, { recursive: true, force: true }))

const bytes = (x: unknown) => Buffer.byteLength(typeof x === 'string' ? x : JSON.stringify(x))

/** Um agente com acesso de escrita a tudo, sem memórias, colegas nem apps: só o texto do broto. */
async function agentRequest(): Promise<RequestRecord> {
  let request: RequestRecord | undefined
  const provider: Provider = {
    async responde(p) {
      request ??= p
      return { texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }
    },
  }
  const db = new Db()
  const p = db.createPerson('a@b.c', 'Ana', 'x')
  const w = db.createWorkspace('Time', p.id)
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
  const groups = [...new Set(TOOLS.map((f) => f.grupo))]
  const agent = db.createAgent(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: Object.fromEntries(groups.map((g) => [g, 'escrever'])),
    responsavelId: p.id,
  })
  const conversation = engine.direct(w.id, p.id, agent)
  engine.enqueue(
    db.createRun({ workspaceId: w.id, agenteId: agent.id, conversaId: conversation.id, pedido: 'oi' }),
  )
  await engine.idle()
  engine.encerra()
  if (!request) throw new Error('o agente não chamou o provedor')
  return request
}

test("an agent's fixed context does not grow by accident", async () => {
  const p = await agentRequest()
  const groupOf = new Map(TOOLS.map((f) => [f.nome, f.grupo]))
  const tools: Record<string, number> = {}
  for (const f of p.ferramentas) {
    const g = groupOf.get(f.nome) ?? 'outras'
    tools[g] = (tools[g] ?? 0) + bytes(f)
  }
  const measured = {
    sistema: bytes(
      p.sistema.replace(
        /, and it already has [^.]*\.( It does not have [^.]*\.)?/,
        ', and it already has PROGRAMS.',
      ),
    ),
    ferramentas: Object.fromEntries(Object.entries(tools).sort(([a], [b]) => a.localeCompare(b))),
    totalFerramentas: Object.values(tools).reduce((s, n) => s + n, 0),
    quantasFerramentas: p.ferramentas.length,
  }
  if (process.env.BROTO_GRAVAR_CONTEXTO) writeFileSync(FILE, `${JSON.stringify(measured, null, 2)}\n`)
  const saved = JSON.parse(readFileSync(FILE, 'utf8'))
  expect(measured).toEqual(saved)
})
