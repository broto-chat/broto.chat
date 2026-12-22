import { afterEach, describe, expect, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  type EntradaNotch,
  escreveNotch,
  LINHA_MAX_NOTCH,
  leEntradaNotch,
  leSaidaNotch,
  type MotivoErroNotch,
  pareceSegredo,
  type ResultadoDecisaoNotch,
} from '@broto/tipos'
import {
  type AcaoNotch,
  LeitorDeLinhas,
  levaAcaoDoNotch,
  notchLigado,
  PonteNotch,
  type ProcessoNotch,
  perguntaTemNotch,
  processoDoAjudante,
} from './notch'

const pastaNotch = join(import.meta.dir, '..', '..', '..', 'notch')

interface Invalida {
  linha: string
  motivo: MotivoErroNotch
  recebida?: number
}
interface Lado {
  validas: string[]
  invalidas: Invalida[]
}
const exemplos = JSON.parse(readFileSync(join(pastaNotch, 'protocolo', 'v1.json'), 'utf8')) as {
  versao: number
  entrada: Lado
  saida: Lado
  segredos: { parecem: string[][]; naoParecem: string[] }
}

describe('the "looks like a secret" rule, with the v1.json examples', () => {
  for (const partes of exemplos.segredos.parecem) {
    test(`blocks the example that starts with ${partes[0]}`, () => {
      expect(pareceSegredo(`help me with this ${partes.join('')} please`)).toBe(true)
    })
  }
  for (const frase of exemplos.segredos.naoParecem) {
    test(`lets through: ${frase}`, () => {
      expect(pareceSegredo(frase)).toBe(false)
    })
  }
})

describe('notch protocol (examples shared with Swift)', () => {
  test('the examples version is the protocol version', () => {
    expect(exemplos.versao).toBe(1)
  })

  for (const [lado, le] of [
    ['entrada', leEntradaNotch],
    ['saida', leSaidaNotch],
  ] as const) {
    for (const linha of exemplos[lado].validas) {
      test(`${lado} accepts ${linha}`, () => {
        const r = le(linha)
        expect(r.ok).toBe(true)
        // writing it again gives the same message, with v first
        if (r.ok) {
          const escrita = escreveNotch(r.mensagem)
          expect(escrita.startsWith('{"v":1,"tipo":')).toBe(true)
          expect(escrita.endsWith('\n')).toBe(true)
          expect(JSON.parse(escrita)).toEqual(JSON.parse(linha))
        }
      })
    }
    for (const inv of exemplos[lado].invalidas) {
      test(`${lado} refuses (${inv.motivo}) ${inv.linha}`, () => {
        const r = le(inv.linha)
        expect(r.ok).toBe(false)
        if (!r.ok) {
          expect(r.motivo).toBe(inv.motivo)
          expect(r.recebida).toBe(inv.recebida)
        }
      })
    }
  }

  test('a line that is too long is refused before reading', () => {
    const texto = 'a'.repeat(LINHA_MAX_NOTCH)
    const r = leEntradaNotch(`{"v":1,"tipo":"reacao","agente":"Lia","reacao":"entrega","texto":"${texto}"}`)
    expect(r).toEqual({ ok: false, motivo: 'longa' })
  })

  test('text at the limit passes; one more does not', () => {
    const linha = (n: number) =>
      `{"v":1,"tipo":"reacao","agente":"Lia","reacao":"entrega","texto":"${'é'.repeat(n)}"}`
    expect(leEntradaNotch(linha(280)).ok).toBe(true)
    expect(leEntradaNotch(linha(281)).ok).toBe(false)
  })
})

