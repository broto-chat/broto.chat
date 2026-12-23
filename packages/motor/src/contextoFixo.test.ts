/**
 * O que o broto põe no contexto de todo passo de um agente: o texto do sistema e as definições
 * das ferramentas. Cada passo reenvia isso, então crescer custa em toda execução. Os números ficam
 * em contexto-fixo.json; crescer falha, e encolher também, até o arquivo ser regravado com
 * BROTO_GRAVAR_CONTEXTO=1 bun test packages/motor/src/contextoFixo.test.ts (o diff mostra a mudança).
 */
import { afterAll, expect, test } from 'bun:test'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { FERRAMENTAS } from './ferramentas'
import type { Pedido, Provedor } from './historico'
import { Motor } from './motor'

const ARQUIVO = join(import.meta.dir, '..', 'contexto-fixo.json')
const dataDir = pastaTemporaria('broto-contexto-')
afterAll(() => rmSync(dataDir, { recursive: true, force: true }))

const bytes = (x: unknown) => Buffer.byteLength(typeof x === 'string' ? x : JSON.stringify(x))

/** Um agente com acesso de escrita a tudo, sem memórias, colegas nem apps: só o texto do broto. */
async function pedidoDoAgente(): Promise<Pedido> {
  let pedido: Pedido | undefined
  const provedor: Provedor = {
    async responde(p) {
      pedido ??= p
      return { texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }
    },
  }
  const db = new Banco()
  const p = db.criaPessoa('a@b.c', 'Ana', 'x')
  const w = db.criaWorkspace('Time', p.id)
  const motor = new Motor({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: () => provedor,
    juntaMs: 0,
  })
  const grupos = [...new Set(FERRAMENTAS.map((f) => f.grupo))]
  const agente = db.criaAgente(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: Object.fromEntries(grupos.map((g) => [g, 'escrever'])),
    responsavelId: p.id,
  })
  const conversa = motor.direta(w.id, p.id, agente)
  motor.enfileira(
    db.criaExecucao({ workspaceId: w.id, agenteId: agente.id, conversaId: conversa.id, pedido: 'oi' }),
  )
  await motor.ocioso()
  motor.encerra()
  if (!pedido) throw new Error('o agente não chamou o provedor')
  return pedido
}

test("an agent's fixed context does not grow by accident", async () => {
  const p = await pedidoDoAgente()
  const grupoDe = new Map(FERRAMENTAS.map((f) => [f.nome, f.grupo]))
  const ferramentas: Record<string, number> = {}
  for (const f of p.ferramentas) {
    const g = grupoDe.get(f.nome) ?? 'outras'
    ferramentas[g] = (ferramentas[g] ?? 0) + bytes(f)
  }
  const medido = {
    sistema: bytes(
      p.sistema.replace(
        /, and it already has [^.]*\.( It does not have [^.]*\.)?/,
        ', and it already has PROGRAMS.',
      ),
    ),
    ferramentas: Object.fromEntries(Object.entries(ferramentas).sort(([a], [b]) => a.localeCompare(b))),
    totalFerramentas: Object.values(ferramentas).reduce((s, n) => s + n, 0),
    quantasFerramentas: p.ferramentas.length,
  }
  if (process.env.BROTO_GRAVAR_CONTEXTO) writeFileSync(ARQUIVO, `${JSON.stringify(medido, null, 2)}\n`)
  const guardado = JSON.parse(readFileSync(ARQUIVO, 'utf8'))
  expect(medido).toEqual(guardado)
})
