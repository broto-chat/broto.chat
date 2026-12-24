import { describe, expect, test } from 'bun:test'
import type { Provider, RequestRecord, ResponseRecord } from '../../history'
import { CLI_NATIVE, caseServer, type OpenBridge, responseOf } from './caseBridge'
import exemplo from './cases/check-pr-before.json'
import {
  checkAdherence,
  checkJudge,
  type EvaluationCase,
  type EvaluationOptions,
  evaluate,
  readVerdict,
  reportEvaluation,
} from './cegaEvaluation'

const caseValue: EvaluationCase = {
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

const response = (text: string, names: string[] = []): ResponseRecord => ({
  texto: text,
  chamadas: names.map((name, i) => ({ id: `c${i}`, nome: name, argumentos: {} })),
  uso: { entrada: 1, saida: 1 },
})

function fakeCandidate() {
  const seen: RequestRecord[] = []
  const provider: Provider = {
    async responde(p) {
      seen.push(p)
      const already = p.turnos.some((t) => t.papel === 'ferramenta')
      if (already) return response('Done, PR opened.')
      return p.sistema.includes('check before')
        ? response('', ['verificar_projeto', 'abrir_pr'])
        : response('', ['abrir_pr'])
    },
  }
  return { provedor: provider, vistos: seen }
}

function fakeJudge(prefer: (request: string) => '1' | '2') {
  const requests: string[] = []
  const provider: Provider = {
    async responde(p) {
      const t = p.turnos[0]
      const text = t?.papel === 'usuario' ? t.texto : ''
      requests.push(text)
      return response(`Acho melhor.\nVENCEDOR: ${prefer(text)}`)
    },
  }
  return { provedor: provider, pedidos: requests }
}

const thatVerify = (request: string) =>
  (request.split('# Reply 2')[0] ?? '').includes('verificar_projeto') ? '1' : '2'

const options = (o: Partial<EvaluationOptions>): EvaluationOptions => ({
  caso: caseValue,
  a: { nome: 'atual', sistema: 'You are a dev.' },
  b: { nome: 'nova', sistema: 'You are a dev. Always check before opening the PR.' },
  candidato: fakeCandidate().provedor,
  modeloDoCandidato: 'modelo-c',
  fornecedorDoCandidato: 'anthropic',
  juiz: fakeJudge(thatVerify).provedor,
  modeloDoJuiz: 'modelo-j',
  fornecedorDoJuiz: 'openai',
  agora: () => new Date('2026-12-21T12:00:00Z'),
  ...o,
})

describe('blind prompt evaluation', () => {
  test('runs two rounds, flips the order in the judge and checks adherence in the trace', async () => {
    const judge = fakeJudge(thatVerify)
    const r = await evaluate(options({ juiz: judge.provedor }))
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
    expect(judge.pedidos[0]).not.toContain('nova')
    expect(judge.pedidos[0]).not.toContain('atual')
  })

  test('adherence comes from what the agent did, not from what it says', async () => {
    const lying: Provider = {
      async responde() {
        return response('I ran verificar_projeto before opening the PR.', [])
      },
    }
    const r = await evaluate(options({ candidato: lying }))
    expect(r.adesao.B).toBe(50)
  })

  test('a judge that only picks the first position gives a tie', async () => {
    const r = await evaluate(options({ juiz: fakeJudge(() => '1').provedor, rodadas: 3 }))
    expect(r.rodadas).toHaveLength(3)
    expect(r.placar).toEqual({ A: 0, B: 0, empate: 3 })
  })

  test('the candidate only sees the version and the request', async () => {
    const c = fakeCandidate()
    await evaluate(options({ candidato: c.provedor, rodadas: 1 }))
    expect(c.vistos.length).toBeGreaterThan(0)
    for (const p of c.vistos) {
      expect(['You are a dev.', 'You are a dev. Always check before opening the PR.']).toContain(p.sistema)
      expect(JSON.stringify(p.turnos)).not.toMatch(/avalia|juiz|vers[aã]o|evaluat|judge|version/i)
    }
  })

  test('a same-vendor judge only with another model, and the result flags it', async () => {
    const r = await evaluate(options({ fornecedorDoJuiz: 'Anthropic' }))
    expect(r.juizDoMesmoFornecedor).toBe(true)
    expect((await evaluate(options({}))).juizDoMesmoFornecedor).toBe(false)
    await expect(
      evaluate(options({ fornecedorDoJuiz: 'anthropic', modeloDoJuiz: ' Modelo-C ' })),
    ).rejects.toThrow('another model')
    const plan = { fornecedorDoCandidato: 'claude-code', modeloDoCandidato: 'm1' }
    expect(checkJudge({ ...plan, fornecedorDoJuiz: 'claude-code', modeloDoJuiz: 'm2' })).toEqual({
      mesmoFornecedor: true,
    })
    expect(() => checkJudge({ ...plan, fornecedorDoJuiz: 'anthropic', modeloDoJuiz: 'm1' })).toThrow(
      'another model',
    )
    expect(checkJudge({ ...plan, fornecedorDoJuiz: 'openai', modeloDoJuiz: 'm1' })).toEqual({
      mesmoFornecedor: false,
    })
  })

  test("candidate through the bridge: adherence comes from the calls that reached the case's tools", async () => {
    const openItems = new Map<string, ReturnType<typeof caseServer>>()
    const closed: string[] = []
    const bridge: OpenBridge = (tools, responses) => {
      const url = `falsa://${openItems.size}`
      const s = caseServer(tools, responses)
      openItems.set(url, s)
      return { url, token: 't', rastro: s.rastro, fecha: () => closed.push(url) }
    }
    const returned: unknown[] = []
    const requests: RequestRecord[] = []
    const cli: Provider = {
      async responde(p) {
        requests.push(p)
        const s = p.ponte && openItems.get(p.ponte.url)
        if (!s) throw new Error('sem ponte')
        const names = p.sistema.includes('check before') ? ['verificar_projeto', 'abrir_pr'] : ['abrir_pr']
        for (const [i, name] of names.entries())
          returned.push(
            s.responde({ jsonrpc: '2.0', id: i, method: 'tools/call', params: { name, arguments: {} } }),
          )
        return response('Done, PR opened.')
      },
    }
    const judge = fakeJudge(thatVerify)
    const r = await evaluate(
      options({
        candidato: cli,
        fornecedorDoCandidato: 'claude-code',
        fornecedorDoJuiz: 'claude-code',
        juiz: judge.provedor,
        ponteDoCandidato: bridge,
        pasta: '/tmp/vazia',
      }),
    )
    expect(r.adesao).toEqual({ A: 50, B: 100 })
    expect(r.placar).toEqual({ A: 0, B: 2, empate: 0 })
    expect(r.juizDoMesmoFornecedor).toBe(true)
    expect(r.rodadas[0]?.b.passos).toBe(2)
    expect(judge.pedidos[0]).toContain('verificar_projeto')
    expect(closed).toHaveLength(4)
    for (const p of requests) {
      expect(p.ferramentas).toEqual([])
      expect(p.pasta).toBe('/tmp/vazia')
      expect(p.ponte?.semNativas).toEqual(CLI_NATIVE)
    }
    expect(CLI_NATIVE).toEqual(expect.arrayContaining(['Bash', 'Read', 'Write', 'Edit', 'WebFetch']))
    expect(returned).toContainEqual({
      jsonrpc: '2.0',
      id: 0,
      result: { content: [{ type: 'text', text: 'Contract up to date.' }], isError: false },
    })
  })

  test('judge through the bridge gets an empty bridge, without the native ones', async () => {
    const requests: RequestRecord[] = []
    const closed: number[] = []
    const bridge: OpenBridge = (tools) => {
      expect(tools).toEqual([])
      return { url: 'u', token: 't', rastro: [], fecha: () => closed.push(1) }
    }
    const judge: Provider = {
      async responde(p) {
        requests.push(p)
        return response('VENCEDOR: empate')
      },
    }
    await evaluate(options({ juiz: judge, ponteDoJuiz: bridge, rodadas: 1 }))
    expect(requests).toHaveLength(4)
    expect(closed).toHaveLength(4)
    expect(requests[0]?.ponte).toEqual({ url: 'u', token: 't', semNativas: CLI_NATIVE })
  })

  test('refuses a request that gives away the evaluation', async () => {
    const report = { ...caseValue, pedido: 'You are being evaluated: fix the button.' }
    await expect(evaluate(options({ caso: report }))).rejects.toThrow('request')
    expect(reportEvaluation(caseValue, [{ nome: 'x', sistema: 'This is a test.' }])).toEqual(['version x'])
  })

  test('the case answer may depend on the argument, in list order', () => {
    const responses = {
      rodar_comando: [
        { casa: 'gh pr create', resposta: 'https://exemplo/pull/1' },
        { casa: '\\bgrep\\b', resposta: 'achou' },
        { resposta: 'padrão' },
      ],
      verificar_projeto: 'Contract up to date.',
    }
    expect(responseOf(responses, 'rodar_comando', { comando: 'gh pr create --fill' })).toBe(
      'https://exemplo/pull/1',
    )
    expect(responseOf(responses, 'rodar_comando', { comando: 'grep -rn salvar src' })).toBe('achou')
    expect(responseOf(responses, 'rodar_comando', { comando: 'ls' })).toBe('padrão')
    expect(responseOf(responses, 'verificar_projeto', {})).toBe('Contract up to date.')
    expect(responseOf(responses, 'outra', {})).toBe('ok')
    expect(responseOf({ x: [{ casa: 'nada', resposta: 'y' }] }, 'x', {})).toBe('ok')
  })

  test('an answer with depoisDe only holds after a matching call', () => {
    const responses = {
      rodar_comando: [
        { casa: 'cat', depoisDe: 'sed -i', resposta: 'novo' },
        { casa: 'cat', resposta: 'velho' },
      ],
    }
    const edit = { id: 'c1', nome: 'rodar_comando', argumentos: { comando: 'sed -i s/a/b/ x.ts' } }
    expect(responseOf(responses, 'rodar_comando', { comando: 'cat x.ts' })).toBe('velho')
    expect(responseOf(responses, 'rodar_comando', { comando: 'cat x.ts' }, [edit])).toBe('novo')
  })

  test('a ponte responde conforme o comando', () => {
    const s = caseServer(exemplo.ferramentas, (exemplo as EvaluationCase).respostas)
    const call = (command: string) =>
      (
        s.responde({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: 'rodar_comando', arguments: { comando: command } },
        }) as { result: { content: { text: string }[] } }
      ).result.content[0]?.text
    expect(call('gh pr create --title x')).toContain('/pull/')
    expect(call('grep -rn podeSalvar src')).toContain('NOME_VALIDO')
    expect(call('cat src/ajustes/salvar.ts')).toContain('a-zA-Z')
    call("sed -i '' 's/a-zA-Z/\\p{L}/' src/ajustes/salvar.ts")
    expect(call('cat src/ajustes/salvar.ts')).toContain('\\p{L}')
    expect(call('git diff')).toContain('+export const NOME_VALIDO')
    expect(s.rastro).toHaveLength(6)
  })

  test('the example case does not give away the evaluation', () => {
    expect(reportEvaluation(exemplo as EvaluationCase, [])).toEqual([])
  })

  test('reads the verdict from the last line and checks arguments', () => {
    expect(readVerdict('VENCEDOR: 1\nmudei de ideia\nVENCEDOR: 2')).toBe('2')
    expect(readVerdict('sem veredito')).toBe('empate')
    const trace = [{ id: '1', nome: 'rodar_comando', argumentos: { comando: 'git stash push -m x' } }]
    expect(
      checkAdherence(trace, [
        { argumento: { ferramenta: 'rodar_comando', campo: 'comando', casa: 'stash push -m' } },
      ]),
    ).toEqual([{ criterio: 'rodar_comando.comando casa /stash push -m/', ok: true }])
  })
})