describe('line reader', () => {
  test('joins chunks and splits lines', () => {
    const linhas: string[] = []
    const l = new LeitorDeLinhas(
      (x) => linhas.push(x),
      () => {},
    )
    l.empurra('{"a":')
    l.empurra('1}\n{"b":2}\r\n\n{"c"')
    l.empurra(':3}\n')
    expect(linhas).toEqual(['{"a":1}', '{"b":2}', '{"c":3}'])
  })

  test('drops the whole long line, even in chunks, and carries on', () => {
    const linhas: string[] = []
    let longas = 0
    const l = new LeitorDeLinhas(
      (x) => linhas.push(x),
      () => longas++,
      10,
    )
    l.empurra('123456')
    l.empurra('7890123')
    l.empurra('456\nok\n')
    l.empurra('12345678901\nfim\n')
    expect(linhas).toEqual(['ok', 'fim'])
    expect(longas).toBe(2)
  })
})

/** A fake helper and a fake clock. */
function montaPonte(opcoes: { abreFalha?: boolean } = {}) {
  let agora = 0
  const esperas: { ms: number; fn: () => void; cancelada: boolean }[] = []
  const registros: string[] = []
  const acoes: AcaoNotch[] = []
  const processos: FalsoProcesso[] = []

  class FalsoProcesso implements ProcessoNotch {
    escritas: string[] = []
    encerrado = false
    private ler: (p: string) => void = () => {}
    private sair: () => void = () => {}
    escreve(t: string) {
      this.escritas.push(t)
    }
    aoLer(fn: (p: string) => void) {
      this.ler = fn
    }
    aoSair(fn: () => void) {
      this.sair = fn
    }
    encerra() {
      this.encerrado = true
      this.sair()
    }
    fala(t: string) {
      this.ler(t)
    }
    cai() {
      this.sair()
    }
    get mensagens() {
      return this.escritas.map((e) => JSON.parse(e))
    }
  }

  const ponte = new PonteNotch({
    inicia: () => {
      if (opcoes.abreFalha) throw new Error('ENOENT')
      const p = new FalsoProcesso()
      processos.push(p)
      return p
    },
    registra: (t) => registros.push(t),
    aoAgir: (a) => acoes.push(a),
    agora: () => agora,
    espera: (ms, fn) => {
      const e = { ms, fn, cancelada: false }
      esperas.push(e)
      return () => {
        e.cancelada = true
      }
    },
  })
  const passa = (ms: number) => {
    agora += ms
  }
  const rodaEspera = () => {
    const e = esperas.find((x) => !x.cancelada)
    if (!e) throw new Error('no wait')
    e.cancelada = true
    passa(e.ms)
    e.fn()
    return e.ms
  }
  const ultimo = () => processos[processos.length - 1] as FalsoProcesso
  return { ponte, processos, ultimo, registros, acoes, esperas, passa, rodaEspera }
}

const PRONTO = '{"v":1,"tipo":"pronto","versoes":[1]}\n'
const PEDIDOS: EntradaNotch = {
  v: 1,
  tipo: 'pedidos',
  lista: [
    { id: 'ok_1', versao: 'v1aaaaaaaaaaaaaa', agente: 'Lia', texto: 'Send the email?', risco: 'baixo' },
    { id: 'ok_2', versao: 'v1bbbbbbbbbbbbbb', agente: 'Max', texto: 'Delete the folder', risco: 'alto' },
  ],
}

