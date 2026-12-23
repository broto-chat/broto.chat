import { describe, expect, test } from 'bun:test'
import {
  achadosDaSaida,
  arquivoDeConfianca,
  aspas,
  type Catraca,
  catracaInicial,
  comandoDaRegra,
  comparaCatraca,
  comRegra,
  contaAchados,
  desceCatraca,
  exemplosObrigatorios,
  falhasDaProva,
  MARCA_DE_ERRO_DA_PROVA,
  MARCA_DO_FIM_DA_PROVA,
  pedidoDeRegra,
  prontidao,
  type RegraContrato,
  type RegraDeLinhas,
  relatorioDasRegras,
  totalDaCatraca,
  validaContrato,
} from './contrato'

const cor: RegraContrato = {
  id: 'cor-so-por-token',
  padrao: '#[0-9a-fA-F]{6}',
  arquivos: ['src/*.tsx', ':!src/tokens/*'],
  mensagem: 'Use a color token.',
}
const md: RegraContrato = {
  id: 'markdown-fora',
  padrao: '\\.md$',
  arquivos: ['*'],
  mensagem: 'Markdown only in docs/.',
  tipo: 'arquivo',
}

describe('validateContract', () => {
  test('accepts the minimum', () => {
    const r = validaContrato({ versao: 1, portoes: [{ nome: 'teste', comando: 'bun test' }], regras: [cor] })
    expect(r.ok).toBe(true)
  })

  test('points out each problem', () => {
    const r = validaContrato({
      versao: 2,
      portoes: [
        { nome: 'a', comando: '' },
        { nome: 'a', comando: 'x' },
      ],
      regras: [{ id: 'Sem Hifen', padrao: '(', arquivos: [], mensagem: '' }],
      confianca: { nivel: 7 },
    })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.erros).toContain('versao must be 1')
    expect(r.erros.some((e) => e.includes('duplicate name'))).toBe(true)
    expect(r.erros.some((e) => e.includes('invalid padrao'))).toBe(true)
    expect(r.erros.some((e) => e.includes('arquivos'))).toBe(true)
    expect(r.erros.some((e) => e.includes('how to fix it'))).toBe(true)
    expect(r.erros).toContain('confianca.nivel goes from 0 to 3')
  })

  test('the address of the proofs is the machine itself or a file of the repository', () => {
    const com = (endereco: string) =>
      validaContrato({ versao: 1, portoes: [], regras: [], provas: { endereco } })
    for (const bom of [
      'http://localhost:3000{rota}',
      'https://127.0.0.1:8443{rota}',
      'http://[::1]:5173{rota}',
      'apps/web/dist-demo/demo.html#{rota}',
    ])
      expect(com(bom).ok).toBe(true)
    for (const ruim of [
      'https://app.exemplo.com{rota}',
      'http://localhost.exemplo.com{rota}',
      'http://user:senha@localhost{rota}',
      'file:///etc/passwd',
      'javascript:alert(1)',
      '/etc/passwd',
      '../fora/index.html#{rota}',
      'web/../../fora.html',
      'web/index html',
      'web/index\u0000.html',
      'http://localhost\u0007:3000{rota}',
      'C:/fora/index.html',
      '\\\\servidor\\fora.html',
    ])
      expect(com(ruim).ok).toBe(false)
  })

  test('refuses what is not an object', () => {
    expect(validaContrato([]).ok).toBe(false)
    expect(validaContrato(null).ok).toBe(false)
  })
})

describe('command and output', () => {
  test('the command does not let the pattern escape the quotes', () => {
    expect(aspas("a'b")).toBe(`'a'\\''b'`)
    expect(aspas('$(rm -rf ~) `x` \\')).toBe("'$(rm -rf ~) `x` \\'")
    expect(comandoDaRegra(cor)).toBe(
      `'git' 'grep' '--untracked' '-nIE' '-e' '#[0-9a-fA-F]{6}' '--' 'src/*.tsx' ':!src/tokens/*'`,
    )
  })

  test('reads file, line and snippet, including a colon in the snippet', () => {
    const a = achadosDaSaida(cor, 'src/a.tsx:3:  color: #ffffff\nsrc/b.tsx:10:x: "#000000"\n')
    expect(a).toEqual([
      { regra: 'cor-so-por-token', arquivo: 'src/a.tsx', linha: 3, trecho: 'color: #ffffff' },
      { regra: 'cor-so-por-token', arquivo: 'src/b.tsx', linha: 10, trecho: 'x: "#000000"' },
    ])
  })

  test('a file rule checks the path', () => {
    expect(achadosDaSaida(md, 'docs/a.md\nsrc/x.ts\nNOTAS.md\n').map((x) => x.arquivo)).toEqual([
      'docs/a.md',
      'NOTAS.md',
    ])
  })

  test('empty output is zero findings', () => {
    expect(achadosDaSaida(cor, '')).toEqual([])
  })
})

