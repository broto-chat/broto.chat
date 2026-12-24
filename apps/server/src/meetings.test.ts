/** Reuniões transcritas. Sem rede: o motor de voz e a IA são falsos. */

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import type { Meeting, MeetingSnippet } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'
import {
  extractActions,
  fixName,
  isEcho,
  readSummaryBefore,
  splitTitle,
  summaryActionMark,
  summaryRequest,
  textTranscript,
  timeMark,
} from './meetings'

setDefaultTimeout(30_000)

const snippet = (who: 'eu' | 'outros', startMs: number, endMs: number, text: string): MeetingSnippet => ({
  id: `${who}${startMs}`,
  reuniaoId: 'r',
  quem: who,
  inicioMs: startMs,
  fimMs: endMs,
  texto: text,
})

describe('the meeting text', () => {
  test('echo is the microphone repeating the speaker at the same time', () => {
    const other = snippet(
      'outros',
      10_000,
      14_000,
      'O lançamento fica para a próxima quinta-feira, combinado?',
    )
    expect(
      isEcho(snippet('eu', 10_300, 14_200, 'lançamento fica para próxima quinta feira combinado'), other),
    ).toBe(true)
    // a mesma frase, mas bem depois: é a pessoa repetindo, não eco
    expect(isEcho(snippet('eu', 30_000, 33_000, 'lançamento fica para próxima quinta feira'), other)).toBe(
      false,
    )
    // ao mesmo tempo, mas outra fala
    expect(isEcho(snippet('eu', 11_000, 13_000, 'Combinado, eu aviso o time de vendas hoje'), other)).toBe(
      false,
    )
  })

  test('the transcript joins consecutive speech and marks the time', () => {
    const t = textTranscript(
      [
        snippet('outros', 65_000, 68_000, 'E o orçamento?'),
        snippet('eu', 0, 3000, 'Bom dia.'),
        snippet('eu', 3500, 6000, 'Vamos começar.'),
      ],
      'Ana',
    )
    expect(t).toBe('[0:00] Ana: Bom dia. Vamos começar.\n[1:05] Others: E o orçamento?')
    expect(timeMark(3_725_000)).toBe('1:02:05')
  })

  test('the suggested title comes from the last line', () => {
    expect(splitTitle('Abertura.\n\n### Decisões\n- X\n\nTítulo: Planejamento do Q1')).toEqual({
      resumo: 'Abertura.\n\n### Decisões\n- X',
      titulo: 'Planejamento do Q1',
    })
    expect(splitTitle('Só o resumo').titulo).toBeNull()
    expect(splitTitle('Resumo\n**Título:** "Daily"').titulo).toBe('Daily')
  })

  test('the request carries notes, participants and transcript', () => {
    const r = {
      titulo: 'Daily',
      inicio: 0,
      fim: 900_000,
      notas: '- prazo do relatório',
      evento: {
        id: 'e',
        provedor: 'google',
        link: null,
        participantes: [{ nome: 'Beto', email: 'b@x.com' }],
      },
    } as Meeting
    const p = summaryRequest(r, [snippet('outros', 0, 1000, 'Entrego sexta.')], 'Ana')
    expect(p).toContain('Invited participants: Beto <b@x.com>')
    expect(p).toContain('Duration: 15:00')
    expect(p).toContain('## Notes from the person\n- prazo do relatório')
    expect(p).toContain('[0:00] Others: Entrego sexta.')
  })
})

const dir = temporaryFolder('broto-reunioes-')
const database = new Db(join(dir, 'b.db'))
let app: ReturnType<typeof createApp>
let cookie = ''
let cookieBeto = ''
let ws = ''
/** o que o motor de voz falso "ouve" em cada pedido, em ordem */
const ouvidos: string[] = []
/** quantas próximas chamadas ao motor de voz falham */
let outsideVoice = 0

