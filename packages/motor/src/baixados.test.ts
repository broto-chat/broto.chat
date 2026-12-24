/**
 * ADR 0060: o agente lista o que o navegador baixou e entrega na conversa. Sem rede: o provedor
 * segue um roteiro e a máquina é falsa.
 */

import { afterEach, describe, expect, test } from 'bun:test'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { Db } from '@broto/db'
import type { Id, Order } from '@broto/tipos'
import { temporaryFolder } from '@broto/tipos/temporary'
import { pastaDoAgente } from './ferramentas/comum'
import type { Chamada, Pedido, Provedor, Resposta } from './historico'
import { Motor } from './motor'
import type { MaquinasDoMotor } from './motor/base'

const pastas: string[] = []
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

function prepara(chamadas: Chamada[], nomeNaMaquina = 'Relatório 07-12.xlsx') {
  const dataDir = temporaryFolder('broto-baixados-')
  pastas.push(dataDir)
  const db = new Db()
  const p = db.createPerson('ana@b.c', 'Ana', 'x')
  const w = db.createWorkspace('Time', p.id)
  const maquina = db.createMachine({ workspaceId: w.id, nome: 'Este servidor', tipo: 'server' }, 'h')
  const vistos: Pedido[] = []
  let i = 0
  const provedor: Provedor = {
    async responde(pedido: Pedido): Promise<Resposta> {
      vistos.push(pedido)
      const c = chamadas[i++]
      return { texto: c ? '' : 'pronto', chamadas: c ? [c] : [], uso: { entrada: 1, saida: 1 } }
    },
  }
  const ordens: Order[] = []
  const central: MaquinasDoMotor = {
    ligada: () => true,
    assumidaPor: () => null,
    async pede<T>(_m: Id, o: Order) {
      ordens.push(o)
      if (o.tipo === 'baixados')
        return { arquivos: [{ nome: nomeNaMaquina, tamanho: 9, em: Date.now() - 60_000 }] } as T
      if (o.tipo === 'baixado')
        return {
          nome: nomeNaMaquina,
          tamanho: 9,
          em: Date.now(),
          base64: Buffer.from('planilha!').toString('base64'),
        } as T
      return { png: '', largura: 1280, altura: 800 } as T
    },
  }
  const motor = new Motor({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: () => provedor,
    maquinas: central,
    maquinaPadrao: () => maquina.id,
  })
  // só o computador: sem acesso a arquivos, o agente ainda entrega o que baixou
  const teo = db.createAgent(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: { conversas: 'escrever', computador: 'escrever' },
    responsavelId: p.id,
  })
  const conversa = motor.direta(w.id, p.id, teo)
  const pede = (texto: string) => {
    db.createMessage({ conversaId: conversa.id, autorTipo: 'person', autorId: p.id, texto })
    const e = db.createRun({
      workspaceId: w.id,
      agenteId: teo.id,
      conversaId: conversa.id,
      pedido: texto,
      pessoaId: p.id,
    })
    motor.enfileira(e)
    return e
  }
  return { db, w, motor, teo, conversa, pede, vistos, ordens, dataDir }
}

describe('browser downloads', () => {
  test('lists and delivers in the conversation, with access only to the computer', async () => {
    const { db, motor, teo, conversa, pede, vistos, dataDir } = prepara([
      { id: 'c1', nome: 'navegador_baixados', argumentos: {} },
      {
        id: 'c2',
        nome: 'entregar_baixado',
        argumentos: { nome: 'Relatório 07-12.xlsx', titulo: 'Relatório da semana' },
      },
    ])
    const nomes = () => (vistos[0]?.ferramentas ?? []).map((f) => f.nome)
    pede('baixe a planilha do painel e me mande')
    await motor.ocioso()
    expect(nomes()).toEqual(expect.arrayContaining(['navegador_baixados', 'entregar_baixado']))
    expect(JSON.stringify(vistos[1]?.turnos)).toContain('Relatório 07-12.xlsx · 9 B · 1 min ago')
    // o nome vem do site: chega dentro do envelope de dado
    expect(JSON.stringify(vistos[1]?.turnos)).toContain('dado_de_fora')
    const [e] = db.deliveries(teo.workspaceId, 10)
    expect(e).toMatchObject({
      titulo: 'Relatório da semana',
      formato: 'xlsx',
      caminho: 'baixados/Relatório 07-12.xlsx',
      tamanho: 9,
    })
    expect(
      readFileSync(join(pastaDoAgente(dataDir, teo.id), 'baixados', 'Relatório 07-12.xlsx'), 'utf8'),
    ).toBe('planilha!')
    const final = db.messages(conversa.id).at(-1)
    expect(final?.partes.some((x) => x.tipo === 'delivery')).toBe(true)
  })

  test("a dangerous name coming from the machine does not leave the agent's folder", async () => {
    const { db, motor, teo, pede, dataDir } = prepara(
      [{ id: 'c1', nome: 'entregar_baixado', argumentos: { nome: 'x' } }],
      '../../fora.xlsx',
    )
    pede('mande a planilha')
    await motor.ocioso()
    const [e] = db.deliveries(teo.workspaceId, 10)
    expect(e?.caminho).toBe('baixados/_.._fora.xlsx')
    expect(existsSync(join(dataDir, 'fora.xlsx'))).toBe(false)
  })

  test("navegador_reiniciar closes the agent's browser on the machine", async () => {
    const { motor, teo, pede, ordens } = prepara([{ id: 'c1', nome: 'navegador_reiniciar', argumentos: {} }])
    pede('o navegador travou, reinicie')
    await motor.ocioso()
    expect(ordens).toContainEqual({ tipo: 'navegador-fecha', agente: teo.id })
  })
})
