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
  mensagem: 'Use um token de cor.',
}
const md: RegraContrato = {
  id: 'markdown-fora',
  padrao: '\\.md$',
  arquivos: ['*'],
  mensagem: 'Markdown só em docs/.',
  tipo: 'arquivo',
}

describe('validaContrato', () => {
  test('aceita o mínimo', () => {
    const r = validaContrato({ versao: 1, portoes: [{ nome: 'teste', comando: 'bun test' }], regras: [cor] })
    expect(r.ok).toBe(true)
  })

  test('aponta cada problema', () => {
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
    expect(r.erros).toContain('versao precisa ser 1')
    expect(r.erros.some((e) => e.includes('nome repetido'))).toBe(true)
    expect(r.erros.some((e) => e.includes('padrao inválido'))).toBe(true)
    expect(r.erros.some((e) => e.includes('arquivos'))).toBe(true)
    expect(r.erros.some((e) => e.includes('como corrigir'))).toBe(true)
    expect(r.erros).toContain('confianca.nivel vai de 0 a 3')
  })

  test('o endereço das provas é a própria máquina ou um arquivo do repositório', () => {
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

  test('recusa o que não é objeto', () => {
    expect(validaContrato([]).ok).toBe(false)
    expect(validaContrato(null).ok).toBe(false)
  })
})

describe('comando e saída', () => {
  test('o comando não deixa o padrão escapar das aspas', () => {
    expect(aspas("a'b")).toBe(`'a'\\''b'`)
    expect(aspas('$(rm -rf ~) `x` \\')).toBe("'$(rm -rf ~) `x` \\'")
    expect(comandoDaRegra(cor)).toBe(
      `'git' 'grep' '--untracked' '-nIE' '-e' '#[0-9a-fA-F]{6}' '--' 'src/*.tsx' ':!src/tokens/*'`,
    )
  })

  test('lê arquivo, linha e trecho, inclusive com dois-pontos no trecho', () => {
    const a = achadosDaSaida(cor, 'src/a.tsx:3:  color: #ffffff\nsrc/b.tsx:10:x: "#000000"\n')
    expect(a).toEqual([
      { regra: 'cor-so-por-token', arquivo: 'src/a.tsx', linha: 3, trecho: 'color: #ffffff' },
      { regra: 'cor-so-por-token', arquivo: 'src/b.tsx', linha: 10, trecho: 'x: "#000000"' },
    ])
  })

  test('regra de arquivo confere o caminho', () => {
    expect(achadosDaSaida(md, 'docs/a.md\nsrc/x.ts\nNOTAS.md\n').map((x) => x.arquivo)).toEqual([
      'docs/a.md',
      'NOTAS.md',
    ])
  })

  test('saída vazia é zero achados', () => {
    expect(achadosDaSaida(cor, '')).toEqual([])
  })
})

describe('exemplos que provam a regra', () => {
  const comExemplos = { ...cor, exemplos: { casa: ['color: #ffffff'], naoCasa: ['color: var(--x)'] } }

  test('nos clientes, viram obrigatórios depois do fim do prazo, no horário de Brasília', () => {
    expect(exemplosObrigatorios(Date.parse('2027-03-31T23:59:00-03:00'))).toBe(false)
    expect(exemplosObrigatorios(Date.parse('2027-04-01T00:00:00-03:00'))).toBe(true)
  })

  test('são opcionais por padrão e obrigatórios quando o projeto exige', () => {
    expect(validaContrato({ versao: 1, portoes: [], regras: [cor] }).ok).toBe(true)
    const exigido = validaContrato({ versao: 1, portoes: [], regras: [cor] }, { exigeExemplos: true })
    expect(exigido.ok).toBe(false)
    if (!exigido.ok) expect(exigido.erros[0]).toContain('faltam os exemplos')
    expect(
      validaContrato({ versao: 1, portoes: [], regras: [comExemplos] }, { exigeExemplos: true }).ok,
    ).toBe(true)
  })

  test('apontam exemplo vazio, de várias linhas ou caminho que sai da pasta', () => {
    const erros = (regra: object) => {
      const v = validaContrato({ versao: 1, portoes: [], regras: [regra] })
      return v.ok ? [] : v.erros
    }
    expect(erros({ ...cor, exemplos: { casa: [], naoCasa: ['x'] } })).toEqual([
      'regras[0]: exemplos.casa precisa de ao menos um exemplo',
    ])
    expect(erros({ ...cor, exemplos: { casa: ['a\nb'], naoCasa: ['x'] } })[0]).toContain('uma linha')
    expect(erros({ ...cor, exemplos: ['x'] })[0]).toContain('casa e naoCasa')
    expect(erros({ ...md, exemplos: { casa: ['../fora.md'], naoCasa: ['/raiz.md'] } })).toHaveLength(2)
    expect(erros({ ...md, exemplos: { casa: ['a.md'], naoCasa: ['a.md'] } })[0]).toContain('repete')
  })

  test('a prova lê o que o git pegou e diz qual exemplo não se comporta', () => {
    const fim = `\n${MARCA_DO_FIM_DA_PROVA}\n`
    expect(falhasDaProva(comExemplos, `casa/0:1:color: #ffffff${fim}`)).toEqual([])
    expect(falhasDaProva(comExemplos, fim)).toEqual([
      'regra cor-so-por-token: o exemplo "color: #ffffff" deveria ser pego e não é',
    ])
    expect(falhasDaProva(comExemplos, `casa/0:1:x\nnao-casa/0:1:y${fim}`)).toEqual([
      'regra cor-so-por-token: o exemplo "color: var(--x)" não deveria ser pego e é',
    ])
    expect(falhasDaProva(comExemplos, `${MARCA_DE_ERRO_DA_PROVA} 128 fatal: x${fim}`)[0]).toContain(
      'o git recusou o padrão',
    )
    expect(falhasDaProva(comExemplos, '')[0]).toContain('não rodou')
  })
})

describe('regra de tamanho de arquivo', () => {
  const grande: RegraDeLinhas = {
    id: 'arquivo-grande',
    tipo: 'linhas',
    limite: 800,
    arquivos: ['src/*.ts'],
    mensagem: 'Quebre o arquivo.',
    exemplos: { casa: [801], naoCasa: [800] },
  }

  test('precisa de limite, não de padrão, e os exemplos são números de linhas', () => {
    const erros = (regra: object) => {
      const v = validaContrato({ versao: 1, portoes: [], regras: [regra] }, { exigeExemplos: true })
      return v.ok ? [] : v.erros
    }
    expect(erros(grande)).toEqual([])
    expect(erros({ ...grande, limite: 0 })).toEqual([
      'regras[0]: limite precisa ser um número inteiro de linhas',
    ])
    expect(erros({ ...grande, exemplos: { casa: ['801'], naoCasa: [0] } })).toHaveLength(2)
    expect(erros({ ...grande, tipo: 'tamanho' })[0]).toContain('"linhas"')
  })

  test('conta as linhas pelo git e só acha o arquivo acima do limite, com as linhas como ocorrências', () => {
    expect(comandoDaRegra(grande)).toBe(`'git' 'grep' '--untracked' '-cI' '-e' '' '--' 'src/*.ts'`)
    const achados = achadosDaSaida(grande, 'src/a.ts:801\nsrc/b.ts:800\nsrc/c:d.ts:1200\n')
    expect(achados.map((a) => [a.arquivo, a.ocorrencias, a.trecho])).toEqual([
      ['src/a.ts', 801, '801 linhas (limite 800)'],
      ['src/c:d.ts', 1200, '1200 linhas (limite 800)'],
    ])
    expect(contaAchados([grande], achados)).toEqual({
      'arquivo-grande': { 'src/a.ts': 801, 'src/c:d.ts': 1200 },
    })
  })

  test('arquivo grande que cresce piora; o que diminui pede para descer a catraca', () => {
    const guardada: Catraca = { 'arquivo-grande': { 'src/a.ts': 900 } }
    const conta = (n: number) => contaAchados([grande], achadosDaSaida(grande, `src/a.ts:${n}`))
    expect(comparaCatraca(guardada, conta(901)).piorou).toHaveLength(1)
    expect(comparaCatraca(guardada, conta(850)).melhorou).toHaveLength(1)
    expect(desceCatraca(guardada, conta(700), [grande])).toEqual({ 'arquivo-grande': {} })
  })
})

describe('catraca', () => {
  const achados = achadosDaSaida(cor, 'src/a.tsx:1:#ffffff\nsrc/a.tsx:2:#000000\nsrc/b.tsx:1:#111111')

  test('conta por arquivo e lista a regra sem ocorrência', () => {
    expect(contaAchados([cor, md], achados)).toEqual({
      'cor-so-por-token': { 'src/a.tsx': 2, 'src/b.tsx': 1 },
      'markdown-fora': {},
    })
  })

  test('arquivo novo com ocorrência piora; arquivo que perdeu melhora', () => {
    const guardada: Catraca = { 'cor-so-por-token': { 'src/a.tsx': 3 } }
    const c = comparaCatraca(guardada, contaAchados([cor], achados))
    expect(c.piorou).toEqual([{ regra: 'cor-so-por-token', arquivo: 'src/b.tsx', antes: 0, agora: 1 }])
    expect(c.melhorou).toEqual([{ regra: 'cor-so-por-token', arquivo: 'src/a.tsx', antes: 3, agora: 2 }])
  })

  test('o relatório diz onde e como corrigir', () => {
    const c = comparaCatraca({}, contaAchados([cor], achados))
    const r = relatorioDasRegras([cor], c, achados)
    expect(r).toContain('Regra cor-so-por-token: Use um token de cor.')
    expect(r).toContain('src/b.tsx: 1 nova(s)')
    expect(r).toContain('linha 1: #111111')
    expect(relatorioDasRegras([cor], { piorou: [], melhorou: [] }, achados)).toBe('')
  })

  test('descer nunca sobe e solta regra que saiu', () => {
    const guardada: Catraca = { 'cor-so-por-token': { 'src/a.tsx': 1, 'src/c.tsx': 4 }, velha: { 'x.ts': 2 } }
    const atual = contaAchados([cor], achados)
    expect(desceCatraca(guardada, atual, [cor])).toEqual({ 'cor-so-por-token': { 'src/a.tsx': 1 } })
  })

  test('propriedade: depois de descer, comparar não acusa piora nem melhora em arquivo guardado', () => {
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

describe('correção vira regra', () => {
  test('o pedido cita a correção e diz o que fazer', () => {
    const t = pedidoDeRegra('não use setTimeout com 0\npor favor')
    expect(t).toContain('adicionar_regra')
    expect(t).toContain('> não use setTimeout com 0\n> por favor')
  })

  test('comRegra cria o contrato ou troca a regra de mesmo id', () => {
    expect(comRegra(null, cor)).toEqual({ versao: 1, portoes: [], regras: [cor] })
    const outra = { ...cor, mensagem: 'nova' }
    expect(comRegra({ versao: 1, portoes: [], regras: [cor, md] }, outra).regras).toEqual([md, outra])
  })
})

describe('prontidão para juntar sozinho', () => {
  const contrato = { versao: 1 as const, portoes: [{ nome: 't', comando: 'true' }], regras: [] }
  const saudavel = { entregas: 40, reversoes: 0, verificacoes: [true, true, true, true, true, false] }

  test('nível 0 e 1: quem junta é a pessoa', () => {
    expect(prontidao(0, contrato, saudavel, true).pode).toBe(false)
    expect(prontidao(1, contrato, saudavel, true).motivos[0]).toContain('nível 1')
  })

  test('nível 2 pede prova; nível 3 não', () => {
    expect(prontidao(2, contrato, saudavel, false).motivos).toEqual([
      'o nível 2 pede uma prova anexada à tarefa (anexar_prova)',
    ])
    expect(prontidao(2, contrato, saudavel, true).pode).toBe(true)
    expect(prontidao(3, contrato, saudavel, false).pode).toBe(true)
  })

  test('laço que ainda não se provou não se automatiza', () => {
    const r = prontidao(
      3,
      { ...contrato, portoes: [] },
      { entregas: 4, reversoes: 0, verificacoes: [true] },
      true,
    )
    expect(r.pode).toBe(false)
    expect(r.motivos).toEqual([
      'o contrato não tem portões',
      'só 4 entregas nos últimos 30 dias; o laço precisa de 10 para se provar',
      'só 1 verificações do contrato registradas; precisa de 5',
    ])
    expect(prontidao(3, contrato, { ...saudavel, reversoes: 2 }, true).motivos[0]).toContain(
      '2 de 40 entregas',
    )
    expect(
      prontidao(3, contrato, { ...saudavel, verificacoes: [true, false, false, false, true] }, true)
        .motivos[0],
    ).toContain('80%')
  })
})

describe('arquivoDeConfianca', () => {
  test('contrato, catraca, mapa, provas e CI são de confiança', () => {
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

test('contar achados com arquivo chamado __proto__ não mexe no protótipo', () => {
  const c = contaAchados(
    [{ id: 'x', padrao: 'a', arquivos: ['*'], mensagem: 'm' }],
    [{ regra: 'x', arquivo: '__proto__', linha: 1, trecho: 'a' }],
  )
  expect(Object.getOwnPropertyNames(c.x ?? {})).toEqual(['__proto__'])
  expect(Object.getPrototypeOf(c.x)).toBe(Object.prototype)
})