describe('examples that prove the rule', () => {
  const comExemplos = { ...cor, exemplos: { casa: ['color: #ffffff'], naoCasa: ['color: var(--x)'] } }

  test('on clients, they become mandatory after the deadline, on Brasilia time', () => {
    expect(exemplosObrigatorios(Date.parse('2027-03-31T23:59:00-03:00'))).toBe(false)
    expect(exemplosObrigatorios(Date.parse('2027-04-01T00:00:00-03:00'))).toBe(true)
  })

  test('they are optional by default and mandatory when the project requires it', () => {
    expect(validaContrato({ versao: 1, portoes: [], regras: [cor] }).ok).toBe(true)
    const exigido = validaContrato({ versao: 1, portoes: [], regras: [cor] }, { exigeExemplos: true })
    expect(exigido.ok).toBe(false)
    if (!exigido.ok) expect(exigido.erros[0]).toContain('missing the exemplos')
    expect(
      validaContrato({ versao: 1, portoes: [], regras: [comExemplos] }, { exigeExemplos: true }).ok,
    ).toBe(true)
  })

  test('they flag an empty example, a multi-line one or a path that leaves the folder', () => {
    const erros = (regra: object) => {
      const v = validaContrato({ versao: 1, portoes: [], regras: [regra] })
      return v.ok ? [] : v.erros
    }
    expect(erros({ ...cor, exemplos: { casa: [], naoCasa: ['x'] } })).toEqual([
      'regras[0]: exemplos.casa needs at least one example',
    ])
    expect(erros({ ...cor, exemplos: { casa: ['a\nb'], naoCasa: ['x'] } })[0]).toContain('one-line')
    expect(erros({ ...cor, exemplos: ['x'] })[0]).toContain('casa and naoCasa')
    expect(erros({ ...md, exemplos: { casa: ['../fora.md'], naoCasa: ['/raiz.md'] } })).toHaveLength(2)
    expect(erros({ ...md, exemplos: { casa: ['a.md'], naoCasa: ['a.md'] } })[0]).toContain('repeats')
  })

  test('the proof reads what git caught and says which example misbehaves', () => {
    const fim = `\n${MARCA_DO_FIM_DA_PROVA}\n`
    expect(falhasDaProva(comExemplos, `casa/0:1:color: #ffffff${fim}`)).toEqual([])
    expect(falhasDaProva(comExemplos, fim)).toEqual([
      'rule cor-so-por-token: the example "color: #ffffff" should be caught and is not',
    ])
    expect(falhasDaProva(comExemplos, `casa/0:1:x\nnao-casa/0:1:y${fim}`)).toEqual([
      'rule cor-so-por-token: the example "color: var(--x)" should not be caught and is',
    ])
    expect(falhasDaProva(comExemplos, `${MARCA_DE_ERRO_DA_PROVA} 128 fatal: x${fim}`)[0]).toContain(
      'git rejected the pattern',
    )
    expect(falhasDaProva(comExemplos, '')[0]).toContain('did not run')
  })
})

