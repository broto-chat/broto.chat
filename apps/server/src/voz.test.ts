/** ADR 0077: mensagens de voz. Sem rede: o motor de transcrição é falso. */

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import type { AiAccount, VoiceSituation } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'
import { LocalVoice } from './localVoice'
import { chooseVoiceEngine, transcribe, voiceEngine } from './voice'

setDefaultTimeout(30_000)

describe('which engine transcribes', () => {
  const de = (v: Record<string, string>) => (n: string) => v[n]
  test('the voice one wins; otherwise the OpenAI or Groq account; OpenRouter and nothing do not transcribe', () => {
    expect(voiceEngine(de({ VOZ_URL: 'http://whisper.local:8000/v1/', OPENAI_API_KEY: 'k' }))).toEqual({
      url: 'http://whisper.local:8000/v1',
      chave: '',
      modelo: 'whisper-1',
    })
    expect(voiceEngine(de({ OPENAI_API_KEY: 'k' }))).toEqual({
      url: 'https://api.openai.com/v1',
      chave: 'k',
      modelo: 'whisper-1',
    })
    expect(
      voiceEngine(de({ OPENAI_API_KEY: 'g', OPENAI_BASE_URL: 'https://api.groq.com/openai/v1' }))?.modelo,
    ).toBe('whisper-large-v3-turbo')
    expect(
      voiceEngine(de({ OPENAI_API_KEY: 'o', OPENAI_BASE_URL: 'https://openrouter.ai/api/v1' })),
    ).toBeNull()
    expect(voiceEngine(de({}))).toBeNull()
  })

  test('sends the audio, the model and the team names; empty text is nothing', async () => {
    let form: FormData | null = null
    let auth = ''
    const busca = (async (_u: string, init: RequestInit) => {
      form = init.body as FormData
      auth = String((init.headers as Record<string, string>).authorization ?? '')
      return Response.json({ text: '  Resuma   o dia  ' })
    }) as unknown as typeof fetch
    const m = { url: 'https://api.openai.com/v1', chave: 'k', modelo: 'whisper-1' }
    expect(
      await transcribe(m, new Uint8Array([1, 2]), 'audio/webm', { nomes: ['Seiva', 'geral'], busca }),
    ).toBe('Resuma o dia')
    const f = form as unknown as FormData
    expect(f.get('model')).toBe('whisper-1')
    expect(f.get('prompt')).toBe('Seiva, geral.')
    expect((f.get('file') as File).name).toBe('voz.webm')
    expect(auth).toBe('Bearer k')
    const vazio = (async () => Response.json({ text: '' })) as unknown as typeof fetch
    expect(await transcribe(m, new Uint8Array([1]), 'audio/mp4', { busca: vazio })).toBeNull()
  })
})