describe('notch bridge', () => {
  test('holds what to send until the helper is ready, then sends it', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ponte.envia({ v: 1, tipo: 'estado', time: [], pedeVoce: 1 })
    t.ponte.envia({ v: 1, tipo: 'reacao', agente: 'Lia', reacao: 'entrega', texto: 'Done' })
    t.ponte.envia(PEDIDOS)
    expect(t.ultimo().escritas).toEqual([])
    t.ultimo().fala(PRONTO)
    expect(t.ponte.estado).toBe('pronta')
    expect(t.ultimo().mensagens.map((m) => m.tipo)).toEqual(['estado', 'pedidos'])
    t.ponte.envia({ v: 1, tipo: 'reacao', agente: 'Lia', reacao: 'falha', texto: 'Something failed' })
    expect(t.ultimo().escritas.at(-1)?.startsWith('{"v":1,"tipo":"reacao"')).toBe(true)
  })

  test('allow and refuse come back with the request id and version', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ponte.envia(PEDIDOS)
    t.ultimo().fala(PRONTO)
    t.ultimo().fala(
      '{"v":1,"tipo":"permitir","id":"ok_1","versao":"v1aaaaaaaaaaaaaa"}\n{"v":1,"tipo":"recusar","id":"ok_2","versao":"v1bbbbbbbbbbbbbb"}\n',
    )
    t.ultimo().fala('{"v":1,"tipo":"abrir","id":null}\n')
    expect(t.acoes).toEqual([
      { tipo: 'permitir', id: 'ok_1', versao: 'v1aaaaaaaaaaaaaa' },
      { tipo: 'recusar', id: 'ok_2', versao: 'v1bbbbbbbbbbbbbb' },
      { tipo: 'abrir', id: null },
    ])
  })

  test('right click on the island asks to hide the notch', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ultimo().fala(PRONTO)
    t.ultimo().fala('{"v":1,"tipo":"esconder"}\n')
    expect(t.acoes).toEqual([{ tipo: 'esconder' }])
  })

  test('a decision on an old version decides nothing and the notch gets the current list (#557)', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ponte.envia(PEDIDOS)
    t.ultimo().fala(PRONTO)
    // the agent changed the request while the person was looking at the notch
    const nova = { ...PEDIDOS.lista[0], versao: 'v2aaaaaaaaaaaaaa', texto: 'Send the email to everyone?' }
    t.ponte.envia({ v: 1, tipo: 'pedidos', lista: [nova, PEDIDOS.lista[1]] } as EntradaNotch)
    const antes = t.ultimo().escritas.length
    t.ultimo().fala('{"v":1,"tipo":"permitir","id":"ok_1","versao":"v1aaaaaaaaaaaaaa"}\n')
    t.ultimo().fala('{"v":1,"tipo":"recusar","id":"ok_1","versao":"v1aaaaaaaaaaaaaa"}\n')
    expect(t.acoes).toEqual([])
    expect(t.registros.filter((r) => r.includes('old version'))).toHaveLength(2)
    const reenviadas = t.ultimo().mensagens.slice(antes)
    expect(reenviadas.map((m) => m.tipo)).toEqual(['pedidos', 'pedidos'])
    expect(reenviadas[0].lista[0].versao).toBe('v2aaaaaaaaaaaaaa')
    // with the new version, it decides
    t.ultimo().fala('{"v":1,"tipo":"permitir","id":"ok_1","versao":"v2aaaaaaaaaaaaaa"}\n')
    expect(t.acoes).toEqual([{ tipo: 'permitir', id: 'ok_1', versao: 'v2aaaaaaaaaaaaaa' }])
  })

  test('one decision per request until the server answers (#504)', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ponte.envia(PEDIDOS)
    t.ultimo().fala(PRONTO)
    const permitir = '{"v":1,"tipo":"permitir","id":"ok_1","versao":"v1aaaaaaaaaaaaaa"}\n'
    t.ultimo().fala(permitir)
    t.ultimo().fala(permitir)
    t.ultimo().fala('{"v":1,"tipo":"recusar","id":"ok_1","versao":"v1aaaaaaaaaaaaaa"}\n')
    expect(t.acoes).toEqual([{ tipo: 'permitir', id: 'ok_1', versao: 'v1aaaaaaaaaaaaaa' }])
    expect(t.registros.filter((r) => r.includes('another decision in flight'))).toHaveLength(2)
    // the answer goes back to the helper and frees the request
    t.ponte.resultado('ok_1', 'mudou')
    expect(t.ultimo().mensagens.at(-1)).toEqual({ v: 1, tipo: 'decisao', id: 'ok_1', resultado: 'mudou' })
    t.ultimo().fala(permitir)
    expect(t.acoes).toHaveLength(2)
    // an answer for a request that expected nothing does not go to the helper
    const antes = t.ultimo().escritas.length
    t.ponte.resultado('ok_2', 'feita')
    expect(t.ultimo().escritas.length).toBe(antes)
  })

  test('question: answer comes back with the index, once until the answer; allow only opens', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ponte.envia({
      v: 1,
      tipo: 'pedidos',
      lista: [
        {
          id: 'ms_1',
          versao: 'sem-versao',
          agente: 'Rafael',
          texto: 'Which model?',
          risco: 'baixo',
          tipo: 'pergunta',
          opcoes: ['A', 'B'],
        },
      ],
    })
    t.ultimo().fala(PRONTO)
    t.ultimo().fala('{"v":1,"tipo":"responder","id":"ms_1","opcao":5}\n')
    t.ultimo().fala('{"v":1,"tipo":"responder","id":"ms_1","opcao":1}\n')
    t.ultimo().fala('{"v":1,"tipo":"responder","id":"ms_1","opcao":0}\n')
    t.ultimo().fala('{"v":1,"tipo":"permitir","id":"ms_1","versao":"sem-versao"}\n')
    expect(t.acoes).toEqual([
      { tipo: 'responder', id: 'ms_1', opcao: 1 },
      { tipo: 'abrir', id: 'ms_1' },
    ])
    t.ponte.resultado('ms_1', 'mudou')
    t.ultimo().fala('{"v":1,"tipo":"responder","id":"ms_1","opcao":0}\n')
    expect(t.acoes.at(-1)).toEqual({ tipo: 'responder', id: 'ms_1', opcao: 0 })
  })

  test('speak: one at a time, until the answer goes back to the helper', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ultimo().fala(PRONTO)
    t.ultimo().fala('{"v":1,"tipo":"falar","n":1,"texto":"hi"}\n')
    t.ultimo().fala('{"v":1,"tipo":"falar","n":2,"texto":"once more"}\n')
    expect(t.acoes).toEqual([{ tipo: 'falar', n: 1, texto: 'hi' }])
    // the text never goes to the log
    expect(t.registros.join(' ')).not.toContain('once more')
    t.ponte.envia({ v: 1, tipo: 'fala', n: 1, estado: 'enviando' })
    t.ultimo().fala('{"v":1,"tipo":"falar","n":3,"texto":"not yet"}\n')
    expect(t.acoes).toHaveLength(1)
    t.ponte.envia({ v: 1, tipo: 'fala', n: 1, estado: 'respondeu', texto: 'Noted.' })
    expect(t.ultimo().mensagens.at(-1)).toEqual({
      v: 1,
      tipo: 'fala',
      n: 1,
      estado: 'respondeu',
      texto: 'Noted.',
    })
    t.ultimo().fala('{"v":1,"tipo":"falar","n":4,"texto":"now it works"}\n')
    expect(t.acoes.at(-1)).toEqual({ tipo: 'falar', n: 4, texto: 'now it works' })
  })

  test('a request that left the list does not stay stuck', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ponte.envia(PEDIDOS)
    t.ultimo().fala(PRONTO)
    t.ultimo().fala('{"v":1,"tipo":"permitir","id":"ok_1","versao":"v1aaaaaaaaaaaaaa"}\n')
    t.ponte.envia({ v: 1, tipo: 'pedidos', lista: [] })
    t.ponte.envia(PEDIDOS)
    t.ultimo().fala('{"v":1,"tipo":"permitir","id":"ok_1","versao":"v1aaaaaaaaaaaaaa"}\n')
    expect(t.acoes).toHaveLength(2)
  })

  test('high risk is not approved in the notch: allow becomes open the app', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ponte.envia(PEDIDOS)
    t.ultimo().fala(PRONTO)
    t.ultimo().fala('{"v":1,"tipo":"permitir","id":"ok_2","versao":"v1bbbbbbbbbbbbbb"}\n')
    expect(t.acoes).toEqual([{ tipo: 'abrir', id: 'ok_2' }])
  })

  test('request without a version: not even refuse decides in the notch, it only opens the app', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ponte.envia({
      v: 1,
      tipo: 'pedidos',
      lista: [{ id: 'sv_1', versao: 'sem-versao', agente: 'Lia', texto: 'Send?', risco: 'alto' }],
    })
    t.ultimo().fala(PRONTO)
    t.ultimo().fala('{"v":1,"tipo":"recusar","id":"sv_1","versao":"sem-versao"}\n')
    t.ultimo().fala('{"v":1,"tipo":"permitir","id":"sv_1","versao":"sem-versao"}\n')
    expect(t.acoes).toEqual([
      { tipo: 'abrir', id: 'sv_1' },
      { tipo: 'abrir', id: 'sv_1' },
    ])
  })

  test('a request the app did not send is ignored', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ponte.envia(PEDIDOS)
    t.ultimo().fala(PRONTO)
    t.ponte.envia({ v: 1, tipo: 'pedidos', lista: [] })
    t.ultimo().fala(
      '{"v":1,"tipo":"permitir","id":"ok_1","versao":"v1aaaaaaaaaaaaaa"}\n{"v":1,"tipo":"abrir","id":"outro"}\n',
    )
    expect(t.acoes).toEqual([])
    expect(t.registros.filter((r) => r.includes('ignored'))).toHaveLength(2)
  })

  test('unknown version or odd line from the helper: logs without the line and carries on', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ponte.envia(PEDIDOS)
    t.ultimo().fala(PRONTO)
    t.ultimo().fala('{"v":2,"tipo":"permitir","id":"ok_1"}\nany-secret\n')
    t.ultimo().fala('{"v":1,"tipo":"erro","motivo":"versao_desconhecida","recebida":2}\n')
    expect(t.acoes).toEqual([])
    expect(t.ponte.estado).toBe('pronta')
    expect(t.registros).toEqual([
      'Notch: helper message in unknown version (2), ignored',
      'Notch: helper message invalida, ignored',
      'Notch: the helper refused version 2',
    ])
    expect(t.registros.join(' ')).not.toContain('secret')
  })

  test('a helper that does not speak version 1 turns the notch off without restarting', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ultimo().fala('{"v":1,"tipo":"pronto","versoes":[2]}\n')
    expect(t.ponte.estado).toBe('desligada')
    expect(t.ultimo().encerrado).toBe(true)
    expect(t.esperas).toHaveLength(0)
  })

  test('restarts up to 3 times (1 s, 2 s, 4 s) and gives up silently', () => {
    const t = montaPonte()
    t.ponte.liga()
    const esperas: number[] = []
    for (let i = 0; i < 3; i++) {
      t.ultimo().cai()
      expect(t.ponte.estado).toBe('esperando')
      esperas.push(t.rodaEspera())
    }
    expect(esperas).toEqual([1000, 2000, 4000])
    expect(t.processos).toHaveLength(4)
    t.ultimo().cai()
    expect(t.ponte.estado).toBe('desistiu')
    expect(t.esperas.filter((e) => !e.cancelada)).toHaveLength(0)
    expect(t.processos).toHaveLength(4)
    expect(t.registros.at(-1)).toBe('Notch: the helper went down again; the app continues without the notch')
  })

  test('after restarting, sends the held state again', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ponte.envia(PEDIDOS)
    t.ultimo().fala(PRONTO)
    t.ultimo().cai()
    t.rodaEspera()
    t.ultimo().fala(PRONTO)
    expect(t.ultimo().mensagens.map((m) => m.tipo)).toEqual(['pedidos'])
  })

  test('60 s up resets the count', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ultimo().cai()
    t.rodaEspera()
    t.ultimo().cai()
    t.rodaEspera()
    t.passa(60_000)
    t.ultimo().cai()
    expect(t.rodaEspera()).toBe(1000)
  })

  test('turning it on in settings resets the count after giving up', () => {
    const t = montaPonte()
    t.ponte.liga()
    for (let i = 0; i < 3; i++) {
      t.ultimo().cai()
      t.rodaEspera()
    }
    t.ultimo().cai()
    expect(t.ponte.estado).toBe('desistiu')
    t.ponte.liga()
    expect(t.ponte.estado).toBe('ligando')
    expect(t.processos).toHaveLength(5)
    t.ultimo().cai()
    expect(t.rodaEspera()).toBe(1000)
  })

  test('a helper that does not even open counts as a drop and does not take the app down', () => {
    const t = montaPonte({ abreFalha: true })
    t.ponte.liga()
    for (let i = 0; i < 3; i++) t.rodaEspera()
    expect(t.ponte.estado).toBe('desistiu')
  })

  test('turning off sends quit and does not restart', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ultimo().fala(PRONTO)
    t.ponte.desliga()
    expect(t.ultimo().mensagens).toEqual([{ v: 1, tipo: 'encerrar' }])
    expect(t.ultimo().encerrado).toBe(true)
    expect(t.ponte.estado).toBe('desligada')
    expect(t.esperas).toHaveLength(0)
  })

  test('turning off during the wait cancels the restart', () => {
    const t = montaPonte()
    t.ponte.liga()
    t.ultimo().cai()
    t.ponte.desliga()
    expect(t.esperas.every((e) => e.cancelada)).toBe(true)
  })
})