describe('file size rule', () => {
  const grande: RegraDeLinhas = {
    id: 'arquivo-grande',
    tipo: 'linhas',
    limite: 800,
    arquivos: ['src/*.ts'],
    mensagem: 'Quebre o arquivo.',
    exemplos: { casa: [801], naoCasa: [800] },
  }

  test('needs a limit, not a pattern, and the examples are line numbers', () => {
    const erros = (regra: object) => {
      const v = validaContrato({ versao: 1, portoes: [], regras: [regra] }, { exigeExemplos: true })
      return v.ok ? [] : v.erros
    }
    expect(erros(grande)).toEqual([])
    expect(erros({ ...grande, limite: 0 })).toEqual(['regras[0]: limite must be a whole number of lines'])
    expect(erros({ ...grande, exemplos: { casa: ['801'], naoCasa: [0] } })).toHaveLength(2)
    expect(erros({ ...grande, tipo: 'tamanho' })[0]).toContain('"linhas"')
  })

  test('counts lines through git and only finds the file above the limit, with the lines as occurrences', () => {
    expect(comandoDaRegra(grande)).toBe(`'git' 'grep' '--untracked' '-cI' '-e' '' '--' 'src/*.ts'`)
    const achados = achadosDaSaida(grande, 'src/a.ts:801\nsrc/b.ts:800\nsrc/c:d.ts:1200\n')
    expect(achados.map((a) => [a.arquivo, a.ocorrencias, a.trecho])).toEqual([
      ['src/a.ts', 801, '801 lines (limit 800)'],
      ['src/c:d.ts', 1200, '1200 lines (limit 800)'],
    ])
    expect(contaAchados([grande], achados)).toEqual({
      'arquivo-grande': { 'src/a.ts': 801, 'src/c:d.ts': 1200 },
    })
  })

  test('a large file that grows gets worse; one that shrinks asks to lower the ratchet', () => {
    const guardada: Catraca = { 'arquivo-grande': { 'src/a.ts': 900 } }
    const conta = (n: number) => contaAchados([grande], achadosDaSaida(grande, `src/a.ts:${n}`))
    expect(comparaCatraca(guardada, conta(901)).piorou).toHaveLength(1)
    expect(comparaCatraca(guardada, conta(850)).melhorou).toHaveLength(1)
    expect(desceCatraca(guardada, conta(700), [grande])).toEqual({ 'arquivo-grande': {} })
  })
})

describe('ratchet', () => {
  const achados = achadosDaSaida(cor, 'src/a.tsx:1:#ffffff\nsrc/a.tsx:2:#000000\nsrc/b.tsx:1:#111111')

  test('counts per file and lists the rule with no occurrence', () => {
    expect(contaAchados([cor, md], achados)).toEqual({
      'cor-so-por-token': { 'src/a.tsx': 2, 'src/b.tsx': 1 },
      'markdown-fora': {},
    })
  })

  test('a new file with an occurrence gets worse; a file that lost one gets better', () => {
    const guardada: Catraca = { 'cor-so-por-token': { 'src/a.tsx': 3 } }
    const c = comparaCatraca(guardada, contaAchados([cor], achados))
    expect(c.piorou).toEqual([{ regra: 'cor-so-por-token', arquivo: 'src/b.tsx', antes: 0, agora: 1 }])
    expect(c.melhorou).toEqual([{ regra: 'cor-so-por-token', arquivo: 'src/a.tsx', antes: 3, agora: 2 }])
  })

  test('the report says where and how to fix', () => {
    const c = comparaCatraca({}, contaAchados([cor], achados))
    const r = relatorioDasRegras([cor], c, achados)
    expect(r).toContain('Regra cor-so-por-token: Use a color token.')
    expect(r).toContain('src/b.tsx: 1 nova(s)')
    expect(r).toContain('linha 1: #111111')
    expect(relatorioDasRegras([cor], { piorou: [], melhorou: [] }, achados)).toBe('')
  })

  test('lowering never raises and drops a rule that left', () => {
    const guardada: Catraca = { 'cor-so-por-token': { 'src/a.tsx': 1, 'src/c.tsx': 4 }, velha: { 'x.ts': 2 } }
    const atual = contaAchados([cor], achados)
    expect(desceCatraca(guardada, atual, [cor])).toEqual({ 'cor-so-por-token': { 'src/a.tsx': 1 } })
  })

  test('property: after lowering, comparing reports no worsening or improvement on a stored file', () => {
    let s = 42
    const aleatorio = (n: number) => {
      s = (s * 1103515245 + 12345) % 2 ** 31
      return s % n
    }
    for (let rodada = 0; rodada < 200; rodada++) {
      const guardada: Catraca = { r: {} }
      const atual: Catraca = { r: {} }
      for (let i = 0; i < 6; i++) {
        const arq = `f${aleatorio(8)}`
        if (aleatorio(2)) (guardada.r as Record<string, number>)[arq] = 1 + aleatorio(5)
        if (aleatorio(2)) (atual.r as Record<string, number>)[arq] = 1 + aleatorio(5)
      }
      const regra = { ...cor, id: 'r' }
      const nova = desceCatraca(guardada, atual, [regra])
      expect(totalDaCatraca(nova)).toBeLessThanOrEqual(totalDaCatraca(guardada))
      for (const [arq, n] of Object.entries(nova.r ?? {})) {
        expect(n).toBeLessThanOrEqual(guardada.r?.[arq] ?? 0)
        expect(n).toBeLessThanOrEqual(atual.r?.[arq] ?? 0)
      }
      expect(comparaCatraca(catracaInicial(atual), atual)).toEqual({ piorou: [], melhorou: [] })
    }
  })
})