describe('the engine chosen in Settings', () => {
  const conta = (o: Partial<AiAccount>): AiAccount => ({
    id: 'c1',
    workspaceId: 'w',
    provedor: 'openai',
    apelido: 'OpenAI do time',
    email: '',
    plano: '',
    ordem: 0,
    estado: 'active',
    limiteAte: null,
    ultimos4: '',
    criadoPor: null,
    criadoEm: 0,
    atualizadoEm: 0,
    removidaEm: null,
    ...o,
  })
  const escolhe = (
    motor: Parameters<typeof chooseVoiceEngine>[0]['motor'],
    o: { contas?: AiAccount[]; segredos?: Record<string, string>; chaveDaConta?: string } = {},
  ) =>
    chooseVoiceEngine({
      motor,
      chave: (n) => o.segredos?.[n],
      contas: o.contas ?? [],
      chaveDaConta: () => o.chaveDaConta ?? '',
    })

  test('an existing account transcribes with its own key; OpenRouter, paused or without a key, no', () => {
    const m = { tipo: 'conta', contaId: 'c1', modelo: 'gpt-4o-mini-transcribe' } as const
    expect(escolhe(m, { contas: [conta({})], chaveDaConta: 'sk-1' })).toEqual({
      tipo: 'api',
      url: 'https://api.openai.com/v1',
      chave: 'sk-1',
      modelo: 'gpt-4o-mini-transcribe',
      descricao: 'OpenAI do time, gpt-4o-mini-transcribe',
    })
    const groq = conta({ enderecoBase: 'https://api.groq.com/openai/v1/' })
    expect(escolhe(m, { contas: [groq], chaveDaConta: 'g' })?.tipo === 'api' && 'url').toBe('url')
    expect(
      escolhe(m, { contas: [conta({ enderecoBase: 'https://openrouter.ai/api/v1' })], chaveDaConta: 'o' }),
    ).toBeNull()
    expect(escolhe(m, { contas: [conta({ estado: 'disabled' })], chaveDaConta: 'k' })).toBeNull()
    expect(escolhe(m, { contas: [conta({})] })).toBeNull()
    expect(escolhe(m, { contas: [] })).toBeNull()
  })

  test('voice-only key: OpenAI and Groq ask for a key; a team service may not ask', () => {
    const groq = { tipo: 'chave', provedor: 'groq', modelo: 'whisper-large-v3-turbo' } as const
    expect(escolhe(groq)).toBeNull()
    expect(escolhe(groq, { segredos: { VOZ_API_KEY: 'gsk' } })).toMatchObject({
      url: 'https://api.groq.com/openai/v1',
      chave: 'gsk',
      descricao: 'Groq, whisper-large-v3-turbo',
    })
    expect(
      escolhe({ tipo: 'chave', provedor: 'outro', url: 'http://whisper:8000/v1/', modelo: 'parakeet' }),
    ).toMatchObject({ url: 'http://whisper:8000/v1', chave: '' })
  })

  test('local and automatic', () => {
    expect(escolhe({ tipo: 'local', modelo: 'parakeet-tdt-v3' })).toEqual({
      tipo: 'local',
      modelo: 'parakeet-tdt-v3',
      descricao: 'Parakeet TDT v3, on this server',
    })
    expect(escolhe(null, { segredos: { OPENAI_API_KEY: 'k' } })).toMatchObject({
      tipo: 'api',
      modelo: 'whisper-1',
    })
    expect(escolhe(null)).toBeNull()
  })
})

const dir = temporaryFolder('broto-voz-')
const banco = new Db()
let app: ReturnType<typeof createApp>
let cookie = ''
let ws = ''
let falha = false
let chamadasVoz = 0
const tokens = new TextEncoder().encode('tokens')
const hash = createHash('sha256').update(tokens).digest('hex')
// o modelo local de mentira: baixa sem rede e "ouve" sempre a mesma frase
const vozLocal = new LocalVoice({
  dataDir: join(dir, 'voz-teste'),
  plataforma: 'teste-x64',
  pacote: { sha512: createHash('sha512').update(tokens).digest('base64'), bytes: tokens.length },
  catalogo: [
    {
      id: 'parakeet-tdt-v3',
      nome: 'Parakeet TDT v3',
      descricao: '',
      repositorio: 'teste/p',
      revisao: 'r',
      tipo: 'transducer',
      arquivos: ['e', 'd', 'j', 't'].map((nome) => ({ nome, bytes: tokens.length, sha256: hash })),
    },
  ],
  busca: (async () => new Response(tokens)) as unknown as typeof fetch,
  extrai: async (_t, destino) => {
    mkdirSync(join(destino, 'package'), { recursive: true })
    writeFileSync(join(destino, 'package', 'sherpa-onnx.node'), '')
  },
  carregaAddon: () => ({
    createOfflineRecognizerAsync: async () => ({}),
    createOfflineStream: () => ({}),
    acceptWaveformOffline: () => {},
    decodeOfflineStreamAsync: async () => JSON.stringify({ text: 'Teo, revisa o PR da tela de conta' }),
  }),
})

