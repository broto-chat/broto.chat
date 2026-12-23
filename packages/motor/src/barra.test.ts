import { describe, expect, test } from 'bun:test'
import {
  Barra,
  COMANDOS_BARRA,
  comandosDisponiveis,
  executaSemOk,
  type GanchosBarra,
  leTexto,
  type PedidoBarra,
} from './barra'

const base: PedidoBarra = {
  chave: 'k1',
  pessoa: 'ana',
  texto: '/pausar',
  tela: 'conversa',
  permissoes: ['ver', 'conversar'],
  origem: 'barra',
}

function monta() {
  const chamadas = { executa: 0, cartao: 0, seiva: 0, rastro: [] as string[] }
  const g: GanchosBarra = {
    executa: async () => (chamadas.executa++, { estado: 'feito' }),
    criaCartao: async () => (chamadas.cartao++, 'c1'),
    enviaASeiva: async () => (chamadas.seiva++, { estado: 'pedido' }),
    registra: (p, r) => chamadas.rastro.push(`${p.origem}:${p.texto}:${r.estado}`),
  }
  return { barra: new Barra(g), chamadas }
}

describe('barra', () => {
  test('filters by screen and permission', () => {
    expect(
      comandosDisponiveis('conversa', ['ver', 'conversar', 'maquinas']).map((c) => c.nome),
    ).not.toContain('assumir')
    expect(comandosDisponiveis('maquinas', ['maquinas']).map((c) => c.nome)).toEqual(['assumir'])
  })
  test('the same key does not duplicate the effect', async () => {
    const { barra, chamadas } = monta()
    await Promise.all([barra.executa(base), barra.executa(base)])
    await barra.executa(base)
    expect(chamadas.executa).toBe(1)
    expect(chamadas.rastro.length).toBe(1)
  })
  test('a command that asks for ok yields a card and does not execute', async () => {
    const { barra, chamadas } = monta()
    const r = await barra.executa({ ...base, texto: '/assumir', tela: 'maquinas', permissoes: ['maquinas'] })
    expect(r).toEqual({ estado: 'pede_ok', cartaoId: 'c1' })
    expect(chamadas.executa).toBe(0)
  })
  test('without permission it refuses and free text goes to Seiva', async () => {
    const { barra, chamadas } = monta()
    expect((await barra.executa({ ...base, chave: 'k2', permissoes: ['ver'] })).estado).toBe('recusado')
    expect((await barra.executa({ ...base, chave: 'k3', texto: 'oi Seiva' })).estado).toBe('pedido')
    expect(chamadas.seiva).toBe(1)
    expect(chamadas.rastro[0]).toContain('barra:')
  })
  test('key does not collide when the person has colons', async () => {
    const { barra, chamadas } = monta()
    await barra.executa({ ...base, pessoa: 'a:b', chave: 'c' })
    await barra.executa({ ...base, pessoa: 'a', chave: 'b:c' })
    expect(chamadas.executa).toBe(2)
  })
  test('the same key with a different request is refused', async () => {
    const { barra, chamadas } = monta()
    await barra.executa(base)
    const r = await barra.executa({ ...base, texto: '/continuar' })
    expect(r.estado).toBe('recusado')
    expect(chamadas.executa).toBe(1)
  })
  test('a hook error does not leak and is not stored; recording that it fails does not reject', async () => {
    let falha = true
    const detalhes: unknown[] = []
    const barra = new Barra({
      executa: async () => {
        if (falha) throw new Error('segredo interno')
        return { estado: 'feito' }
      },
      criaCartao: async () => 'c',
      enviaASeiva: async () => ({ estado: 'pedido' }),
      registra: () => {
        throw new Error('rastro fora')
      },
      erro: (e) => detalhes.push(e),
    })
    const r = await barra.executa(base)
    expect(r).toEqual({ estado: 'recusado', motivo: 'That did not work. Try again' })
    expect(detalhes.length).toBe(2)
    falha = false
    expect((await barra.executa(base)).estado).toBe('feito')
  })
  test('executaSemOk refuses a command that asks for ok', async () => {
    const { chamadas } = monta()
    const assumir = COMANDOS_BARRA.find((c) => c.nome === 'assumir')
    if (!assumir) throw new Error('sem assumir')
    const g: GanchosBarra = {
      executa: async () => (chamadas.executa++, { estado: 'feito' }),
      criaCartao: async () => 'c',
      enviaASeiva: async () => ({ estado: 'pedido' }),
      registra: () => {},
    }
    expect((await executaSemOk(g, assumir, '', base)).estado).toBe('recusado')
    expect(chamadas.executa).toBe(0)
  })
  test('argument keeps uppercase and secret is filtered in the trace', async () => {
    const l = leTexto('/ir Maquina-ABC', comandosDisponiveis('conversa', ['ver']))
    expect(l.tipo === 'comando' && l.argumento).toBe('Maquina-ABC')
    const { barra, chamadas } = monta()
    await barra.executa({ ...base, chave: 'k9', texto: 'use sk-abcdefghijklmnop123' })
    expect(chamadas.rastro[0]).toContain('[segredo]')
    expect(chamadas.rastro[0]).not.toContain('sk-abc')
  })
  test('secret is filtered before going to Seiva', async () => {
    let recebido = ''
    const barra = new Barra({
      executa: async () => ({ estado: 'feito' }),
      criaCartao: async () => 'c',
      enviaASeiva: async (texto, p) => {
        recebido = `${texto}|${p.texto}`
        return { estado: 'pedido' }
      },
      registra: () => {},
    })
    await barra.executa({ ...base, texto: 'use ghp_abcdefghijklmnopqrstuvwx' })
    expect(recebido).toBe('use [segredo]|use [segredo]')
  })
  test('an error hook that fails does not bring the request down', async () => {
    const barra = new Barra({
      executa: async () => {
        throw new Error('fora')
      },
      criaCartao: async () => 'c',
      enviaASeiva: async () => ({ estado: 'pedido' }),
      registra: () => {},
      erro: () => {
        throw new Error('rastro fora')
      },
    })
    expect(await barra.executa(base)).toEqual({ estado: 'recusado', motivo: 'That did not work. Try again' })
  })
})
