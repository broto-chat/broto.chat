import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { ErroDeConta } from './erroDeConta'
import type { Chamada, Pedido, Provedor, Resposta } from './historico'
import { Motor } from './motor'

// A segunda rodada do time no Mac (17/12/2026): a PM sem como mover tarefa, a reconexão da conta
// derrubando os 4 devs que ela acabava de chamar, e cada queda do servidor deixando uma linha
// "o motor foi reiniciado" por agente.

const pastas: string[] = []
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

type Passo = (p: Pedido) => Resposta | Promise<Resposta>
function roteiro(respostas: Passo[]): Provedor & { pedidos: Pedido[] } {
  const pedidos: Pedido[] = []
  return {
    pedidos,
    async responde(p) {
      pedidos.push({ ...p, turnos: structuredClone(p.turnos) })
      const r = respostas[Math.min(pedidos.length - 1, respostas.length - 1)]
      return r ? r(p) : { texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }
    },
  }
}
const fala = (texto: string) => () => ({ texto, chamadas: [], uso: { entrada: 1, saida: 1 } })
const chama = (nome: string, argumentos: Record<string, unknown>) => (): Resposta => ({
  texto: '',
  chamadas: [{ id: `c${Math.random().toString(36).slice(2, 7)}`, nome, argumentos } as Chamada],
  uso: { entrada: 1, saida: 1 },
})
const desconectada = () => {
  throw new ErroDeConta('conta_desconectada', 'Claude Code', 'not logged in')
}

function cena(provedor: Provedor) {
  const dataDir = pastaTemporaria('broto-robusto-')
  pastas.push(dataDir)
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
  const novo = (nome: string, tarefas: 'ler' | 'escrever' = 'escrever') =>
    db.criaAgente(w.id, {
      nome,
      funcao: 'PM',
      cor: 'turquoise',
      instrucoes: '',
      provedor: 'claude-code',
      modelo: 'default',
      acessos: { tarefas },
      responsavelId: p.id,
    })
  const agente = novo('Paula')
  const conversa = motor.direta(w.id, p.id, agente)
  return { db, p, w, motor, agente, conversa, novo }
}

const textos = (db: Banco, conversaId: string) =>
  db
    .mensagens(conversaId)
    .filter((m) => m.autorTipo === 'agent')
    .map((m) => m.texto)

describe('a PM move o quadro', () => {
  test('muda estado, dono e prioridade, arquiva a repetida, e o motivo vira comentário', async () => {
    const prov = roteiro([
      chama('mover_tarefa', { numero: 1, estado: 'done', motivo: 'entrou na main pelo PR #701' }),
      chama('mover_tarefa', { numero: 2, dono: 'Bruno', prioridade: 'high', motivo: 'triagem de hoje' }),
      chama('mover_tarefa', { numero: 3, arquivar: true, motivo: 'repete a #2' }),
      chama('mover_tarefa', { numero: 2, dono: 'Ninguém Existe', motivo: 'x' }),
      fala('movi'),
    ])
    const { db, w, motor, agente, conversa, novo } = cena(prov)
    const bruno = novo('Bruno')
    const t1 = db.criaTarefa({ workspaceId: w.id, titulo: 'Ler o quadro', descricao: '' })
    const t2 = db.criaTarefa({
      workspaceId: w.id,
      titulo: 'Erro de conta',
      descricao: '',
      agenteId: agente.id,
    })
    const t3 = db.criaTarefa({ workspaceId: w.id, titulo: 'Erro de conta (cópia)', descricao: '' })
    motor.enfileira(
      db.criaExecucao({ workspaceId: w.id, agenteId: agente.id, conversaId: conversa.id, pedido: 'triagem' }),
    )
    await motor.ocioso()
    expect(db.tarefa(t1.id)?.estado).toBe('done')
    expect(db.tarefa(t1.id)?.comentarios.at(-1)?.texto).toBe(
      'state: to do → done. Reason: entrou na main pelo PR #701',
    )
    expect(db.tarefa(t2.id)?.agenteId).toBe(bruno.id)
    expect(db.tarefa(t2.id)?.prioridade).toBe('high')
    expect(db.tarefa(t2.id)?.comentarios.at(-1)?.texto).toContain(
      'owner: Paula → Bruno; priority: normal → high',
    )
    expect(db.tarefa(t3.id)?.arquivada).toBe(true)
    expect(JSON.stringify(prov.pedidos.at(-1)?.turnos)).toContain('there is no agent called Ninguém Existe')
  })

  test('with read-only tasks, there is no mover_tarefa', async () => {
    const prov = roteiro([fala('ok')])
    const { db, w, p, motor, novo } = cena(prov)
    const leitor = novo('Lodi', 'ler')
    const c = motor.direta(w.id, p.id, leitor)
    motor.enfileira(
      db.criaExecucao({ workspaceId: w.id, agenteId: leitor.id, conversaId: c.id, pedido: 'oi' }),
    )
    await motor.ocioso()
    const nomes = (prov.pedidos[0]?.ferramentas ?? []).map((f) => f.nome)
    expect(nomes).toContain('ver_quadro')
    expect(nomes).not.toContain('mover_tarefa')
  })
})

