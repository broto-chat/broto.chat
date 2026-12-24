import { afterEach, describe, expect, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  looksLikeSecret,
  NOTCH_MAX_LINE,
  type NotchDecisionResult,
  type NotchErrorReason,
  type NotchInput,
  readNotchInput,
  readNotchOutput,
  writeNotch,
} from '@broto/types'
import {
  enabledNotch,
  helperProcess,
  LineReader,
  type NotchAction,
  NotchBridge,
  type NotchProcess,
  questionHasNotch,
  takesNotchAction,
} from './notch'

const notchFolder = join(import.meta.dir, '..', '..', '..', 'notch')

interface Invalida {
  linha: string
  motivo: NotchErrorReason
  recebida?: number
}
interface Side {
  validas: string[]
  invalidas: Invalida[]
}
const examples = JSON.parse(readFileSync(join(notchFolder, 'protocolo', 'v1.json'), 'utf8')) as {
  versao: number
  entrada: Side
  saida: Side
  segredos: { parecem: string[][]; naoParecem: string[] }
}

describe('the "looks like a secret" rule, with the v1.json examples', () => {
  for (const parts of examples.segredos.parecem) {
    test(`blocks the example that starts with ${parts[0]}`, () => {
      expect(looksLikeSecret(`help me with this ${parts.join('')} please`)).toBe(true)
    })
  }
  for (const phrase of examples.segredos.naoParecem) {
    test(`lets through: ${phrase}`, () => {
      expect(looksLikeSecret(phrase)).toBe(false)
    })
  }
})

describe('notch protocol (examples shared with Swift)', () => {
  test('the examples version is the protocol version', () => {
    expect(examples.versao).toBe(1)
  })

  for (const [side, read] of [
    ['entrada', readNotchInput],
    ['saida', readNotchOutput],
  ] as const) {
    for (const line of examples[side].validas) {
      test(`${side} accepts ${line}`, () => {
        const r = read(line)
        expect(r.ok).toBe(true)
        // writing it again gives the same message, with v first
        if (r.ok) {
          const writing = writeNotch(r.mensagem)
          expect(writing.startsWith('{"v":1,"tipo":')).toBe(true)
          expect(writing.endsWith('\n')).toBe(true)
          expect(JSON.parse(writing)).toEqual(JSON.parse(line))
        }
      })
    }
    for (const inv of examples[side].invalidas) {
      test(`${side} refuses (${inv.motivo}) ${inv.linha}`, () => {
        const r = read(inv.linha)
        expect(r.ok).toBe(false)
        if (!r.ok) {
          expect(r.motivo).toBe(inv.motivo)
          expect(r.recebida).toBe(inv.recebida)
        }
      })
    }
  }

  test('a line that is too long is refused before reading', () => {
    const text = 'a'.repeat(NOTCH_MAX_LINE)
    const r = readNotchInput(`{"v":1,"tipo":"reacao","agente":"Lia","reacao":"entrega","texto":"${text}"}`)
    expect(r).toEqual({ ok: false, motivo: 'longa' })
  })

  test('text at the limit passes; one more does not', () => {
    const line = (n: number) =>
      `{"v":1,"tipo":"reacao","agente":"Lia","reacao":"entrega","texto":"${'é'.repeat(n)}"}`
    expect(readNotchInput(line(280)).ok).toBe(true)
    expect(readNotchInput(line(281)).ok).toBe(false)
  })
})

describe('line reader', () => {
  test('joins chunks and splits lines', () => {
    const lines: string[] = []
    const l = new LineReader(
      (x) => lines.push(x),
      () => {},
    )
    l.push('{"a":')
    l.push('1}\n{"b":2}\r\n\n{"c"')
    l.push(':3}\n')
    expect(lines).toEqual(['{"a":1}', '{"b":2}', '{"c":3}'])
  })

  test('drops the whole long line, even in chunks, and carries on', () => {
    const lines: string[] = []
    let long = 0
    const l = new LineReader(
      (x) => lines.push(x),
      () => long++,
      10,
    )
    l.push('123456')
    l.push('7890123')
    l.push('456\nok\n')
    l.push('12345678901\nfim\n')
    expect(lines).toEqual(['ok', 'fim'])
    expect(long).toBe(2)
  })
})

