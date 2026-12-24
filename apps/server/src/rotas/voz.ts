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

export function rotas({ w, db, exige, voz: vozDoServidor, cifra, log, avisa, carregaChaves }: RouteContext) {
  const traduzModelo = (c: Parameters<typeof tr>[0], e: VoiceModelState): VoiceModelState =>
    e.estado === 'erro' ? { ...e, motivo: tr(c, e.motivo) } : e
  const voz = {
    ...vozDoServidor,
    situacaoDe: (
      c: Parameters<typeof tr>[0],
      ws: Parameters<typeof vozDoServidor.situacao>[0],
    ): VoiceSituation => {
      const s = vozDoServidor.situacao(ws)
      return {
        ...s,
        locais: s.locais.map((l) => ({ ...l, situacao: traduzModelo(c, l.situacao) })),
        ...(s.fala ? { fala: traduzModelo(c, s.fala) } : {}),
      }
    },
  }
  w.get('/voice', (c) => c.json(voz.situacaoDe(c, c.get('workspace'))))

  const esquemaMotorVoz = z.discriminatedUnion('tipo', [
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
    const antes = c.get('workspace')
    const b = await body(
      c,
      z.object({
        motor: esquemaMotorVoz.nullable(),
        chave: z.string().trim().min(1).max(2000).nullable().optional(),
      }),
    )
    const motor = b.motor
    if (motor?.tipo === 'conta') {
      const conta = ofWs(db.aiAccount(motor.contaId), antes)
      if (conta.removidaEm || conta.provedor !== 'openai')
        throw new RequestError(400, 'That account does not transcribe. Use an OpenAI or Groq account.')
    }
    if (motor?.tipo === 'chave' && motor.provedor === 'outro' && !motor.url)
      throw new RequestError(400, 'The service address is missing.')
    if (motor?.tipo === 'local' && !voz.local.disponivel)
      throw new RequestError(409, 'This server does not run local voice models.')
    if (b.chave) db.saveSecret(antes.id, 'VOZ_API_KEY', await cifra.cifra(b.chave))
    else if (b.chave === null) db.deleteSecret(antes.id, 'VOZ_API_KEY')
    if (b.chave !== undefined) await carregaChaves(antes.id)
    const ws = db.updateWorkspace(antes.id, { ajustes: { voz: motor } }) ?? antes
    db.register({
      workspaceId: antes.id,
      tipo: 'voz.motor',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: motor
        ? `Chose the voice engine: ${voz.motorDoWs(ws)?.descricao ?? motor.tipo}`
        : 'Set the voice back to automatic',
      dados: {
        tipo: motor?.tipo ?? 'automatico',
        chave: b.chave === undefined ? 'mantida' : b.chave ? 'trocada' : 'apagada',
      },
    })
    avisa(antes.id, { tipo: 'workspace' })
    return c.json(voz.situacaoDe(c, ws))
  })

  w.post('/voice/transcribe', async (c) => {
    const ws = c.get('workspace')
    const tipo = (c.req.header('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? ''
    if (!tipo.startsWith('audio/')) throw new RequestError(415, 'Send the audio as audio/wav.')
    const m = voz.motorDoWs(ws)
    if (!m)
      throw new RequestError(
        409,
        'Nothing transcribes voice in this space. Pick an engine in Settings › AI and usage › Voice.',
      )
    if (m.tipo === 'local' && !voz.local.pronto(m.modelo))
      throw new RequestError(409, 'The voice model is still downloading. Try again shortly.')
    const audio = new Uint8Array(await c.req.arrayBuffer())
    if (!audio.length) throw new RequestError(400, 'The audio was empty.')
    try {
      return c.json({ texto: (await voz.transcreve(ws, audio, tipo)) ?? '' })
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

  const modeloDoPedido = (nome: string) => {
    if (nome === voz.local.modeloFala) return voz.local.modeloFala
    const id = LOCAL_VOICE_MODELS.find((x) => x.id === nome)?.id
    if (!id) throw new RequestError(404, 'Unknown voice model.')
    return id
  }

  w.post('/voice/local/:modelo', (c) => {
    exige(c, 'chaves.ia')
    const id = modeloDoPedido(c.req.param('modelo'))
    try {
      voz.local.baixa(id)
    } catch (e) {
      throw RequestError.from(409, e)
    }
    return c.json(voz.situacaoDe(c, c.get('workspace')), 202)
  })

  w.delete('/voice/local/:modelo', async (c) => {
    exige(c, 'chaves.ia')
    const ws = c.get('workspace')
    const id = modeloDoPedido(c.req.param('modelo'))
    const emUso = db
      .allWorkspaces()
      .filter((x) => x.id !== ws.id && x.ajustes.voz?.tipo === 'local' && x.ajustes.voz.modelo === id)
    if (emUso.length) throw new RequestError(409, 'Another space on this server uses this model.')
    await voz.local.apaga(id).catch((e) => {
      throw RequestError.from(409, e)
    })
    return c.json(voz.situacaoDe(c, ws))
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
    const texto = textoParaFalar(b.texto).slice(0, SPEECH_CHARACTERS_LIMIT)
    if (!texto) throw new RequestError(400, 'There is no text to speak.')
    if (!voz.local.pronto(voz.local.modeloFala))
      throw new RequestError(
        409,
        'The spoken voice has not been downloaded yet. Download it in Settings › AI and usage › Voice.',
      )
    const audio = await voz.local
      .fala(texto, { voz: b.voz, velocidade: b.velocidade, lingua: b.lingua, passos: b.rapido ? 5 : 8 })
      .catch((e) => {
        throw new RequestError(502, 'The voice failed: {reason}', { reason: e as Error })
      })
    return new Response(escreveWav(audio.amostras, audio.taxa), {
      headers: { 'content-type': 'audio/wav', 'cache-control': 'no-store' },
    })
  })
}