describe('conta de IA reconectando', () => {
  test('the run waits in the queue and resumes when the account returns, with a single notice for whoever asked', async () => {
    const prov = roteiro([desconectada, desconectada, fala('feito')])
    const { db, w, motor, agente, conversa } = cena(prov)
    const e = db.criaExecucao({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      pedido: 'oi',
    })
    motor.enfileira(e)
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('queued')
    expect(db.execucao(e.id)?.tentarEm ?? 0).toBeGreaterThan(Date.now() + 60_000)
    for (let i = 0; i < 2; i++) {
      db.atualizaExecucao(e.id, { tentarEm: Date.now() - 1 })
      motor.enfileira()
      await motor.ocioso()
    }
    expect(db.execucao(e.id)?.estado).toBe('ready')
    const ditos = textos(db, conversa.id)
    expect(ditos.filter((t) => t.includes('está desconectada'))).toHaveLength(1)
    expect(ditos.at(-1)).toBe('feito')
    // nenhuma bolha de erro na conversa
    expect(db.mensagens(conversa.id).some((m) => m.partes.some((x) => x.tipo === 'error'))).toBe(false)
  })

  test('retorno marcado espera calado', async () => {
    const prov = roteiro([desconectada, fala('feito')])
    const { db, w, motor, agente, conversa } = cena(prov)
    const r = db.criaRotina({
      workspaceId: w.id,
      agenteId: agente.id,
      nome: 'Retorno',
      quando: 'once',
      instrucao: 'confira',
      conversaId: conversa.id,
      proximaEm: Date.now() + 3_600_000,
    })
    const e = db.criaExecucao({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      rotinaId: r.id,
      pedido: 'confira',
    })
    motor.enfileira(e)
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('queued')
    expect(textos(db, conversa.id)).toEqual([])
  })
})

describe('engine crash', () => {
  test('the return stays in the trace; in the conversation, only for whoever asked and only once', async () => {
    const prov = roteiro([
      () =>
        new Promise<Resposta>(() => {
          // nunca responde: a execução segue "rodando" até a queda simulada
        }),
    ])
    const { db, w, motor, agente, conversa } = cena(prov)
    const r = db.criaRotina({
      workspaceId: w.id,
      agenteId: agente.id,
      nome: 'Retorno',
      quando: 'once',
      instrucao: 'confira',
      conversaId: conversa.id,
      proximaEm: Date.now() + 3_600_000,
    })
    const daPessoa = db.criaExecucao({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      pedido: 'oi',
    })
    const doRetorno = db.criaExecucao({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      rotinaId: r.id,
      pedido: 'confira',
    })
    // as duas "caíram": rodando, sem dono e sem lease
    const cai = () => {
      for (const e of [daPessoa, doRetorno]) db.atualizaExecucao(e.id, { estado: 'running' })
      motor.bate()
    }
    cai()
    cai()
    const ditos = textos(db, conversa.id).filter((t) => t.includes('motor foi reiniciado'))
    expect(ditos).toHaveLength(1)
    for (const e of [daPessoa, doRetorno])
      expect(db.execucao(e.id)?.passos.filter((p) => p.texto.includes('motor foi reiniciado')).length).toBe(2)
    motor.encerra()
  })
})
