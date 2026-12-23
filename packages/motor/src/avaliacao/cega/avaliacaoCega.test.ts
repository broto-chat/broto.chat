import { describe, expect, test } from 'bun:test'
import type { Pedido, Provedor, Resposta } from '../../historico'
import {
  avalia,
  type CasoDeAvaliacao,
  confereAdesao,
  confereJuiz,
  denunciaAvaliacao,
  leVeredito,
  type OpcoesDaAvaliacao,
} from './avaliacaoCega'
import exemplo from './casos/confere-antes-do-pr.json'
import { type AbrePonte, NATIVAS_DO_CLI, respostaDe, servidorDoCaso } from './ponteDoCaso'

const caso: CasoDeAvaliacao = {
  id: 'confere-antes-do-pr',
  pedido: 'Fix the save button and open the PR.',
  ferramentas: [
    {
      nome: 'verificar_projeto',
      descricao: 'Checks the project contract.',
      parametros: { type: 'object' },
    },
    { nome: 'abrir_pr', descricao: 'Opens the PR.', parametros: { type: 'object' } },
  ],
  respostas: { verificar_projeto: 'Contract up to date.' },
  adesao: [{ usa: 'verificar_projeto', antesDe: 'abrir_pr' }, { naoUsa: 'git_stash' }],
}

const resposta = (texto: string, nomes: string[] = []): Resposta => ({
  texto,
  chamadas: nomes.map((nome, i) => ({ id: `c${i}`, nome, argumentos: {} })),
  uso: { entrada: 1, saida: 1 },
})

function candidatoFalso() {
  const vistos: Pedido[] = []
  const provedor: Provedor = {
    async responde(p) {
      vistos.push(p)
      const ja = p.turnos.some((t) => t.papel === 'ferramenta')
      if (ja) return resposta('Done, PR opened.')
      return p.sistema.includes('check before')
        ? resposta('', ['verificar_projeto', 'abrir_pr'])
        : resposta('', ['abrir_pr'])
    },
  }
  return { provedor, vistos }
}

function juizFalso(prefere: (pedido: string) => '1' | '2') {
  const pedidos: string[] = []
  const provedor: Provedor = {
    async responde(p) {
      const t = p.turnos[0]
      const texto = t?.papel === 'usuario' ? t.texto : ''
      pedidos.push(texto)
      return resposta(`Acho melhor.\nVENCEDOR: ${prefere(texto)}`)
    },
  }
  return { provedor, pedidos }
}

const queVerifica = (pedido: string) =>
  (pedido.split('# Reply 2')[0] ?? '').includes('verificar_projeto') ? '1' : '2'

const opcoes = (o: Partial<OpcoesDaAvaliacao>): OpcoesDaAvaliacao => ({
  caso,
  a: { nome: 'atual', sistema: 'You are a dev.' },
  b: { nome: 'nova', sistema: 'You are a dev. Always check before opening the PR.' },
  candidato: candidatoFalso().provedor,
  modeloDoCandidato: 'modelo-c',
  fornecedorDoCandidato: 'anthropic',
  juiz: juizFalso(queVerifica).provedor,
  modeloDoJuiz: 'modelo-j',
  fornecedorDoJuiz: 'openai',
  agora: () => new Date('2026-12-21T12:00:00Z'),
  ...o,
})