/** A fake helper and a fake clock. */
function buildBridge(options: { abreFalha?: boolean } = {}) {
  let now = 0
  const waits: { ms: number; fn: () => void; cancelada: boolean }[] = []
  const records: string[] = []
  const actions: NotchAction[] = []
  const processes: FakeProcess[] = []

  class FakeProcess implements NotchProcess {
    escritas: string[] = []
    encerrado = false
    private ler: (p: string) => void = () => {}
    private sair: () => void = () => {}
    write(t: string) {
      this.escritas.push(t)
    }
    onRead(fn: (p: string) => void) {
      this.ler = fn
    }
    onExit(fn: () => void) {
      this.sair = fn
    }
    encerra() {
      this.encerrado = true
      this.sair()
    }
    speech(t: string) {
      this.ler(t)
    }
    fall() {
      this.sair()
    }
    get mensagens() {
      return this.escritas.map((e) => JSON.parse(e))
    }
  }

  const bridge = new NotchBridge({
    inicia: () => {
      if (options.abreFalha) throw new Error('ENOENT')
      const p = new FakeProcess()
      processes.push(p)
      return p
    },
    registra: (t) => records.push(t),
    aoAgir: (a) => actions.push(a),
    agora: () => now,
    espera: (ms, fn) => {
      const e = { ms, fn, cancelada: false }
      waits.push(e)
      return () => {
        e.cancelada = true
      }
    },
  })
  const pass = (ms: number) => {
    now += ms
  }
  const runWait = () => {
    const e = waits.find((x) => !x.cancelada)
    if (!e) throw new Error('no wait')
    e.cancelada = true
    pass(e.ms)
    e.fn()
    return e.ms
  }
  const last = () => processes[processes.length - 1] as FakeProcess
  return {
    ponte: bridge,
    processos: processes,
    ultimo: last,
    registros: records,
    acoes: actions,
    esperas: waits,
    passa: pass,
    rodaEspera: runWait,
  }
}

const READY = '{"v":1,"tipo":"pronto","versoes":[1]}\n'
const REQUESTS: NotchInput = {
  v: 1,
  tipo: 'pedidos',
  lista: [
    { id: 'ok_1', versao: 'v1aaaaaaaaaaaaaa', agente: 'Lia', texto: 'Send the email?', risco: 'baixo' },
    { id: 'ok_2', versao: 'v1bbbbbbbbbbbbbb', agente: 'Max', texto: 'Delete the folder', risco: 'alto' },
  ],
}