describe('a fix becomes a rule', () => {
  test('the request cites the fix and says what to do', () => {
    const t = pedidoDeRegra('do not use setTimeout with 0\nplease')
    expect(t).toContain('adicionar_regra')
    expect(t).toContain('> do not use setTimeout with 0\n> please')
  })

  test('withRule creates the contract or replaces the rule with the same id', () => {
    expect(comRegra(null, cor)).toEqual({ versao: 1, portoes: [], regras: [cor] })
    const outra = { ...cor, mensagem: 'nova' }
    expect(comRegra({ versao: 1, portoes: [], regras: [cor, md] }, outra).regras).toEqual([md, outra])
  })
})

describe('readiness to merge on its own', () => {
  const contrato = { versao: 1 as const, portoes: [{ nome: 't', comando: 'true' }], regras: [] }
  const saudavel = { entregas: 40, reversoes: 0, verificacoes: [true, true, true, true, true, false] }

  test('level 0 and 1: the person merges', () => {
    expect(prontidao(0, contrato, saudavel, true).pode).toBe(false)
    expect(prontidao(1, contrato, saudavel, true).motivos[0]).toContain('level 1')
  })

  test('level 2 asks for proof; level 3 does not', () => {
    expect(prontidao(2, contrato, saudavel, false).motivos).toEqual([
      'level 2 requires a proof attached to the task (anexar_prova)',
    ])
    expect(prontidao(2, contrato, saudavel, true).pode).toBe(true)
    expect(prontidao(3, contrato, saudavel, false).pode).toBe(true)
  })

  test('a loop that has not proven itself is not automated', () => {
    const r = prontidao(
      3,
      { ...contrato, portoes: [] },
      { entregas: 4, reversoes: 0, verificacoes: [true] },
      true,
    )
    expect(r.pode).toBe(false)
    expect(r.motivos).toEqual([
      'the contract has no gates',
      'only 4 deliveries in the last 30 days; the loop needs 10 to prove itself',
      'only 1 contract checks recorded; it needs 5',
    ])
    expect(prontidao(3, contrato, { ...saudavel, reversoes: 2 }, true).motivos[0]).toContain(
      '2 of 40 deliveries',
    )
    expect(
      prontidao(3, contrato, { ...saudavel, verificacoes: [true, false, false, false, true] }, true)
        .motivos[0],
    ).toContain('80%')
  })
})

describe('trustedFile', () => {
  test('contract, ratchet, map, proofs and CI are trusted', () => {
    for (const a of [
      'broto.json',
      './broto.catraca.json',
      'docs/mapa-de-funcoes.json',
      '.github/workflows/ci.yml',
      'provas/x.json',
      'broto.desempenho.json',
      'docs/provas/a.png',
      'scripts/prova.ts',
      'scripts/verificar.ts',
    ])
      expect(arquivoDeConfianca(a)).toBe(true)
    expect(arquivoDeConfianca('mapas/outro.json', { mapa: 'mapas/outro.json' })).toBe(true)
    expect(arquivoDeConfianca('ci/catraca.json', { catraca: 'ci/catraca.json' })).toBe(true)
    expect(arquivoDeConfianca('perf/d.json', { desempenho: 'perf/d.json' })).toBe(true)
    expect(arquivoDeConfianca('src/a.ts')).toBe(false)
  })
})

test('counting findings with a file named __proto__ does not touch the prototype', () => {
  const c = contaAchados(
    [{ id: 'x', padrao: 'a', arquivos: ['*'], mensagem: 'm' }],
    [{ regra: 'x', arquivo: '__proto__', linha: 1, trecho: 'a' }],
  )
  expect(Object.getOwnPropertyNames(c.x ?? {})).toEqual(['__proto__'])
  expect(Object.getPrototypeOf(c.x)).toBe(Object.prototype)
})