// With the helper built (`swift build` in apps/desktop/notch, in the Mac CI), the bridge talks to the
// real binary. Without it (Linux, Windows), the test is skipped.
const binario = join(pastaNotch, '.build', 'debug', 'broto-notch')

describe.skipIf(!existsSync(binario))('bridge with the built helper', () => {
  const pontes: PonteNotch[] = []
  // no helper stays alive after the test, even when the test fails
  afterEach(() => {
    for (const p of pontes.splice(0)) p.desliga()
  })

  const montaReal = () => {
    const registros: string[] = []
    const processos: ProcessoNotch[] = []
    const ponte = new PonteNotch({
      inicia: () => {
        const p = processoDoAjudante(binario)
        processos.push(p)
        return p
      },
      registra: (t) => registros.push(t),
      aoAgir: () => {},
      espera: (_ms, fn) => {
        const t = setTimeout(fn, 1)
        return () => clearTimeout(t)
      },
    })
    pontes.push(ponte)
    return { ponte, registros, processos }
  }

  const ate = async (cond: () => boolean) => {
    for (let i = 0; i < 1000 && !cond(); i++) await Bun.sleep(10)
    expect(cond()).toBe(true)
  }

  test(
    'gets ready, refuses an unknown version and quits',
    async () => {
      const { ponte, registros, processos } = montaReal()
      ponte.liga()
      await ate(() => ponte.estado === 'pronta')
      ponte.envia(PEDIDOS)
      // future version line, written straight to the process
      processos[0]?.escreve('{"v":9,"tipo":"estado"}\n')
      await ate(() => registros.includes('Notch: the helper refused version 9'))
      ponte.desliga()
      expect(ponte.estado).toBe('desligada')
      expect(processos).toHaveLength(1)
    },
    { timeout: 20_000 },
  )

  test(
    'goes down and is restarted',
    async () => {
      const { ponte, registros, processos } = montaReal()
      ponte.liga()
      await ate(() => ponte.estado === 'pronta')
      processos[0]?.encerra()
      await ate(() => processos.length === 2 && ponte.estado === 'pronta')
      expect(registros).toContain('Notch: the helper went down; restarting (1 of 3)')
    },
    { timeout: 20_000 },
  )
})

