/** ADR 0083: as ferramentas de arquivo trabalham na máquina do agente, onde rodam os comandos. Sem rede. */

import { afterEach, describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/tipos/temporary'
import { FERRAMENTAS } from './ferramentas'
import { ligaCompartilhada } from './motor/roda'

const pastas: string[] = []
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

/** Uma máquina de mentira: um mapa de arquivos e as ordens que recebeu. */
function cena(ligada = true, velha = false) {
  const pasta = temporaryFolder('broto-am-')
  pastas.push(pasta)
  const naMaquina = new Map<string, Buffer>([['projeto/README.md', Buffer.from('# Projeto')]])
  const ordens: Record<string, unknown>[] = []
  const central = {
    ligada: () => ligada,
    assumidaPor: () => null,
    async pede(_id: string, o: Record<string, unknown>) {
      ordens.push(o)
      const c = String(o.caminho)
      if (o.acao === 'listar') return { itens: [{ nome: 'projeto', pasta: true }] }
      if (o.acao === 'ler') {
        const d = naMaquina.get(c)
        if (!d) throw new Error('ENOENT')
        return { base64: d.toString('base64'), tamanho: d.length }
      }
      if (o.acao === 'escrever') {
        naMaquina.set(c, Buffer.from(String(o.base64), 'base64'))
        return { tamanho: 1 }
      }
      if (o.acao === 'buscar' || o.acao === 'achar') {
        if (velha) throw new TypeError('The first argument must be of type string')
        return o.acao === 'buscar'
          ? {
              achados: [{ caminho: 'projeto/README.md', linha: 1, texto: '# Projeto' }],
              cortado: false,
              parou: null,
            }
          : { caminhos: ['projeto/README.md'], cortado: false, parou: null }
      }
      throw new Error('ordem inesperada')
    },
  }
  const partes: unknown[] = []
  const entregas: Record<string, unknown>[] = []
  const ctx = {
    pasta,
    agente: { id: 'a1', workspaceId: 'w1' },
    execucao: { id: 'e1' },
    maquina: { id: 'm1', central },
    partes,
    avisa: () => {},
    db: {
      createDelivery: (e: Record<string, unknown>) => {
        const x = { id: `en${entregas.length}`, ...e }
        entregas.push(x)
        return x
      },
    },
  }
  return { pasta, naMaquina, ordens, ctx, entregas }
}
const roda = (nome: string, ctx: unknown, a: Record<string, unknown>) =>
  // biome-ignore lint/suspicious/noExplicitAny: contexto mínimo, só o que as ferramentas usam
  (FERRAMENTAS.find((f) => f.nome === nome) as any).executa(ctx, a)

describe('file tools with a machine', () => {
  test('list, read and write go to the machine', async () => {
    const c = cena()
    expect(await roda('listar_arquivos', c.ctx, {})).toBe('projeto/')
    expect(await roda('ler_arquivo', c.ctx, { caminho: 'projeto/README.md' })).toBe('# Projeto')
    await roda('escrever_arquivo', c.ctx, { caminho: 'notas.md', conteudo: 'oi' })
    expect(c.naMaquina.get('notas.md')?.toString()).toBe('oi')
    expect(existsSync(join(c.pasta, 'notas.md'))).toBe(false)
    expect(c.ordens.every((o) => o.tipo === 'arquivo' && o.agente === 'a1')).toBe(true)
  })

  test('read in chunks, search and find go to the machine', async () => {
    const c = cena()
    c.naMaquina.set('longo.txt', Buffer.from(Array.from({ length: 50 }, (_, i) => `l${i + 1}`).join('\n')))
    expect(await roda('ler_arquivo', c.ctx, { caminho: 'longo.txt', de_linha: '10', linhas: 2 })).toBe(
      '[lines 10 to 11 of 50]\nl10\nl11\n[continues: ler_arquivo with de_linha 12]',
    )
    expect(await roda('buscar_no_codigo', c.ctx, { padrao: 'Projeto', arquivos: '*.md', contexto: 2 })).toBe(
      'projeto/README.md\n  1: # Projeto',
    )
    expect(c.ordens.at(-1)).toMatchObject({
      acao: 'buscar',
      caminho: '.',
      padrao: 'Projeto',
      arquivos: '*.md',
      contexto: 2,
    })
    expect(await roda('achar_arquivos', c.ctx, { padrao: '**/*.md', pasta: 'projeto' })).toBe(
      'projeto/README.md',
    )
    expect(c.ordens.at(-1)).toMatchObject({ acao: 'achar', caminho: 'projeto', padrao: '**/*.md' })
  })

  test('edit swaps a chunk on the machine and leaves the rest alone', async () => {
    const c = cena()
    c.naMaquina.set('app.ts', Buffer.from('const a = 1\nconst b = 2\n'))
    expect(
      await roda('editar_arquivo', c.ctx, { caminho: 'app.ts', trocar: 'const b = 2', por: 'const b = 3' }),
    ).toBe('Edited app.ts at line 2.')
    expect(c.naMaquina.get('app.ts')?.toString()).toBe('const a = 1\nconst b = 3\n')
    await expect(
      roda('editar_arquivo', c.ctx, { caminho: 'app.ts', trocar: 'const', por: 'let' }),
    ).rejects.toThrow('appears 2 times')
    expect(
      await roda('editar_arquivo', c.ctx, { caminho: 'app.ts', trocar: 'const', por: 'let', todas: true }),
    ).toBe('Edited app.ts: 2 replacements (lines 1, 2).')
  })

  test('machine with an old program: the search says what to do until it updates', async () => {
    const c = cena(true, true)
    await expect(roda('buscar_no_codigo', c.ctx, { padrao: 'x' })).rejects.toThrow(
      'use rodar_comando with grep',
    )
    await expect(roda('achar_arquivos', c.ctx, { padrao: '*.ts' })).rejects.toThrow(
      'it updates when it restarts',
    )
  })

  test('without a machine, search and find look at the server folder', async () => {
    const c = cena()
    const semMaquina = { ...c.ctx, maquina: undefined }
    mkdirSync(join(c.pasta, 'app', 'src'), { recursive: true })
    writeFileSync(join(c.pasta, 'app', 'src', 'index.ts'), 'const nome = "broto"\n')
    expect(await roda('buscar_no_codigo', semMaquina, { padrao: 'broto' })).toBe(
      'app/src/index.ts\n  1: const nome = "broto"',
    )
    expect(await roda('achar_arquivos', semMaquina, { padrao: '*.ts' })).toBe('app/src/index.ts')
    await expect(roda('buscar_no_codigo', semMaquina, { padrao: 'x', pasta: '../fora' })).rejects.toThrow(
      'outside the agent folder',
    )
    expect(c.ordens).toEqual([])
  })

  test('what is not on the machine is read from the server (an attachment that never got there)', async () => {
    const c = cena()
    mkdirSync(join(c.pasta, 'recebidos'), { recursive: true })
    writeFileSync(join(c.pasta, 'recebidos', 'pedido.txt'), 'do servidor')
    expect(await roda('ler_arquivo', c.ctx, { caminho: 'recebidos/pedido.txt' })).toBe('do servidor')
    await expect(roda('ler_arquivo', c.ctx, { caminho: 'nao/existe' })).rejects.toThrow('ENOENT')
  })

  test('deliver brings the file from the machine to the server folder', async () => {
    const c = cena()
    c.naMaquina.set('saida/relatorio.csv', Buffer.from('a,b\n1,2'))
    await roda('entregar', c.ctx, { caminho: 'saida/relatorio.csv', titulo: 'Relatório' })
    expect(readFileSync(join(c.pasta, 'saida/relatorio.csv'), 'utf8')).toBe('a,b\n1,2')
    expect(c.entregas[0]?.formato).toBe('csv')
  })

  test('an outside path is refused before going to the machine; a machine that is off warns', async () => {
    const c = cena()
    await expect(roda('ler_arquivo', c.ctx, { caminho: '../outro/x' })).rejects.toThrow(
      'outside the agent folder',
    )
    expect(c.ordens).toHaveLength(0)
    const d = cena(false)
    await expect(roda('escrever_arquivo', d.ctx, { caminho: 'x', conteudo: 'y' })).rejects.toThrow('is off')
  })
})

test("shared folder on the server: the same place for the team's agents", () => {
  const r = temporaryFolder('broto-comp-')
  pastas.push(r)
  const comum = join(r, 'compartilhadas', 'w1')
  const a = join(r, 'agentes', 'a1')
  const b = join(r, 'agentes', 'b1')
  mkdirSync(a, { recursive: true })
  mkdirSync(b, { recursive: true })
  ligaCompartilhada(comum, a)
  ligaCompartilhada(comum, b)
  writeFileSync(join(a, 'compartilhada', 'dados.csv'), 'x')
  expect(readFileSync(join(b, 'compartilhada', 'dados.csv'), 'utf8')).toBe('x')
})

describe('máquina fora do ar', () => {
  test('a ferramenta espera a máquina e, sem ela, falha com o motivo sem mandar a ordem', async () => {
    const c = cena(false)
    const motivo = "The agent's computer has been offline since 09:12. I tried for 2 minutes."
    const esperas: string[] = []
    Object.assign(c.ctx.maquina.central, {
      async espera(id: string) {
        esperas.push(id)
        throw new Error(motivo)
      },
    })
    await expect(roda('listar_arquivos', c.ctx, {})).rejects.toThrow(motivo)
    expect(esperas).toEqual(['m1'])
    expect(c.ordens).toEqual([])
  })

  test('a máquina que volta durante a espera recebe a ordem', async () => {
    const c = cena(false)
    Object.assign(c.ctx.maquina.central, { espera: async () => {} })
    expect(await roda('listar_arquivos', c.ctx, {})).toBe('projeto/')
  })
  test('a espera pela máquina recebe o sinal de interrupção da execução', async () => {
    const c = cena(false)
    const sinais: (AbortSignal | undefined)[] = []
    Object.assign(c.ctx.maquina.central, {
      async espera(_id: string, sinal?: AbortSignal) {
        sinais.push(sinal)
      },
    })
    const ctrl = new AbortController()
    await roda('listar_arquivos', { ...c.ctx, sinal: ctrl.signal }, {})
    expect(sinais).toEqual([ctrl.signal])
  })
})