describe('notch bridge', () => {
  test('holds what to send until the helper is ready, then sends it', () => {
    const t = buildBridge()
    t.ponte.enable()
    t.ponte.send({ v: 1, tipo: 'estado', time: [], pedeVoce: 1 })
    t.ponte.send({ v: 1, tipo: 'reacao', agente: 'Lia', reacao: 'entrega', texto: 'Done' })
    t.ponte.send(REQUESTS)
    expect(t.ultimo().escritas).toEqual([])
    t.ultimo().speech(READY)
    expect(t.ponte.estado).toBe('pronta')
    expect(t.ultimo().mensagens.map((m) => m.tipo)).toEqual(['estado', 'pedidos'])
    t.ponte.send({ v: 1, tipo: 'reacao', agente: 'Lia', reacao: 'falha', texto: 'Something failed' })
    expect(t.ultimo().escritas.at(-1)?.startsWith('{"v":1,"tipo":"reacao"')).toBe(true)
  })

  test('allow and refuse come back with the request id and version', () => {
    const t = buildBridge()
    t.ponte.enable()
    t.ponte.send(REQUESTS)
    t.ultimo().speech(READY)
    t.ultimo().speech(
      '{"v":1,"tipo":"permitir","id":"ok_1","versao":"v1aaaaaaaaaaaaaa"}\n{"v":1,"tipo":"recusar","id":"ok_2","versao":"v1bbbbbbbbbbbbbb"}\n',
    )
    t.ultimo().speech('{"v":1,"tipo":"abrir","id":null}\n')
    expect(t.acoes).toEqual([
      { tipo: 'permitir', id: 'ok_1', versao: 'v1aaaaaaaaaaaaaa' },
      { tipo: 'recusar', id: 'ok_2', versao: 'v1bbbbbbbbbbbbbb' },
      { tipo: 'abrir', id: null },
    ])
  })

  test('right click on the island asks to hide the notch', () => {
    const t = buildBridge()
    t.ponte.enable()
    t.ultimo().speech(READY)
    t.ultimo().speech('{"v":1,"tipo":"esconder"}\n')
    expect(t.acoes).toEqual([{ tipo: 'esconder' }])
  })

  test('a decision on an old version decides nothing and the notch gets the current list (#557)', () => {
    const t = buildBridge()
    t.ponte.enable()
    t.ponte.send(REQUESTS)
    t.ultimo().speech(READY)
    // the agent changed the request while the person was looking at the notch
    const fresh = { ...REQUESTS.lista[0], versao: 'v2aaaaaaaaaaaaaa', texto: 'Send the email to everyone?' }
    t.ponte.send({ v: 1, tipo: 'pedidos', lista: [fresh, REQUESTS.lista[1]] } as NotchInput)
    const before = t.ultimo().escritas.length
    t.ultimo().speech('{"v":1,"tipo":"permitir","id":"ok_1","versao":"v1aaaaaaaaaaaaaa"}\n')
    t.ultimo().speech('{"v":1,"tipo":"recusar","id":"ok_1","versao":"v1aaaaaaaaaaaaaa"}\n')
    expect(t.acoes).toEqual([])
    expect(t.registros.filter((r) => r.includes('old version'))).toHaveLength(2)
    const reenviadas = t.ultimo().mensagens.slice(before)
    expect(reenviadas.map((m) => m.tipo)).toEqual(['pedidos', 'pedidos'])
    expect(reenviadas[0].lista[0].versao).toBe('v2aaaaaaaaaaaaaa')
    // with the new version, it decides
    t.ultimo().speech('{"v":1,"tipo":"permitir","id":"ok_1","versao":"v2aaaaaaaaaaaaaa"}\n')
    expect(t.acoes).toEqual([{ tipo: 'permitir', id: 'ok_1', versao: 'v2aaaaaaaaaaaaaa' }])
  })

  test('one decision per request until the server answers (#504)', () => {
    const t = buildBridge()
    t.ponte.enable()
    t.ponte.send(REQUESTS)
    t.ultimo().speech(READY)
    const permitir = '{"v":1,"tipo":"permitir","id":"ok_1","versao":"v1aaaaaaaaaaaaaa"}\n'
    t.ultimo().speech(permitir)
    t.ultimo().speech(permitir)
    t.ultimo().speech('{"v":1,"tipo":"recusar","id":"ok_1","versao":"v1aaaaaaaaaaaaaa"}\n')
    expect(t.acoes).toEqual([{ tipo: 'permitir', id: 'ok_1', versao: 'v1aaaaaaaaaaaaaa' }])
    expect(t.registros.filter((r) => r.includes('another decision in flight'))).toHaveLength(2)
    // the answer goes back to the helper and frees the request
    t.ponte.result('ok_1', 'mudou')
    expect(t.ultimo().mensagens.at(-1)).toEqual({ v: 1, tipo: 'decisao', id: 'ok_1', resultado: 'mudou' })
    t.ultimo().speech(permitir)
    expect(t.acoes).toHaveLength(2)
    // an answer for a request that expected nothing does not go to the helper
    const before = t.ultimo().escritas.length
    t.ponte.result('ok_2', 'feita')
    expect(t.ultimo().escritas.length).toBe(before)
  })

  test('question: answer comes back with the index, once until the answer; allow only opens', () => {
    const t = buildBridge()
    t.ponte.enable()
    t.ponte.send({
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
    t.ultimo().speech(READY)
    t.ultimo().speech('{"v":1,"tipo":"responder","id":"ms_1","opcao":5}\n')
    t.ultimo().speech('{"v":1,"tipo":"responder","id":"ms_1","opcao":1}\n')
    t.ultimo().speech('{"v":1,"tipo":"responder","id":"ms_1","opcao":0}\n')
    t.ultimo().speech('{"v":1,"tipo":"permitir","id":"ms_1","versao":"sem-versao"}\n')
    expect(t.acoes).toEqual([
      { tipo: 'responder', id: 'ms_1', opcao: 1 },
      { tipo: 'abrir', id: 'ms_1' },
    ])
    t.ponte.result('ms_1', 'mudou')
    t.ultimo().speech('{"v":1,"tipo":"responder","id":"ms_1","opcao":0}\n')
    expect(t.acoes.at(-1)).toEqual({ tipo: 'responder', id: 'ms_1', opcao: 0 })
  })

  test('speak: one at a time, until the answer goes back to the helper', () => {
    const t = buildBridge()
    t.ponte.enable()
    t.ultimo().speech(READY)
    t.ultimo().speech('{"v":1,"tipo":"falar","n":1,"texto":"hi"}\n')
    t.ultimo().speech('{"v":1,"tipo":"falar","n":2,"texto":"once more"}\n')
    expect(t.acoes).toEqual([{ tipo: 'falar', n: 1, texto: 'hi' }])
    // the text never goes to the log
    expect(t.registros.join(' ')).not.toContain('once more')
    t.ponte.send({ v: 1, tipo: 'fala', n: 1, estado: 'enviando' })
    t.ultimo().speech('{"v":1,"tipo":"falar","n":3,"texto":"not yet"}\n')
    expect(t.acoes).toHaveLength(1)
    t.ponte.send({ v: 1, tipo: 'fala', n: 1, estado: 'respondeu', texto: 'Noted.' })
    expect(t.ultimo().mensagens.at(-1)).toEqual({
      v: 1,
      tipo: 'fala',
      n: 1,
      estado: 'respondeu',
      texto: 'Noted.',
    })
    t.ultimo().speech('{"v":1,"tipo":"falar","n":4,"texto":"now it works"}\n')
    expect(t.acoes.at(-1)).toEqual({ tipo: 'falar', n: 4, texto: 'now it works' })
  })

  test('a request that left the list does not stay stuck', () => {
    const t = buildBridge()
    t.ponte.enable()
    t.ponte.send(REQUESTS)
    t.ultimo().speech(READY)
    t.ultimo().speech('{"v":1,"tipo":"permitir","id":"ok_1","versao":"v1aaaaaaaaaaaaaa"}\n')
    t.ponte.send({ v: 1, tipo: 'pedidos', lista: [] })
    t.ponte.send(REQUESTS)
    t.ultimo().speech('{"v":1,"tipo":"permitir","id":"ok_1","versao":"v1aaaaaaaaaaaaaa"}\n')
    expect(t.acoes).toHaveLength(2)
  })

  test('high risk is not approved in the notch: allow becomes open the app', () => {
    const t = buildBridge()
    t.ponte.enable()
    t.ponte.send(REQUESTS)
    t.ultimo().speech(READY)
    t.ultimo().speech('{"v":1,"tipo":"permitir","id":"ok_2","versao":"v1bbbbbbbbbbbbbb"}\n')
    expect(t.acoes).toEqual([{ tipo: 'abrir', id: 'ok_2' }])
  })

  test('request without a version: not even refuse decides in the notch, it only opens the app', () => {
    const t = buildBridge()
    t.ponte.enable()
    t.ponte.send({
      v: 1,
      tipo: 'pedidos',
      lista: [{ id: 'sv_1', versao: 'sem-versao', agente: 'Lia', texto: 'Send?', risco: 'alto' }],
    })
    t.ultimo().speech(READY)
    t.ultimo().speech('{"v":1,"tipo":"recusar","id":"sv_1","versao":"sem-versao"}\n')
    t.ultimo().speech('{"v":1,"tipo":"permitir","id":"sv_1","versao":"sem-versao"}\n')
    expect(t.acoes).toEqual([
      { tipo: 'abrir', id: 'sv_1' },
      { tipo: 'abrir', id: 'sv_1' },
    ])
  })

  test('a request the app did not send is ignored', () => {
    const t = buildBridge()
    t.ponte.enable()
    t.ponte.send(REQUESTS)
    t.ultimo().speech(READY)
    t.ponte.send({ v: 1, tipo: 'pedidos', lista: [] })
    t.ultimo().speech(
      '{"v":1,"tipo":"permitir","id":"ok_1","versao":"v1aaaaaaaaaaaaaa"}\n{"v":1,"tipo":"abrir","id":"outro"}\n',
    )
    expect(t.acoes).toEqual([])
    expect(t.registros.filter((r) => r.includes('ignored'))).toHaveLength(2)
  })

  test('unknown version or odd line from the helper: logs without the line and carries on', () => {
    const t = buildBridge()
    t.ponte.enable()
    t.ponte.send(REQUESTS)
    t.ultimo().speech(READY)
    t.ultimo().speech('{"v":2,"tipo":"permitir","id":"ok_1"}\nany-secret\n')
    t.ultimo().speech('{"v":1,"tipo":"erro","motivo":"versao_desconhecida","recebida":2}\n')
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
    const t = buildBridge()
    t.ponte.enable()
    t.ultimo().speech('{"v":1,"tipo":"pronto","versoes":[2]}\n')
    expect(t.ponte.estado).toBe('desligada')
    expect(t.ultimo().encerrado).toBe(true)
    expect(t.esperas).toHaveLength(0)
  })

  test('restarts up to 3 times (1 s, 2 s, 4 s) and gives up silently', () => {
    const t = buildBridge()
    t.ponte.enable()
    const waits: number[] = []
    for (let i = 0; i < 3; i++) {
      t.ultimo().fall()
      expect(t.ponte.estado).toBe('esperando')
      waits.push(t.rodaEspera())
    }
    expect(waits).toEqual([1000, 2000, 4000])
    expect(t.processos).toHaveLength(4)
    t.ultimo().fall()
    expect(t.ponte.estado).toBe('desistiu')
    expect(t.esperas.filter((e) => !e.cancelada)).toHaveLength(0)
    expect(t.processos).toHaveLength(4)
    expect(t.registros.at(-1)).toBe('Notch: the helper went down again; the app continues without the notch')
  })

  test('after restarting, sends the held state again', () => {
    const t = buildBridge()
    t.ponte.enable()
    t.ponte.send(REQUESTS)
    t.ultimo().speech(READY)
    t.ultimo().fall()
    t.rodaEspera()
    t.ultimo().speech(READY)
    expect(t.ultimo().mensagens.map((m) => m.tipo)).toEqual(['pedidos'])
  })

  test('60 s up resets the count', () => {
    const t = buildBridge()
    t.ponte.enable()
    t.ultimo().fall()
    t.rodaEspera()
    t.ultimo().fall()
    t.rodaEspera()
    t.passa(60_000)
    t.ultimo().fall()
    expect(t.rodaEspera()).toBe(1000)
  })

  test('turning it on in settings resets the count after giving up', () => {
    const t = buildBridge()
    t.ponte.enable()
    for (let i = 0; i < 3; i++) {
      t.ultimo().fall()
      t.rodaEspera()
    }
    t.ultimo().fall()
    expect(t.ponte.estado).toBe('desistiu')
    t.ponte.enable()
    expect(t.ponte.estado).toBe('ligando')
    expect(t.processos).toHaveLength(5)
    t.ultimo().fall()
    expect(t.rodaEspera()).toBe(1000)
  })

  test('a helper that does not even open counts as a drop and does not take the app down', () => {
    const t = buildBridge({ abreFalha: true })
    t.ponte.enable()
    for (let i = 0; i < 3; i++) t.rodaEspera()
    expect(t.ponte.estado).toBe('desistiu')
  })

  test('turning off sends quit and does not restart', () => {
    const t = buildBridge()
    t.ponte.enable()
    t.ultimo().speech(READY)
    t.ponte.disable()
    expect(t.ultimo().mensagens).toEqual([{ v: 1, tipo: 'encerrar' }])
    expect(t.ultimo().encerrado).toBe(true)
    expect(t.ponte.estado).toBe('desligada')
    expect(t.esperas).toHaveLength(0)
  })

  test('turning off during the wait cancels the restart', () => {
    const t = buildBridge()
    t.ponte.enable()
    t.ultimo().fall()
    t.ponte.disable()
    expect(t.esperas.every((e) => e.cancelada)).toBe(true)
  })
})

// With the helper built (`swift build` in apps/desktop/notch, in the Mac CI), the bridge talks to the
// real binary. Without it (Linux, Windows), the test is skipped.
const binary = join(notchFolder, '.build', 'debug', 'broto-notch')

describe.skipIf(!existsSync(binary))('bridge with the built helper', () => {
  const bridges: NotchBridge[] = []
  // no helper stays alive after the test, even when the test fails
  afterEach(() => {
    for (const p of bridges.splice(0)) p.disable()
  })

  const buildReal = () => {
    const records: string[] = []
    const processes: NotchProcess[] = []
    const bridge = new NotchBridge({
      inicia: () => {
        const p = helperProcess(binary)
        processes.push(p)
        return p
      },
      registra: (t) => records.push(t),
      aoAgir: () => {},
      espera: (_ms, fn) => {
        const t = setTimeout(fn, 1)
        return () => clearTimeout(t)
      },
    })
    bridges.push(bridge)
    return { ponte: bridge, registros: records, processos: processes }
  }

  const until = async (condition: () => boolean) => {
    for (let i = 0; i < 1000 && !condition(); i++) await Bun.sleep(10)
    expect(condition()).toBe(true)
  }

  test(
    'gets ready, refuses an unknown version and quits',
    async () => {
      const { ponte, registros, processos } = buildReal()
      ponte.enable()
      await until(() => ponte.estado === 'pronta')
      ponte.send(REQUESTS)
      // future version line, written straight to the process
      processos[0]?.write('{"v":9,"tipo":"estado"}\n')
      await until(() => registros.includes('Notch: the helper refused version 9'))
      ponte.disable()
      expect(ponte.estado).toBe('desligada')
      expect(processos).toHaveLength(1)
    },
    { timeout: 20_000 },
  )

  test(
    'goes down and is restarted',
    async () => {
      const { ponte, registros, processos } = buildReal()
      ponte.enable()
      await until(() => ponte.estado === 'pronta')
      processos[0]?.encerra()
      await until(() => processos.length === 2 && ponte.estado === 'pronta')
      expect(registros).toContain('Notch: the helper went down; restarting (1 of 3)')
    },
    { timeout: 20_000 },
  )
})

describe('"Broto in the notch" setting (step 5)', () => {
  const base = { plataforma: 'darwin', temAjudante: true, escolha: null, temNotch: true }

  test('with no choice, it is on by default on Mac, with or without a notch', () => {
    expect(enabledNotch(base)).toBe(true)
    expect(enabledNotch({ ...base, temNotch: false })).toBe(true)
  })

  test('the choice of the person counts both ways', () => {
    expect(enabledNotch({ ...base, escolha: false })).toBe(false)
    expect(enabledNotch({ ...base, temNotch: false, escolha: true })).toBe(true)
  })

  test('on Windows it is on by default, with no notch at all; the person can turn it off', () => {
    const win = { ...base, plataforma: 'win32', temNotch: false }
    expect(enabledNotch(win)).toBe(true)
    expect(enabledNotch({ ...win, escolha: false })).toBe(false)
  })

  test('on Linux or without the helper in the app, it never turns on', () => {
    expect(enabledNotch({ ...base, plataforma: 'linux', escolha: true })).toBe(false)
    expect(enabledNotch({ ...base, temAjudante: false, escolha: true })).toBe(false)
    expect(enabledNotch({ ...base, plataforma: 'win32', temAjudante: false })).toBe(false)
  })

  test('asks the helper with no environment and with a deadline; failure counts as no notch', async () => {
    const seen: unknown[] = []
    expect(
      await questionHasNotch('/app/broto-notch', async (c, a, o) => {
        seen.push(c, a, o)
        return '1\n'
      }),
    ).toBe(true)
    expect(seen).toEqual(['/app/broto-notch', ['--tem-notch'], { timeout: 3000, env: {} }])
    expect(await questionHasNotch('/x', async () => '0\n')).toBe(false)
    expect(await questionHasNotch('/x', async () => 'maybe')).toBe(false)
    expect(
      await questionHasNotch('/x', async () => {
        throw new Error('did not open')
      }),
    ).toBe(false)
  })

  test('turning off quits the helper and it does not come back on its own', () => {
    let encerrou = 0
    let starts = 0
    const bridge = new NotchBridge({
      inicia: () => {
        starts++
        return { write() {}, onRead() {}, onExit() {}, encerra: () => encerrou++ }
      },
      registra() {},
      aoAgir() {},
      espera: () => () => {},
    })
    bridge.enable()
    bridge.disable()
    expect(encerrou).toBe(1)
    expect(bridge.estado).toBe('desligada')
    expect(starts).toBe(1)
  })
})

describe('notch decision on the server (#557, #504)', () => {
  const build = (responses: (NotchDecisionResult | Error)[]) => {
    const calls: { id: string; decisao: string; versao: string }[] = []
    const answered: [string, NotchDecisionResult][] = []
    const givenResponses: [string, number][] = []
    const utterances: [number, string][] = []
    const records: string[] = []
    let recargas = 0
    const abertos: (string | null)[] = []
    const deps = {
      decide: async (id: string, decision: 'approved' | 'declined', version: string) => {
        calls.push({ id, decisao: decision, versao: version })
        const r = responses.shift() ?? 'feita'
        if (r instanceof Error) throw r
        return r
      },
      responde: async (id: string, option: number) => {
        givenResponses.push([id, option])
        const r = responses.shift() ?? 'feita'
        if (r instanceof Error) throw r
        return r
      },
      fala: async (n: number, text: string) => {
        utterances.push([n, text])
      },
      resultado: (id: string, r: NotchDecisionResult) => answered.push([id, r]),
      recarrega: async () => {
        recargas++
      },
      abre: (id: string | null) => abertos.push(id),
      registra: (t: string) => records.push(t),
    }
    return {
      deps,
      chamadas: calls,
      respondidas: answered,
      respostasDadas: givenResponses,
      falas: utterances,
      registros: records,
      abertos,
      recargas: () => recargas,
    }
  }

  test('answering a question goes to the server with the option and returns the result', async () => {
    const t = build(['feita'])
    expect(await takesNotchAction({ tipo: 'responder', id: 'ms_1', opcao: 2 }, t.deps)).toBe('feita')
    expect(t.respostasDadas).toEqual([['ms_1', 2]])
    expect(t.chamadas).toEqual([])
    expect(t.respondidas).toEqual([['ms_1', 'feita']])
    expect(t.recargas()).toBe(1)
  })

  test('hide turns the notch off, without going to the server', async () => {
    const t = build([])
    let escondeu = 0
    expect(await takesNotchAction({ tipo: 'esconder' }, { ...t.deps, esconde: () => escondeu++ })).toBeNull()
    expect(escondeu).toBe(1)
    expect(t.chamadas).toEqual([])
  })

  test('speak goes to whoever sends to the right arm, with no request result', async () => {
    const t = build([])
    expect(
      await takesNotchAction({ tipo: 'falar', n: 3, texto: 'Which is the most urgent?' }, t.deps),
    ).toBeNull()
    expect(t.falas).toEqual([[3, 'Which is the most urgent?']])
    expect(t.respondidas).toEqual([])
  })

  test('allow and refuse go to the server with the version the person saw', async () => {
    const t = build(['feita', 'feita'])
    expect(await takesNotchAction({ tipo: 'permitir', id: 'ok_1', versao: 'v1' }, t.deps)).toBe('feita')
    expect(await takesNotchAction({ tipo: 'recusar', id: 'ok_2', versao: 'v9' }, t.deps)).toBe('feita')
    expect(t.chamadas).toEqual([
      { id: 'ok_1', decisao: 'approved', versao: 'v1' },
      { id: 'ok_2', decisao: 'declined', versao: 'v9' },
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
    const t = build(['mudou'])
    expect(await takesNotchAction({ tipo: 'permitir', id: 'ok_1', versao: 'v1' }, t.deps)).toBe('mudou')
    expect(t.chamadas).toHaveLength(1)
    expect(t.respondidas).toEqual([['ok_1', 'mudou']])
    expect(t.recargas()).toBe(1)
    expect(t.abertos).toEqual([])
    expect(t.registros).toEqual(['Notch: the request changed or was already decided; reloading'])
  })

  test('server refuses (session, permission): the notch says so, the app opens on the request', async () => {
    const t = build(['erro'])
    expect(await takesNotchAction({ tipo: 'permitir', id: 'ok_1', versao: 'v1' }, t.deps)).toBe('erro')
    expect(t.respondidas).toEqual([['ok_1', 'erro']])
    expect(t.abertos).toEqual(['ok_1'])
  })

  test('a network failure also frees the notch and opens the app, without breaking', async () => {
    const t = build([new Error('offline')])
    expect(await takesNotchAction({ tipo: 'recusar', id: 'ok_1', versao: 'v1' }, t.deps)).toBe('erro')
    expect(t.respondidas).toEqual([['ok_1', 'erro']])
    expect(t.abertos).toEqual(['ok_1'])
    expect(t.recargas()).toBe(1)
  })

  test('a reload that fails blocks nothing', async () => {
    const t = build(['feita'])
    t.deps.recarrega = async () => {
      throw new Error('offline')
    }
    expect(await takesNotchAction({ tipo: 'permitir', id: 'ok_1', versao: 'v1' }, t.deps)).toBe('feita')
    expect(t.registros).toEqual(['Notch: could not reload the requests'])
  })

  test('open only opens the app, without deciding anything', async () => {
    const t = build([])
    expect(await takesNotchAction({ tipo: 'abrir', id: 'ok_2' }, t.deps)).toBeNull()
    expect(t.abertos).toEqual(['ok_2'])
    expect(t.chamadas).toEqual([])
  })
})