beforeAll(async () => {
  const cfg = config({
    DATA_DIR: dir,
    OLLAMA_URL: 'http://127.0.0.1:1',
    LIMITE_TENTATIVAS: '1000',
    VOZ_URL: 'http://whisper.teste/v1',
  })
  const buscaVoz = (async () => {
    chamadasVoz++
    return falha
      ? new Response('ocupado', { status: 503 })
      : Response.json({ text: 'Schedule the meeting for tomorrow' })
  }) as unknown as typeof fetch
  app = createApp({ config: cfg, db: banco, cifra: await createCipher('s'.repeat(32)), buscaVoz, vozLocal })
  const r = await app.app.request('http://localhost/api/account/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: 'Ana', email: 'ana@voz.test', senha: 'senha-bem-longa-1' }),
  })
  cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  ws = ((await r.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id ?? ''
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

const sobe = async (conv: string) => {
  const r = await app.app.request(`http://localhost/api/w/${ws}/conversations/${conv}/attachments`, {
    method: 'POST',
    headers: {
      cookie,
      'content-type': 'application/octet-stream',
      'x-nome': 'voz.webm',
      'x-tipo': 'audio/webm',
    },
    body: new Uint8Array([26, 69, 223, 163, 1, 2, 3]),
  })
  return ((await r.json()) as { id: string }).id
}
const envia = (conv: string, corpo: unknown) =>
  app.app.request(`http://localhost/api/w/${ws}/conversations/${conv}/messages`, {
    method: 'POST',
    headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify(corpo),
  })

test('the voice becomes the message text; without a transcript, only the audio goes and the agent knows', async () => {
  const [seiva] = banco.agents(ws)
  const ana = banco.personByEmail('ana@voz.test')
  if (!seiva || !ana) throw new Error('sem dados')
  const conv = banco.createFastConversation(ws, ana.id, seiva)

  const vz = await app.app.request(`http://localhost/api/w/${ws}/voice`, { headers: { cookie } })
  expect(await vz.json()).toMatchObject({
    transcreve: true,
    motor: null,
    usando: 'Other OpenAI-compatible, whisper-1',
    localDisponivel: true,
  })

  const a1 = await sobe(conv.id)
  const r1 = await envia(conv.id, { texto: '', anexos: [a1], voz: { anexo: a1, duracaoMs: 4200 } })
  expect(r1.status).toBe(201)
  const m1 = (await r1.json()) as { texto: string; partes: unknown[] }
  expect(m1.texto).toBe('Schedule the meeting for tomorrow')
  expect(m1.partes[0]).toMatchObject({
    tipo: 'attachment',
    id: a1,
    voz: { duracaoMs: 4200, transcrita: true },
  })

  falha = true
  const a2 = await sobe(conv.id)
  const r2 = await envia(conv.id, { texto: '', anexos: [a2], voz: { anexo: a2, duracaoMs: 1500 } })
  const m2 = (await r2.json()) as { texto: string; partes: unknown[] }
  expect(m2.texto).toBe('')
  expect(m2.partes[0]).toMatchObject({ voz: { duracaoMs: 1500, transcrita: false } })

  // voz que aponta para um anexo que não é áudio é recusada
  const doc = await app.app.request(`http://localhost/api/w/${ws}/conversations/${conv.id}/attachments`, {
    method: 'POST',
    headers: {
      cookie,
      'content-type': 'application/octet-stream',
      'x-nome': 'a.txt',
      'x-tipo': 'text/plain',
    },
    body: new TextEncoder().encode('oi'),
  })
  const d = ((await doc.json()) as { id: string }).id
  expect((await envia(conv.id, { texto: '', anexos: [d], voz: { anexo: d, duracaoMs: 1000 } })).status).toBe(
    400,
  )
})

/** WAV PCM de 16 bits, mono, 16 kHz, com um décimo de segundo de silêncio. */
function wav() {
  const n = 1600
  const b = new DataView(new ArrayBuffer(44 + n * 2))
  const tag = (i: number, t: string) => {
    for (let k = 0; k < 4; k++) b.setUint8(i + k, t.charCodeAt(k))
  }
  tag(0, 'RIFF')
  b.setUint32(4, 36 + n * 2, true)
  tag(8, 'WAVE')
  tag(12, 'fmt ')
  b.setUint32(16, 16, true)
  b.setUint16(20, 1, true)
  b.setUint16(22, 1, true)
  b.setUint32(24, 16000, true)
  b.setUint32(28, 32000, true)
  b.setUint16(32, 2, true)
  b.setUint16(34, 16, true)
  tag(36, 'data')
  b.setUint32(40, n * 2, true)
  return new Uint8Array(b.buffer)
}
const voz = (metodo: string, caminho = '', corpo?: unknown) =>
  app.app.request(`http://localhost/api/w/${ws}/voice${caminho}`, {
    method: metodo,
    headers: { cookie, 'content-type': 'application/json' },
    ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
  })
const dita = (audio: Uint8Array, tipo = 'audio/wav') =>
  app.app.request(`http://localhost/api/w/${ws}/voice/transcribe`, {
    method: 'POST',
    headers: { cookie, 'content-type': tipo },
    body: audio,
  })

describe('dictation and chosen engine', () => {
  test('new OpenAI key: stored encrypted, never comes back, and dictation uses it', async () => {
    falha = false
    const r = await voz('PUT', '', {
      motor: { tipo: 'chave', provedor: 'openai', modelo: 'gpt-4o-mini-transcribe' },
      chave: 'sk-voz-de-teste-1234',
    })
    expect(r.status).toBe(200)
    const s = (await r.json()) as VoiceSituation
    expect(s).toMatchObject({
      transcreve: true,
      chaveGuardada: true,
      usando: 'OpenAI, gpt-4o-mini-transcribe',
      local: false,
    })
    expect(JSON.stringify(s)).not.toContain('sk-voz')
    const d = await dita(wav())
    expect(await d.json()).toEqual({ texto: 'Schedule the meeting for tomorrow' })
    // só áudio: um formulário de outro site não chega aqui
    expect((await dita(wav(), 'text/plain')).status).toBe(415)
  })

  test('local model: only transcribes after downloading, and reads the dictation WAV', async () => {
    const r = await voz('PUT', '', { motor: { tipo: 'local', modelo: 'parakeet-tdt-v3' } })
    expect(await r.json()).toMatchObject({ transcreve: false, usando: null, local: false })
    expect((await dita(wav())).status).toBe(409)
    expect((await voz('POST', '/local/parakeet-tdt-v3')).status).toBe(202)
    for (let i = 0; i < 100 && !vozLocal.ready('parakeet-tdt-v3'); i++) await Bun.sleep(5)
    const s = (await (await voz('GET')).json()) as VoiceSituation
    expect(s).toMatchObject({ transcreve: true, usando: 'Parakeet TDT v3, on this server', local: true })
    expect(s.locais.find((x) => x.id === 'parakeet-tdt-v3')?.situacao).toEqual({ estado: 'pronto' })
    const antes = chamadasVoz
    expect(await (await dita(wav())).json()).toEqual({ texto: 'Teo, revisa o PR da tela de conta' })
    // o modelo local não lê WebM: o ditado da tela manda WAV
    expect(await (await dita(new Uint8Array([26, 69, 223, 163]), 'audio/webm')).json()).toEqual({ texto: '' })
    expect(chamadasVoz).toBe(antes)
    expect((await voz('POST', '/local/nao-existe')).status).toBe(404)
  })

  test('voice message the screen already transcribed does not go through the engine again', async () => {
    const [seiva] = banco.agents(ws)
    const ana = banco.personByEmail('ana@voz.test')
    if (!seiva || !ana) throw new Error('sem dados')
    const conv = banco.createFastConversation(ws, ana.id, seiva)
    const antes = chamadasVoz
    const a = await sobe(conv.id)
    const r = await envia(conv.id, {
      texto: '',
      anexos: [a],
      voz: { anexo: a, duracaoMs: 3000, transcricao: 'Resuma o dia' },
    })
    const m = (await r.json()) as { texto: string; partes: unknown[] }
    expect(m.texto).toBe('Resuma o dia')
    expect(m.partes[0]).toMatchObject({ voz: { duracaoMs: 3000, transcrita: true } })
    expect(chamadasVoz).toBe(antes)
  })

  test('account that does not transcribe is refused; without an engine, goes back to automatic', async () => {
    expect(
      (await voz('PUT', '', { motor: { tipo: 'conta', contaId: 'nao-existe', modelo: 'whisper-1' } })).status,
    ).toBe(404)
    expect(
      (await voz('PUT', '', { motor: { tipo: 'chave', provedor: 'outro', modelo: 'parakeet' } })).status,
    ).toBe(400)
    const r = await voz('PUT', '', { motor: null, chave: null })
    expect(await r.json()).toMatchObject({ motor: null, chaveGuardada: false, transcreve: true })
  })
})