describe('"Broto in the notch" setting (step 5)', () => {
  const base = { plataforma: 'darwin', temAjudante: true, escolha: null, temNotch: true }

  test('with no choice, it is on by default on Mac, with or without a notch', () => {
    expect(notchLigado(base)).toBe(true)
    expect(notchLigado({ ...base, temNotch: false })).toBe(true)
  })

  test('the choice of the person counts both ways', () => {
    expect(notchLigado({ ...base, escolha: false })).toBe(false)
    expect(notchLigado({ ...base, temNotch: false, escolha: true })).toBe(true)
  })

  test('on Windows it is on by default, with no notch at all; the person can turn it off', () => {
    const win = { ...base, plataforma: 'win32', temNotch: false }
    expect(notchLigado(win)).toBe(true)
    expect(notchLigado({ ...win, escolha: false })).toBe(false)
  })

  test('on Linux or without the helper in the app, it never turns on', () => {
    expect(notchLigado({ ...base, plataforma: 'linux', escolha: true })).toBe(false)
    expect(notchLigado({ ...base, temAjudante: false, escolha: true })).toBe(false)
    expect(notchLigado({ ...base, plataforma: 'win32', temAjudante: false })).toBe(false)
  })

  test('asks the helper with no environment and with a deadline; failure counts as no notch', async () => {
    const vistos: unknown[] = []
    expect(
      await perguntaTemNotch('/app/broto-notch', async (c, a, o) => {
        vistos.push(c, a, o)
        return '1\n'
      }),
    ).toBe(true)
    expect(vistos).toEqual(['/app/broto-notch', ['--tem-notch'], { timeout: 3000, env: {} }])
    expect(await perguntaTemNotch('/x', async () => '0\n')).toBe(false)
    expect(await perguntaTemNotch('/x', async () => 'maybe')).toBe(false)
    expect(
      await perguntaTemNotch('/x', async () => {
        throw new Error('did not open')
      }),
    ).toBe(false)
  })

  test('turning off quits the helper and it does not come back on its own', () => {
    let encerrou = 0
    let inicios = 0
    const ponte = new PonteNotch({
      inicia: () => {
        inicios++
        return { escreve() {}, aoLer() {}, aoSair() {}, encerra: () => encerrou++ }
      },
      registra() {},
      aoAgir() {},
      espera: () => () => {},
    })
    ponte.liga()
    ponte.desliga()
    expect(encerrou).toBe(1)
    expect(ponte.estado).toBe('desligada')
    expect(inicios).toBe(1)
  })
})

