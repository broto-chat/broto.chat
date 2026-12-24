import {
  LOCAL_VOICE_MODELS,
  SPEECH_CHARACTERS_LIMIT,
  SPEECH_VOICES,
  type VoiceModelState,
  type VoiceSituation,
} from '@broto/types'
import { z } from 'zod'
import type { RouteContext } from '../http/context'
import { tr } from '../http/language'
import { body, ofWs, RequestError } from '../http/request'
import { textoParaFalar } from '../textoFalado'
import { escreveWav } from '../wav'

export function voiceRoutes({
  w,
  db,
  exige,
  voz: serverVoice,
  cifra,
  log,
  avisa,
  carregaChaves,
}: RouteContext) {
  const translateModel = (c: Parameters<typeof tr>[0], e: VoiceModelState): VoiceModelState =>
    e.estado === 'erro' ? { ...e, motivo: tr(c, e.motivo) } : e
  const voice = {
    ...serverVoice,
    situacaoDe: (
      c: Parameters<typeof tr>[0],
      ws: Parameters<typeof serverVoice.situacao>[0],
    ): VoiceSituation => {
      const s = serverVoice.situacao(ws)
      return {
        ...s,
        locais: s.locais.map((l) => ({ ...l, situacao: translateModel(c, l.situacao) })),
        ...(s.fala ? { fala: translateModel(c, s.fala) } : {}),
      }
    },
  }
  w.get('/voice', (c) => c.json(voice.situacaoDe(c, c.get('workspace'))))

  const voiceEngineSchema = z.discriminatedUnion('tipo', [
    z.object({ tipo: z.literal('local'), modelo: z.enum(['parakeet-tdt-v3', 'whisper-small']) }),
    z.object({
      tipo: z.literal('conta'),
      contaId: z.string().min(1).max(80),
      modelo: z.string().trim().min(1).max(120),
    }),
    z.object({
      tipo: z.literal('chave'),
      provedor: z.enum(['openai', 'groq', 'outro']),
      url: z
        .url({ protocol: /^https?$/ })
        .max(500)
        .optional(),
      modelo: z.string().trim().min(1).max(120),
    }),
  ])

  w.put('/voice', async (c) => {
    exige(c, 'chaves.ia')
    const before = c.get('workspace')
    const b = await body(
      c,
      z.object({
        motor: voiceEngineSchema.nullable(),
        chave: z.string().trim().min(1).max(2000).nullable().optional(),
      }),
    )
    const engine = b.motor
    if (engine?.tipo === 'conta') {
      const account = ofWs(db.aiAccount(engine.contaId), before)
      if (account.removidaEm || account.provedor !== 'openai')
        throw new RequestError(400, 'That account does not transcribe. Use an OpenAI or Groq account.')
    }
    if (engine?.tipo === 'chave' && engine.provedor === 'outro' && !engine.url)
      throw new RequestError(400, 'The service address is missing.')
    if (engine?.tipo === 'local' && !voice.local.disponivel)
      throw new RequestError(409, 'This server does not run local voice models.')
    if (b.chave) db.saveSecret(before.id, 'VOZ_API_KEY', await cifra.cifra(b.chave))
    else if (b.chave === null) db.deleteSecret(before.id, 'VOZ_API_KEY')
    if (b.chave !== undefined) await carregaChaves(before.id)
    const ws = db.updateWorkspace(before.id, { ajustes: { voz: engine } }) ?? before
    db.register({
      workspaceId: before.id,
      tipo: 'voz.motor',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: engine
        ? `Chose the voice engine: ${voice.motorDoWs(ws)?.descricao ?? engine.tipo}`
        : 'Set the voice back to automatic',
      dados: {
        tipo: engine?.tipo ?? 'automatico',
        chave: b.chave === undefined ? 'mantida' : b.chave ? 'trocada' : 'apagada',
      },
    })
    avisa(before.id, { tipo: 'workspace' })
    return c.json(voice.situacaoDe(c, ws))
  })

  w.post('/voice/transcribe', async (c) => {
    const ws = c.get('workspace')
    const type = (c.req.header('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? ''
    if (!type.startsWith('audio/')) throw new RequestError(415, 'Send the audio as audio/wav.')
    const m = voice.motorDoWs(ws)
    if (!m)
      throw new RequestError(
        409,
        'Nothing transcribes voice in this space. Pick an engine in Settings › AI and usage › Voice.',
      )
    if (m.tipo === 'local' && !voice.local.pronto(m.modelo))
      throw new RequestError(409, 'The voice model is still downloading. Try again shortly.')
    const audio = new Uint8Array(await c.req.arrayBuffer())
    if (!audio.length) throw new RequestError(400, 'The audio was empty.')
    try {
      return c.json({ texto: (await voice.transcreve(ws, audio, type)) ?? '' })
    } catch (e) {
      log.warn('ditado falhou', { erro: String(e) })
      throw new RequestError(502, 'The voice engine did not respond. Try again.')
    }
  })

  w.get('/voice/dictionary', (c) => c.json(db.voiceDictionary(c.get('workspace').id)))
  w.post('/voice/dictionary', async (c) => {
    const b = await body(c, z.object({ termo: z.string().trim().min(1).max(80) }))
    db.putInDictionary(c.get('workspace').id, b.termo)
    return c.json(db.voiceDictionary(c.get('workspace').id))
  })
  w.delete('/voice/dictionary/:termo', (c) => {
    exige(c, 'workspace.ajustes')
    db.takeFromDictionary(c.get('workspace').id, decodeURIComponent(c.req.param('termo')))
    return c.json(db.voiceDictionary(c.get('workspace').id))
  })

  const requestModel = (name: string) => {
    if (name === voice.local.modeloFala) return voice.local.modeloFala
    const id = LOCAL_VOICE_MODELS.find((x) => x.id === name)?.id
    if (!id) throw new RequestError(404, 'Unknown voice model.')
    return id
  }

  w.post('/voice/local/:modelo', (c) => {
    exige(c, 'chaves.ia')
    const id = requestModel(c.req.param('modelo'))
    try {
      voice.local.baixa(id)
    } catch (e) {
      throw RequestError.from(409, e)
    }
    return c.json(voice.situacaoDe(c, c.get('workspace')), 202)
  })

  w.delete('/voice/local/:modelo', async (c) => {
    exige(c, 'chaves.ia')
    const ws = c.get('workspace')
    const id = requestModel(c.req.param('modelo'))
    const inUsage = db
      .allWorkspaces()
      .filter((x) => x.id !== ws.id && x.ajustes.voz?.tipo === 'local' && x.ajustes.voz.modelo === id)
    if (inUsage.length) throw new RequestError(409, 'Another space on this server uses this model.')
    await voice.local.apaga(id).catch((e) => {
      throw RequestError.from(409, e)
    })
    return c.json(voice.situacaoDe(c, ws))
  })

  w.post('/voice/speech', async (c) => {
    const b = await body(
      c,
      z.object({
        texto: z.string().max(SPEECH_CHARACTERS_LIMIT * 4),
        voz: z
          .number()
          .int()
          .min(0)
          .max(SPEECH_VOICES - 1)
          .default(0),
        velocidade: z.number().min(0.5).max(2).default(1),
        lingua: z
          .string()
          .regex(/^[a-z]{2}$/)
          .default('pt'),
        rapido: z.boolean().default(false),
      }),
    )
    const text = textoParaFalar(b.texto).slice(0, SPEECH_CHARACTERS_LIMIT)
    if (!text) throw new RequestError(400, 'There is no text to speak.')
    if (!voice.local.pronto(voice.local.modeloFala))
      throw new RequestError(
        409,
        'The spoken voice has not been downloaded yet. Download it in Settings › AI and usage › Voice.',
      )
    const audio = await voice.local
      .fala(text, { voz: b.voz, velocidade: b.velocidade, lingua: b.lingua, passos: b.rapido ? 5 : 8 })
      .catch((e) => {
        throw new RequestError(502, 'The voice failed: {reason}', { reason: e as Error })
      })
    return new Response(escreveWav(audio.amostras, audio.taxa), {
      headers: { 'content-type': 'audio/wav', 'cache-control': 'no-store' },
    })
  })
}