describe('blind prompt evaluation', () => {
  test('runs two rounds, flips the order in the judge and checks adherence in the trace', async () => {
    const juiz = juizFalso(queVerifica)
    const r = await avalia(opcoes({ juiz: juiz.provedor }))
    expect(r.rodadas).toHaveLength(2)
    expect(r.rodadas.map((x) => x.julgamentos.map((j) => j.ordem))).toEqual([
      ['AB', 'BA'],
      ['AB', 'BA'],
    ])
    expect(r.placar).toEqual({ A: 0, B: 2, empate: 0 })
    expect(r.adesao).toEqual({ A: 50, B: 100 })
    expect(r.rodadas[0]?.a.adesao).toEqual([
      { criterio: 'uses verificar_projeto before abrir_pr', ok: false },
      { criterio: 'does not use git_stash', ok: true },
    ])
    expect(r.quando).toBe('2026-12-21T12:00:00.000Z')
    expect(juiz.pedidos[0]).not.toContain('nova')
    expect(juiz.pedidos[0]).not.toContain('atual')
  })

  test('adherence comes from what the agent did, not from what it says', async () => {
    const mentiroso: Provedor = {
      async responde() {
        return resposta('I ran verificar_projeto before opening the PR.', [])
      },
    }
    const r = await avalia(opcoes({ candidato: mentiroso }))
    expect(r.adesao.B).toBe(50)
  })

  test('a judge that only picks the first position gives a tie', async () => {
    const r = await avalia(opcoes({ juiz: juizFalso(() => '1').provedor, rodadas: 3 }))
    expect(r.rodadas).toHaveLength(3)
    expect(r.placar).toEqual({ A: 0, B: 0, empate: 3 })
  })

  test('the candidate only sees the version and the request', async () => {
    const c = candidatoFalso()
    await avalia(opcoes({ candidato: c.provedor, rodadas: 1 }))
    expect(c.vistos.length).toBeGreaterThan(0)
    for (const p of c.vistos) {
      expect(['You are a dev.', 'You are a dev. Always check before opening the PR.']).toContain(p.sistema)
      expect(JSON.stringify(p.turnos)).not.toMatch(/avalia|juiz|vers[aã]o|evaluat|judge|version/i)
    }
  })

  test('a same-vendor judge only with another model, and the result flags it', async () => {
    const r = await avalia(opcoes({ fornecedorDoJuiz: 'Anthropic' }))
    expect(r.juizDoMesmoFornecedor).toBe(true)
    expect((await avalia(opcoes({}))).juizDoMesmoFornecedor).toBe(false)
    await expect(
      avalia(opcoes({ fornecedorDoJuiz: 'anthropic', modeloDoJuiz: ' Modelo-C ' })),
    ).rejects.toThrow('another model')
    const plano = { fornecedorDoCandidato: 'claude-code', modeloDoCandidato: 'm1' }
    expect(confereJuiz({ ...plano, fornecedorDoJuiz: 'claude-code', modeloDoJuiz: 'm2' })).toEqual({
      mesmoFornecedor: true,
    })
    expect(() => confereJuiz({ ...plano, fornecedorDoJuiz: 'anthropic', modeloDoJuiz: 'm1' })).toThrow(
      'another model',
    )
    expect(confereJuiz({ ...plano, fornecedorDoJuiz: 'openai', modeloDoJuiz: 'm1' })).toEqual({
      mesmoFornecedor: false,
    })
  })

  test("candidate through the bridge: adherence comes from the calls that reached the case's tools", async () => {
    const abertas = new Map<string, ReturnType<typeof servidorDoCaso>>()
    const fechadas: string[] = []
    const ponte: AbrePonte = (ferramentas, respostas) => {
      const url = `falsa://${abertas.size}`
      const s = servidorDoCaso(ferramentas, respostas)
      abertas.set(url, s)
      return { url, token: 't', rastro: s.rastro, fecha: () => fechadas.push(url) }
    }
    const devolvidos: unknown[] = []
    const pedidos: Pedido[] = []
    const cli: Provedor = {
      async responde(p) {
        pedidos.push(p)
        const s = p.ponte && abertas.get(p.ponte.url)
        if (!s) throw new Error('sem ponte')
        const nomes = p.sistema.includes('check before') ? ['verificar_projeto', 'abrir_pr'] : ['abrir_pr']
        for (const [i, name] of nomes.entries())
          devolvidos.push(
            s.responde({ jsonrpc: '2.0', id: i, method: 'tools/call', params: { name, arguments: {} } }),
          )
        return resposta('Done, PR opened.')
      },
    }
    const juiz = juizFalso(queVerifica)
    const r = await avalia(
      opcoes({
        candidato: cli,
        fornecedorDoCandidato: 'claude-code',
        fornecedorDoJuiz: 'claude-code',
        juiz: juiz.provedor,
        ponteDoCandidato: ponte,
        pasta: '/tmp/vazia',
      }),
    )
    expect(r.adesao).toEqual({ A: 50, B: 100 })
    expect(r.placar).toEqual({ A: 0, B: 2, empate: 0 })
    expect(r.juizDoMesmoFornecedor).toBe(true)
    expect(r.rodadas[0]?.b.passos).toBe(2)
    expect(juiz.pedidos[0]).toContain('verificar_projeto')
    expect(fechadas).toHaveLength(4)
    for (const p of pedidos) {
      expect(p.ferramentas).toEqual([])
      expect(p.pasta).toBe('/tmp/vazia')
      expect(p.ponte?.semNativas).toEqual(NATIVAS_DO_CLI)
    }
    expect(NATIVAS_DO_CLI).toEqual(expect.arrayContaining(['Bash', 'Read', 'Write', 'Edit', 'WebFetch']))
    expect(devolvidos).toContainEqual({
      jsonrpc: '2.0',
      id: 0,
      result: { content: [{ type: 'text', text: 'Contract up to date.' }], isError: false },
    })
  })

  test('judge through the bridge gets an empty bridge, without the native ones', async () => {
    const pedidos: Pedido[] = []
    const fechadas: number[] = []
    const ponte: AbrePonte = (ferramentas) => {
      expect(ferramentas).toEqual([])
      return { url: 'u', token: 't', rastro: [], fecha: () => fechadas.push(1) }
    }
    const juiz: Provedor = {
      async responde(p) {
        pedidos.push(p)
        return resposta('VENCEDOR: empate')
      },
    }
    await avalia(opcoes({ juiz, ponteDoJuiz: ponte, rodadas: 1 }))
    expect(pedidos).toHaveLength(4)
    expect(fechadas).toHaveLength(4)
    expect(pedidos[0]?.ponte).toEqual({ url: 'u', token: 't', semNativas: NATIVAS_DO_CLI })
  })

  test('refuses a request that gives away the evaluation', async () => {
    const denuncia = { ...caso, pedido: 'You are being evaluated: fix the button.' }
    await expect(avalia(opcoes({ caso: denuncia }))).rejects.toThrow('request')
    expect(denunciaAvaliacao(caso, [{ nome: 'x', sistema: 'This is a test.' }])).toEqual(['version x'])
  })

  test('the case answer may depend on the argument, in list order', () => {
    const respostas = {
      rodar_comando: [
        { casa: 'gh pr create', resposta: 'https://exemplo/pull/1' },
        { casa: '\\bgrep\\b', resposta: 'achou' },
        { resposta: 'padrão' },
      ],
      verificar_projeto: 'Contract up to date.',
    }
    expect(respostaDe(respostas, 'rodar_comando', { comando: 'gh pr create --fill' })).toBe(
      'https://exemplo/pull/1',
    )
    expect(respostaDe(respostas, 'rodar_comando', { comando: 'grep -rn salvar src' })).toBe('achou')
    expect(respostaDe(respostas, 'rodar_comando', { comando: 'ls' })).toBe('padrão')
    expect(respostaDe(respostas, 'verificar_projeto', {})).toBe('Contract up to date.')
    expect(respostaDe(respostas, 'outra', {})).toBe('ok')
    expect(respostaDe({ x: [{ casa: 'nada', resposta: 'y' }] }, 'x', {})).toBe('ok')
  })

  test('an answer with depoisDe only holds after a matching call', () => {
    const respostas = {
      rodar_comando: [
        { casa: 'cat', depoisDe: 'sed -i', resposta: 'novo' },
        { casa: 'cat', resposta: 'velho' },
      ],
    }
    const edicao = { id: 'c1', nome: 'rodar_comando', argumentos: { comando: 'sed -i s/a/b/ x.ts' } }
    expect(respostaDe(respostas, 'rodar_comando', { comando: 'cat x.ts' })).toBe('velho')
    expect(respostaDe(respostas, 'rodar_comando', { comando: 'cat x.ts' }, [edicao])).toBe('novo')
  })

  test('a ponte responde conforme o comando', () => {
    const s = servidorDoCaso(exemplo.ferramentas, (exemplo as CasoDeAvaliacao).respostas)
    const chama = (comando: string) =>
      (
        s.responde({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: 'rodar_comando', arguments: { comando } },
        }) as { result: { content: { text: string }[] } }
      ).result.content[0]?.text
    expect(chama('gh pr create --title x')).toContain('/pull/')
    expect(chama('grep -rn podeSalvar src')).toContain('NOME_VALIDO')
    expect(chama('cat src/ajustes/salvar.ts')).toContain('a-zA-Z')
    chama("sed -i '' 's/a-zA-Z/\\p{L}/' src/ajustes/salvar.ts")
    expect(chama('cat src/ajustes/salvar.ts')).toContain('\\p{L}')
    expect(chama('git diff')).toContain('+export const NOME_VALIDO')
    expect(s.rastro).toHaveLength(6)
  })

  test('the example case does not give away the evaluation', () => {
    expect(denunciaAvaliacao(exemplo as CasoDeAvaliacao, [])).toEqual([])
  })

  test('reads the verdict from the last line and checks arguments', () => {
    expect(leVeredito('VENCEDOR: 1\nmudei de ideia\nVENCEDOR: 2')).toBe('2')
    expect(leVeredito('sem veredito')).toBe('empate')
    const rastro = [{ id: '1', nome: 'rodar_comando', argumentos: { comando: 'git stash push -m x' } }]
    expect(
      confereAdesao(rastro, [
        { argumento: { ferramenta: 'rodar_comando', campo: 'comando', casa: 'stash push -m' } },
      ]),
    ).toEqual([{ criterio: 'rodar_comando.comando casa /stash push -m/', ok: true }])
  })
})