describe('notch decision on the server (#557, #504)', () => {
  const monta = (respostas: (ResultadoDecisaoNotch | Error)[]) => {
    const chamadas: { id: string; decisao: string; versao: string }[] = []
    const respondidas: [string, ResultadoDecisaoNotch][] = []
    const respostasDadas: [string, number][] = []
    const falas: [number, string][] = []
    const registros: string[] = []
    let recargas = 0
    const abertos: (string | null)[] = []
    const deps = {
      decide: async (id: string, decisao: 'aprovada' | 'recusada', versao: string) => {
        chamadas.push({ id, decisao, versao })
        const r = respostas.shift() ?? 'feita'
        if (r instanceof Error) throw r
        return r
      },
      responde: async (id: string, opcao: number) => {
        respostasDadas.push([id, opcao])
        const r = respostas.shift() ?? 'feita'
        if (r instanceof Error) throw r
        return r
      },
      fala: async (n: number, texto: string) => {
        falas.push([n, texto])
      },
      resultado: (id: string, r: ResultadoDecisaoNotch) => respondidas.push([id, r]),
      recarrega: async () => {
        recargas++
      },
      abre: (id: string | null) => abertos.push(id),
      registra: (t: string) => registros.push(t),
    }
    return {
      deps,
      chamadas,
      respondidas,
      respostasDadas,
      falas,
      registros,
      abertos,
      recargas: () => recargas,
    }
  }

  test('answering a question goes to the server with the option and returns the result', async () => {
    const t = monta(['feita'])
    expect(await levaAcaoDoNotch({ tipo: 'responder', id: 'ms_1', opcao: 2 }, t.deps)).toBe('feita')
    expect(t.respostasDadas).toEqual([['ms_1', 2]])
    expect(t.chamadas).toEqual([])
    expect(t.respondidas).toEqual([['ms_1', 'feita']])
    expect(t.recargas()).toBe(1)
  })

  test('hide turns the notch off, without going to the server', async () => {
    const t = monta([])
    let escondeu = 0
    expect(await levaAcaoDoNotch({ tipo: 'esconder' }, { ...t.deps, esconde: () => escondeu++ })).toBeNull()
    expect(escondeu).toBe(1)
    expect(t.chamadas).toEqual([])
  })

  test('speak goes to whoever sends to the right arm, with no request result', async () => {
    const t = monta([])
    expect(
      await levaAcaoDoNotch({ tipo: 'falar', n: 3, texto: 'Which is the most urgent?' }, t.deps),
    ).toBeNull()
    expect(t.falas).toEqual([[3, 'Which is the most urgent?']])
    expect(t.respondidas).toEqual([])
  })

  test('allow and refuse go to the server with the version the person saw', async () => {
    const t = monta(['feita', 'feita'])
    expect(await levaAcaoDoNotch({ tipo: 'permitir', id: 'ok_1', versao: 'v1' }, t.deps)).toBe('feita')
    expect(await levaAcaoDoNotch({ tipo: 'recusar', id: 'ok_2', versao: 'v9' }, t.deps)).toBe('feita')
    expect(t.chamadas).toEqual([
      { id: 'ok_1', decisao: 'aprovada', versao: 'v1' },
      { id: 'ok_2', decisao: 'recusada', versao: 'v9' },
    ])
    expect(t.respondidas).toEqual([
      ['ok_1', 'feita'],
      ['ok_2', 'feita'],
    ])
    // decided: the new list takes the request out of the notch
    expect(t.recargas()).toBe(2)
    expect(t.abertos).toEqual([])
  })

  test('409 (request changed or already decided): the notch says so and reloads, without retrying', async () => {
    const t = monta(['mudou'])
    expect(await levaAcaoDoNotch({ tipo: 'permitir', id: 'ok_1', versao: 'v1' }, t.deps)).toBe('mudou')
    expect(t.chamadas).toHaveLength(1)
    expect(t.respondidas).toEqual([['ok_1', 'mudou']])
    expect(t.recargas()).toBe(1)
    expect(t.abertos).toEqual([])
    expect(t.registros).toEqual(['Notch: the request changed or was already decided; reloading'])
  })

  test('server refuses (session, permission): the notch says so, the app opens on the request', async () => {
    const t = monta(['erro'])
    expect(await levaAcaoDoNotch({ tipo: 'permitir', id: 'ok_1', versao: 'v1' }, t.deps)).toBe('erro')
    expect(t.respondidas).toEqual([['ok_1', 'erro']])
    expect(t.abertos).toEqual(['ok_1'])
  })

  test('a network failure also frees the notch and opens the app, without breaking', async () => {
    const t = monta([new Error('offline')])
    expect(await levaAcaoDoNotch({ tipo: 'recusar', id: 'ok_1', versao: 'v1' }, t.deps)).toBe('erro')
    expect(t.respondidas).toEqual([['ok_1', 'erro']])
    expect(t.abertos).toEqual(['ok_1'])
    expect(t.recargas()).toBe(1)
  })

  test('a reload that fails blocks nothing', async () => {
    const t = monta(['feita'])
    t.deps.recarrega = async () => {
      throw new Error('offline')
    }
    expect(await levaAcaoDoNotch({ tipo: 'permitir', id: 'ok_1', versao: 'v1' }, t.deps)).toBe('feita')
    expect(t.registros).toEqual(['Notch: could not reload the requests'])
  })

  test('open only opens the app, without deciding anything', async () => {
    const t = monta([])
    expect(await levaAcaoDoNotch({ tipo: 'abrir', id: 'ok_2' }, t.deps)).toBeNull()
    expect(t.abertos).toEqual(['ok_2'])
    expect(t.chamadas).toEqual([])
  })
})
