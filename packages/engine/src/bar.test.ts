import { describe, expect, test } from 'bun:test'
import {
  availableCommands,
  BAR_COMMANDS,
  Bar,
  type BarHooks,
  type BarRequest,
  readText,
  runWithoutOk,
} from './bar'

const base: BarRequest = {
  chave: 'k1',
  pessoa: 'ana',
  texto: '/pausar',
  tela: 'conversa',
  permissoes: ['ver', 'conversar'],
  origem: 'barra',
}

function build() {
  const calls = { executa: 0, cartao: 0, seiva: 0, rastro: [] as string[] }
  const g: BarHooks = {
    executa: async () => (calls.executa++, { estado: 'feito' }),
    criaCartao: async () => (calls.cartao++, 'c1'),
    enviaASeiva: async () => (calls.seiva++, { estado: 'pedido' }),
    registra: (p, r) => calls.rastro.push(`${p.origem}:${p.texto}:${r.estado}`),
  }
  return { barra: new Bar(g), chamadas: calls }
}

describe('barra', () => {
  test('filters by screen and permission', () => {
    expect(availableCommands('conversa', ['ver', 'conversar', 'maquinas']).map((c) => c.nome)).not.toContain(
      'assumir',
    )
    expect(availableCommands('maquinas', ['maquinas']).map((c) => c.nome)).toEqual(['assumir'])
  })
  test('the same key does not duplicate the effect', async () => {
    const { barra, chamadas } = build()
    await Promise.all([barra.execute(base), barra.execute(base)])
    await barra.execute(base)
    expect(chamadas.executa).toBe(1)
    expect(chamadas.rastro.length).toBe(1)
  })
  test('a command that asks for ok yields a card and does not execute', async () => {
    const { barra, chamadas } = build()
    const r = await barra.execute({ ...base, texto: '/assumir', tela: 'maquinas', permissoes: ['maquinas'] })
    expect(r).toEqual({ estado: 'pede_ok', cartaoId: 'c1' })
    expect(chamadas.executa).toBe(0)
  })
  test('without permission it refuses and free text goes to Seiva', async () => {
    const { barra, chamadas } = build()
    expect((await barra.execute({ ...base, chave: 'k2', permissoes: ['ver'] })).estado).toBe('recusado')
    expect((await barra.execute({ ...base, chave: 'k3', texto: 'oi Seiva' })).estado).toBe('pedido')
    expect(chamadas.seiva).toBe(1)
    expect(chamadas.rastro[0]).toContain('barra:')
  })
  test('key does not collide when the person has colons', async () => {
    const { barra, chamadas } = build()
    await barra.execute({ ...base, pessoa: 'a:b', chave: 'c' })
    await barra.execute({ ...base, pessoa: 'a', chave: 'b:c' })
    expect(chamadas.executa).toBe(2)
  })
  test('the same key with a different request is refused', async () => {
    const { barra, chamadas } = build()
    await barra.execute(base)
    const r = await barra.execute({ ...base, texto: '/continuar' })
    expect(r.estado).toBe('recusado')
    expect(chamadas.executa).toBe(1)
  })
  test('a hook error does not leak and is not stored; recording that it fails does not reject', async () => {
    let failure = true
    const details: unknown[] = []
    const bar = new Bar({
      executa: async () => {
        if (failure) throw new Error('segredo interno')
        return { estado: 'feito' }
      },
      criaCartao: async () => 'c',
      enviaASeiva: async () => ({ estado: 'pedido' }),
      registra: () => {
        throw new Error('rastro fora')
      },
      erro: (e) => details.push(e),
    })
    const r = await bar.execute(base)
    expect(r).toEqual({ estado: 'recusado', motivo: 'That did not work. Try again' })
    expect(details.length).toBe(2)
    failure = false
    expect((await bar.execute(base)).estado).toBe('feito')
  })
  test('runWithoutOk refuses a command that asks for ok', async () => {
    const { chamadas } = build()
    const assume = BAR_COMMANDS.find((c) => c.nome === 'assumir')
    if (!assume) throw new Error('sem assumir')
    const g: BarHooks = {
      executa: async () => (chamadas.executa++, { estado: 'feito' }),
      criaCartao: async () => 'c',
      enviaASeiva: async () => ({ estado: 'pedido' }),
      registra: () => {},
    }
    expect((await runWithoutOk(g, assume, '', base)).estado).toBe('recusado')
    expect(chamadas.executa).toBe(0)
  })
  test('argument keeps uppercase and secret is filtered in the trace', async () => {
    const l = readText('/ir Maquina-ABC', availableCommands('conversa', ['ver']))
    expect(l.tipo === 'comando' && l.argumento).toBe('Maquina-ABC')
    const { barra, chamadas } = build()
    await barra.execute({ ...base, chave: 'k9', texto: 'use sk-abcdefghijklmnop123' })
    expect(chamadas.rastro[0]).toContain('[segredo]')
    expect(chamadas.rastro[0]).not.toContain('sk-abc')
  })
  test('secret is filtered before going to Seiva', async () => {
    let received = ''
    const bar = new Bar({
      executa: async () => ({ estado: 'feito' }),
      criaCartao: async () => 'c',
      enviaASeiva: async (text, p) => {
        received = `${text}|${p.texto}`
        return { estado: 'pedido' }
      },
      registra: () => {},
    })
    await bar.execute({ ...base, texto: 'use ghp_abcdefghijklmnopqrstuvwx' })
    expect(received).toBe('use [segredo]|use [segredo]')
  })
  test('an error hook that fails does not bring the request down', async () => {
    const bar = new Bar({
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
    expect(await bar.execute(base)).toEqual({ estado: 'recusado', motivo: 'That did not work. Try again' })
  })
})
