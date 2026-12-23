import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import type { Pedido, Provedor } from './historico'
import { Motor } from './motor'

// Com o disco quase cheio, o servidor trava o motor: o que roda volta para a fila sem virar falha,
// nada novo começa, e ao destravar o trabalho segue de onde parou.

const pastas: string[] = []
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

/** Um provedor que só responde quando liberado, e para quando o sinal aborta. */
function provedorPreso() {
  const pedidos: Pedido[] = []
  let libera = false
  const p: Provedor = {
    async responde(x) {
      pedidos.push(x)
      while (!libera) {
        if (x.sinal?.aborted) throw new Error('abortado')
        await Bun.sleep(5)
      }
      return { texto: 'terminei', chamadas: [], uso: { entrada: 1, saida: 1 } }
    },
  }
  return { p, pedidos, solta: () => (libera = true) }
}

function cena(provedor: Provedor) {
  const dataDir = pastaTemporaria('broto-trava-')
  pastas.push(dataDir)
  const db = new Banco()
  const pessoa = db.criaPessoa('a@b.c', 'Ana', 'x')
  const w = db.criaWorkspace('Time', pessoa.id)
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
  const novo = (nome: string) =>
    db.criaAgente(w.id, {
      nome,
      funcao: 'Dev',
      cor: 'turquoise',
      instrucoes: '',
      provedor: 'claude-code',
      modelo: 'default',
      acessos: {},
      responsavelId: pessoa.id,
    })
  return { db, w, pessoa, motor, novo }
}

const ate = async (f: () => boolean, ms = 3000) => {
  const fim = Date.now() + ms
  while (!f()) {
    if (Date.now() > fim) throw new Error('did not happen in time')
    await Bun.sleep(5)
  }
}

describe('engine lock (disk almost full)', () => {
  test('what is running goes back to the queue without failing, nothing new starts, and unlocking resumes', async () => {
    const prov = provedorPreso()
    const { db, w, motor, novo, pessoa } = cena(prov.p)
    const lia = novo('Lia')
    const bruno = novo('Bruno')
    const conv = motor.direta(w.id, pessoa.id, lia)
    const e = db.criaExecucao({ workspaceId: w.id, agenteId: lia.id, conversaId: conv.id, pedido: 'testa' })
    motor.enfileira(e)
    await ate(() => db.execucao(e.id)?.estado === 'running' && prov.pedidos.length === 1)

    const paradas = motor.travar('disco quase cheio')
    expect(paradas.map((x) => x.id)).toEqual([e.id])
    expect(db.execucao(e.id)?.estado).toBe('queued')
    // travar de novo não faz nada
    expect(motor.travar('de novo')).toEqual([])

    // chega trabalho novo: espera, sem começar
    const conv2 = motor.direta(w.id, pessoa.id, bruno)
    motor.recebe({
      workspaceId: w.id,
      agenteId: bruno.id,
      tipo: 'message',
      conversaId: conv2.id,
      texto: 'oi',
      chave: 'mensagem:x',
    })
    await Bun.sleep(60)
    expect(prov.pedidos).toHaveLength(1)
    expect(db.execucao(e.id)?.estado).toBe('queued')
    expect(db.execucoes(w.id, {}).filter((x) => x.agenteId === bruno.id)).toHaveLength(0)
    // nada virou falha nem parada
    expect(db.execucoes(w.id, {}).some((x) => x.estado === 'failed' || x.estado === 'stopped')).toBe(false)

    prov.solta()
    expect(motor.destravar()).toBe(true)
    expect(motor.destravar()).toBe(false)
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('ready')
    expect(db.execucoes(w.id, {}).find((x) => x.agenteId === bruno.id)?.estado).toBe('ready')
  })
})