const cadastra = async (name: string, email: string) => {
  const r = await app.app.request('http://localhost/api/account/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: name, email, senha: 'senha-bem-longa-1' }),
  })
  return {
    cookie: (r.headers.get('set-cookie') ?? '').split(';')[0] ?? '',
    ws: ((await r.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id ?? '',
  }
}

beforeAll(async () => {
  const cfg = config({
    DATA_DIR: dir,
    OLLAMA_URL: 'http://127.0.0.1:1',
    LIMITE_TENTATIVAS: '1000',
    VOZ_URL: 'http://whisper.teste/v1',
  })
  const voiceSearch = (async () => {
    if (outsideVoice > 0) {
      outsideVoice--
      return new Response('fora do ar', { status: 503 })
    }
    return Response.json({ text: ouvidos.shift() ?? '' })
  }) as unknown as typeof fetch
  app = createApp({
    config: cfg,
    db: database,
    cifra: await createCipher('s'.repeat(32)),
    buscaVoz: voiceSearch,
  })
  const ana = await cadastra('Ana', 'ana@reuniao.test')
  cookie = ana.cookie
  ws = ana.ws
  const beto = await cadastra('Beto', 'beto@reuniao.test')
  cookieBeto = beto.cookie
  // Beto é do mesmo time: mesmo assim não vê as reuniões da Ana
  const idBeto = database.members(beto.ws)[0]?.id as string
  database.addMember(ws, idBeto, 'member')
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

const send = (method: string, path: string, body?: unknown, who = cookie) =>
  app.app.request(`http://localhost/api/w/${ws}/meetings${path}`, {
    method: method,
    headers: { cookie: who, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
const speech = (id: string, who: 'eu' | 'outros', start: number, end: number, text: string) => {
  ouvidos.push(text)
  return app.app.request(
    `http://localhost/api/w/${ws}/meetings/${id}/excerpts?quem=${who}&inicio=${start}&fim=${end}`,
    { method: 'POST', headers: { cookie, 'content-type': 'audio/wav' }, body: new Uint8Array(64) },
  )
}
const wait = async (id: string, state: Meeting['estado']) => {
  for (let i = 0; i < 200; i++) {
    const r = database.meeting(id)
    if (r?.estado === state) return r
    await Bun.sleep(5)
  }
  throw new Error(`a reunião não chegou a ${state}`)
}

describe('a meeting from the start to the summary', () => {
  test('records the snippets, discards the echo and summarizes at the end', async () => {
    const r = (await (await send('POST', '', { titulo: 'Reunião de 16/12, 14:30' })).json()) as Meeting
    expect(r.estado).toBe('recording')

    expect((await speech(r.id, 'outros', 0, 4000, 'O relatório sai na sexta, combinado?')).status).toBe(201)
    // o microfone pegou o alto-falante: não entra
    const echo = await speech(r.id, 'eu', 200, 4100, 'relatório sai na sexta combinado')
    expect(await echo.json()).toEqual({ trecho: null })
    expect((await speech(r.id, 'eu', 4500, 6000, 'Combinado, eu reviso antes.')).status).toBe(201)
    // silêncio que o motor não entendeu não vira trecho
    expect(await (await speech(r.id, 'outros', 7000, 8000, '')).json()).toEqual({ trecho: null })

    await send('PATCH', `/${r.id}`, { notas: '- relatório: sexta' })
    // a reunião é só de quem gravou
    expect((await send('GET', `/${r.id}`, undefined, cookieBeto)).status).toBe(404)

    const read = (await (await send('GET', `/${r.id}`)).json()) as { trechos: MeetingSnippet[] }
    expect(read.trechos.map((t) => [t.quem, t.texto])).toEqual([
      ['outros', 'O relatório sai na sexta, combinado?'],
      ['eu', 'Combinado, eu reviso antes.'],
    ])

    expect(((await (await send('POST', `/${r.id}/finish`)).json()) as Meeting).estado).toBe('summarizing')
    // terminada, não aceita mais fala
    expect((await speech(r.id, 'eu', 9000, 9500, 'mais uma')).status).toBe(409)
    ouvidos.length = 0
    // sem IA de verdade (a agente da demonstração), o resumo junta as notas e as falas
    const ready = await wait(r.id, 'ready')
    expect(ready.resumo).toContain('- relatório: sexta')
    expect(ready.resumo).toContain('Ana: Combinado, eu reviso antes.')
    expect(ready.fim).toBeGreaterThanOrEqual(ready.inicio)
  })

  test('the voice engine being down does not lose the snippet: it stays stored and becomes text before the notes', async () => {
    const r = (await (await send('POST', '', { titulo: 'Reunião de 16/12, 15:00' })).json()) as Meeting
    outsideVoice = 1
    ouvidos.length = 0
    const fell = await app.app.request(
      `http://localhost/api/w/${ws}/meetings/${r.id}/excerpts?quem=outros&inicio=0&fim=3000`,
      { method: 'POST', headers: { cookie, 'content-type': 'audio/wav' }, body: new Uint8Array(64) },
    )
    expect(fell.status).toBe(202)
    expect(await fell.json()).toEqual({ trecho: null, pendente: true })
    expect(database.meetingAudios(r.id).map((a) => [a.estado, a.tentativas])).toEqual([['pending', 1]])
    expect(database.snippetsOf(r.id)).toHaveLength(0)
    // o motor voltou: ao terminar, o trecho guardado vira texto e entra nas notas
    ouvidos.push('Fechamos o orçamento em março.')
    await send('POST', `/${r.id}/finish`)
    const ready = await wait(r.id, 'ready')
    expect(database.snippetsOf(r.id).map((t) => t.texto)).toEqual(['Fechamos o orçamento em março.'])
    expect(database.meetingAudios(r.id).map((a) => a.estado)).toEqual(['done'])
    expect(ready.resumo).toContain('Fechamos o orçamento em março.')
    // apagar a reunião leva o áudio junto
    await send('DELETE', `/${r.id}`)
    expect(existsSync(join(dir, 'reunioes', r.id))).toBe(false)
  })

  test('redoing the transcript uses the stored audio and swaps the snippets', async () => {
    const r = (await (await send('POST', '', { titulo: 'Reunião de 16/12, 16:00' })).json()) as Meeting
    ouvidos.length = 0
    await speech(r.id, 'outros', 0, 3000, 'Fechamos em marco.')
    await speech(r.id, 'eu', 3500, 5000, 'Perfeito.')
    await send('POST', `/${r.id}/finish`)
    await wait(r.id, 'ready')
    // o motor agora entende melhor; legenda-fantasma no meio sai
    ouvidos.push('Fechamos em março.', 'Perfeito, combinado.')
    expect((await send('POST', `/${r.id}/retranscribe`)).status).toBe(202)
    for (let i = 0; i < 200 && database.snippetsOf(r.id)[0]?.texto !== 'Fechamos em março.'; i++)
      await Bun.sleep(5)
    expect(database.snippetsOf(r.id).map((t) => [t.quem, t.texto])).toEqual([
      ['outros', 'Fechamos em março.'],
      ['eu', 'Perfeito, combinado.'],
    ])
  })

  test('with AI, the summary comes from the main agent and the automatic title is swapped', async () => {
    const main = database.workspace(ws)?.ajustes.principalId as string
    database.updateAgent(main, { provedor: 'anthropic', modelo: 'claude-x' })
    let request = ''
    const original = app.motor.provider.bind(app.motor)
    app.motor.provider = () => ({
      responde: async (p) => {
        const t = p.turnos[0]
        request = t && 'texto' in t ? t.texto : ''
        return {
          texto:
            'Alinhamento do relatório.\n\n### Próximos passos\n- [ ] Ana: revisar\n\nTítulo: Relatório da semana',
          chamadas: [],
          uso: { entrada: 1, saida: 1 },
        }
      },
    })
    try {
      const r = (await (await send('POST', '', { titulo: 'Reunião de 17/12, 09:00' })).json()) as Meeting
      await speech(r.id, 'outros', 0, 2000, 'Quem revisa o relatório?')
      await send('POST', `/${r.id}/finish`)
      const ready = await wait(r.id, 'ready')
      expect(request).toContain('[0:00] Others: Quem revisa o relatório?')
      expect(ready.titulo).toBe('Relatório da semana')
      expect(ready.resumo).toBe('Alinhamento do relatório.\n\n### Próximos passos\n- [ ] Ana: revisar')

      // o próximo passo vira ação; marcar feita marca no texto; virar tarefa põe no quadro
      const read = (await (await send('GET', `/${r.id}`)).json()) as {
        acoes: { id: string; texto: string; dono: string }[]
      }
      expect(read.acoes.map((a) => [a.dono, a.texto])).toEqual([['Ana', 'revisar']])
      const action = read.acoes[0] as { id: string }
      expect(((await (await send('GET', '/actions')).json()) as unknown[]).length).toBeGreaterThan(0)
      await send('PATCH', `/actions/${action.id}`, { feita: true })
      expect(database.meeting(r.id)?.resumo).toContain('- [x] Ana: revisar')
      const task = (await (await send('POST', `/actions/${action.id}/task`)).json()) as { titulo: string }
      expect(task.titulo).toBe('revisar')
      // Beto não mexe nas ações da Ana
      expect((await send('PATCH', `/actions/${action.id}`, { feita: false }, cookieBeto)).status).toBe(404)

      // o nome errado na transcrição: troca e entra no dicionário
      await send('POST', `/${r.id}/correct`, { de: 'relatório', para: 'Relatório Q4' })
      expect(database.snippetsOf(r.id)[0]?.texto).toBe('Quem revisa o Relatório Q4?')
      expect(database.voiceDictionary(ws)).toContain('Relatório Q4')

      // título escrito pela pessoa fica
      await send('PATCH', `/${r.id}`, { titulo: 'Relatório com o Beto' })
      await send('POST', `/${r.id}/summarize`)
      expect((await wait(r.id, 'ready')).titulo).toBe('Relatório com o Beto')

      // a IA falhou: fica marcada, e dá para tentar de novo
      app.motor.provider = () => ({
        responde: async () => {
          throw new Error('fora do ar')
        },
      })
      await send('POST', `/${r.id}/summarize`)
      expect((await wait(r.id, 'failed')).erro).toContain('Tente de novo')
    } finally {
      app.motor.provider = original
    }
  })

  test('the model changes the format, and one can ask about one meeting or all', async () => {
    const main = database.workspace(ws)?.ajustes.principalId as string
    database.updateAgent(main, { provedor: 'anthropic', modelo: 'claude-x' })
    const requests: { sistema: string; texto: string }[] = []
    const original = app.motor.provider.bind(app.motor)
    app.motor.provider = () => ({
      responde: async (p) => {
        const t = p.turnos[0]
        requests.push({ sistema: p.sistema, texto: t && 'texto' in t ? t.texto : '' })
        return { texto: 'A Ana revisa até sexta [0:00].', chamadas: [], uso: { entrada: 1, saida: 1 } }
      },
    })
    try {
      const r = (await (await send('POST', '', { titulo: 'Reunião de 18/12, 10:00' })).json()) as Meeting
      await speech(r.id, 'outros', 0, 2000, 'Quem revisa o contrato?')
      await send('POST', `/${r.id}/finish`)
      await wait(r.id, 'ready')
      expect(requests.at(-1)?.sistema).toContain('"### Decisions"')

      await send('POST', `/${r.id}/summarize`, { modelo: 'daily' })
      expect((await wait(r.id, 'ready')).modelo).toBe('daily')
      expect(requests.at(-1)?.sistema).toContain('one "### " per person who spoke')
      expect((await send('POST', `/${r.id}/summarize`, { modelo: 'inventado' })).status).toBe(200)
      expect((await wait(r.id, 'ready')).modelo).toBe('daily')

      // sobre uma reunião: vai a transcrição; o histórico entra para entender a continuação
      const p1 = await send('POST', `/${r.id}/ask`, {
        pergunta: 'E até quando?',
        historico: [{ pergunta: 'Quem revisa?', resposta: 'A Ana.' }],
      })
      expect(await p1.json()).toEqual({
        pergunta: 'E até quando?',
        resposta: 'A Ana revisa até sexta [0:00].',
      })
      expect(requests.at(-1)?.texto).toContain('[0:00] Others: Quem revisa o contrato?')
      expect(requests.at(-1)?.texto).toContain('Question: Quem revisa?\nAnswer: A Ana.')
      expect(requests.at(-1)?.texto.endsWith('## Question\nE até quando?')).toBe(true)
      // sobre todas: vão os resumos das reuniões da pessoa
      expect((await send('POST', '/ask', { pergunta: 'O que prometi esta semana?' })).status).toBe(200)
      expect(requests.at(-1)?.texto).toContain('# Relatório com o Beto')
      // a reunião dos outros não responde
      expect((await send('POST', `/${r.id}/ask`, { pergunta: 'oi' }, cookieBeto)).status).toBe(404)
    } finally {
      app.motor.provider = original
      database.updateAgent(main, { provedor: 'demo', modelo: 'demo' })
    }
    // sem IA: a resposta diz como ligar
    const withoutAi = (await (await send('POST', '/ask', { pergunta: 'oi' })).json()) as { resposta: string }
    expect(withoutAi.resposta).toContain('ligue um provedor')
  })

  test('lists only the person own, and deleting takes the snippets along', async () => {
    const my = (await (await send('GET', '')).json()) as Meeting[]
    expect(my).toHaveLength(4)
    expect((await (await send('GET', '', undefined, cookieBeto)).json()) as Meeting[]).toHaveLength(0)
    const id = my[1]?.id as string
    expect((await send('DELETE', `/${id}`)).status).toBe(204)
    expect(database.snippetsOf(id)).toHaveLength(0)
    expect((await send('GET', `/${id}`)).status).toBe(404)
  })
})

describe('the notes as data', () => {
  const summary = [
    'Abertura.',
    '### Próximos passos',
    '- [ ] Ana: mandar a proposta (sexta) [12:30]',
    '- [x] Revisar o contrato',
    '- tópico comum',
  ].join('\n')

  test('the next steps become actions with owner, due date and done', () => {
    expect(extractActions(summary)).toEqual([
      { texto: 'mandar a proposta', dono: 'Ana', prazo: 'sexta', feita: false },
      { texto: 'Revisar o contrato', dono: null, prazo: null, feita: true },
    ])
  })

  test('marking an action changes only its line', () => {
    expect(summaryActionMark(summary, 'mandar a proposta', true)).toContain('- [x] Ana: mandar a proposta')
    expect(summaryActionMark(summary, 'Revisar o contrato', false)).toContain('- [ ] Revisar o contrato')
  })

  test('fixing a name swaps only the whole word', () => {
    expect(fixName('O Lodi e o lodinho falaram com LODI.', 'Lodi', 'Rodi')).toBe(
      'O Rodi e o lodinho falaram com Rodi.',
    )
  })

  test('the earlier summary comes from the JSON, even with text around it', () => {
    expect(readSummaryBefore('Aqui: {"abertura":"Proposta pendente","pontos":["a","b","c","d"]}')).toEqual({
      abertura: 'Proposta pendente',
      pontos: ['a', 'b', 'c'],
    })
    expect(readSummaryBefore('sem json')).toBeNull()
  })

  test('with earlier notes, the request separates what was written during', () => {
    const r = {
      ...({} as Meeting),
      titulo: 'Daily',
      notas: '### Antes da reunião\n- pauta\n- falar do contrato',
      notasInicio: '### Antes da reunião\n- pauta',
      evento: null,
      fim: null,
    }
    const p = summaryRequest(r, [], 'Ana', ['Broto', 'Seiva'])
    expect(p).toContain('Correct names: Broto, Seiva')
    expect(p).toContain('## Notes from before the meeting\n### Antes da reunião\n- pauta')
    expect(p).toContain('## Notes from the person during the meeting\n- falar do contrato')
  })
})
