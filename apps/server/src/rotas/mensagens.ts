import { readFile } from 'node:fs/promises'
import { caminhoDoAnexo, linhaDeAnexos } from '@broto/motor'
import {
  type Agente,
  type Conversa,
  type Id,
  type MensagemAgendada,
  marcadosNoTexto,
  quemRespondeSemMarca,
} from '@broto/tipos'
import { z } from 'zod'
import type { Campos } from '../falha'
import type { Contexto } from '../http/contexto'
import { idiomaDaPessoa, traduzNoIdioma } from '../http/idioma'
import { type ComQuem, corpo, ErroPedido, type Vars } from '../http/pedido'

export function rotas({
  w,
  cfg,
  db,
  log,
  avisa,
  motor,
  voz: vozDoWs,
  relogios,
  travaDeDisco,
  exigeNoCanal,
  exigeFalar,
  conversaVisivel,
}: Contexto) {
  const enviaMensagem = async (
    c: ComQuem,
    conv: Conversa,
    b: {
      texto: string
      threadId: string | null
      onde?: 'conversa' | 'notch' | undefined
      anexos: string[]
      voz?: { anexo: string; duracaoMs: number; transcricao?: string | undefined } | undefined
      aoGravar?: ((mensagemId: Id) => void) | undefined
    },
  ) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const anexos = [...new Set(b.anexos)].map((id) => {
      const a = db.anexo(id)
      if (!a || a.conversaId !== conv.id || a.pessoaId !== p.id || a.mensagemId)
        throw new ErroPedido(400, 'Attachment invalid or already sent.')
      return a
    })
    if (!b.texto && !anexos.length) throw new ErroPedido(400, 'Write something or attach a file.')
    if (b.threadId && db.mensagem(b.threadId)?.conversaId !== conv.id)
      throw new ErroPedido(400, 'Thread from another conversation.')
    if (conv.arquivada) throw new ErroPedido(409, 'This channel is archived. Unarchive it to write.')
    exigeNoCanal(c, conv, 'enviar')
    let texto = b.texto
    let voz: { anexo: Id; duracaoMs: number; transcrita: boolean } | null = null
    if (b.voz) {
      const audio = anexos.find((a) => a.id === b.voz?.anexo)
      if (!audio?.mime.startsWith('audio/'))
        throw new ErroPedido(400, 'The voice message audio was not received.')
      let dito: string | null = b.voz.transcricao?.trim() || null
      if (!dito) {
        const dados = await readFile(caminhoDoAnexo(cfg.DATA_DIR, ws.id, audio.id)).catch(() => null)
        if (dados)
          dito = await vozDoWs.transcreve(ws, new Uint8Array(dados), audio.mime).catch((e) => {
            log.warn('transcription failed', { erro: String(e) })
            return null
          })
      }
      if (dito) texto = texto ? `${texto}\n\n${dito}` : dito
      voz = { anexo: audio.id, duracaoMs: b.voz.duracaoMs, transcrita: Boolean(dito) }
    }
    const chamados = [...texto.matchAll(/@([\p{L}\d_-]+)/gu)]
      .map(([, n]) => (n ? db.agentePorNome(ws.id, n) : null))
      .filter((a): a is Agente => !!a && !a.arquivado)
    if (chamados.length) exigeNoCanal(c, conv, 'chamar')
    if (conv.tipo === 'direta' && conv.agenteId) {
      const a = db.agente(conv.agenteId)
      if (a) exigeFalar(c, a)
    }
    for (const a of chamados) exigeFalar(c, a)
    const m = db.criaMensagem({
      conversaId: conv.id,
      threadId: b.threadId,
      autorTipo: 'pessoa',
      autorId: p.id,
      texto,
      ...(anexos.length
        ? {
            partes: anexos.map((a) => ({
              tipo: 'anexo' as const,
              id: a.id,
              nome: a.nome,
              mime: a.mime,
              tamanho: a.tamanho,
              ...(voz?.anexo === a.id
                ? { voz: { duracaoMs: voz.duracaoMs, transcrita: voz.transcrita } }
                : {}),
            })),
          }
        : {}),
    })
    if (anexos.length)
      db.usaAnexos(
        anexos.map((a) => a.id),
        m.id,
      )
    b.aoGravar?.(m.id)
    db.marcaLida(conv.id, p.id)
    avisa(ws.id, { tipo: 'mensagem', conversaId: conv.id, mensagem: m })
    if (b.onde === 'notch')
      db.registra({
        workspaceId: ws.id,
        tipo: 'conversa.mensagem_do_notch',
        atorTipo: 'pessoa',
        atorId: p.id,
        resumo: 'Wrote from the notch',
        dados: { conversaId: conv.id, mensagemId: m.id, onde: 'notch' },
      })

    let pedido = [texto, linhaDeAnexos(m.partes)].filter(Boolean).join('\n\n')
    const barra = texto.match(/^\/([a-z0-9-]+)\b\s*([\s\S]*)$/)
    if (barra) {
      const h = db.habilidadePorNome(ws.id, barra[1] ?? '')
      if (h) {
        db.usaHabilidade(h.id)
        pedido = `Siga a habilidade /${h.nome} (${h.titulo}):\n${h.instrucao}${barra[2] ? `\n\nDetalhes: ${barra[2]}` : ''}`
      }
    }

    const alvos = new Map<Id, Agente>()
    if (conv.tipo === 'direta' && conv.agenteId) {
      const a = db.agente(conv.agenteId)
      if (a && !a.arquivado) alvos.set(a.id, a)
    }
    for (const [, n] of texto.matchAll(/@([\p{L}\d_-]+)/gu)) {
      const a = n ? db.agentePorNome(ws.id, n) : null
      if (a) {
        alvos.set(a.id, a)
        db.adicionaParticipante(conv.id, { tipo: 'agente', id: a.id })
      }
    }
    if (conv.tipo === 'canal') {
      const modos = conv.respostas ?? {}
      const doCanal = db
        .participantes(conv.id)
        .filter((x) => x.tipo === 'agente')
        .map((x) => db.agente(x.id))
        .filter((a): a is Agente => !!a && !a.arquivado && a.workspaceId === ws.id && modos[a.id] !== 'nunca')
      for (const id of marcadosNoTexto(texto, doCanal)) {
        const a = doCanal.find((x) => x.id === id)
        if (a) alvos.set(a.id, a)
      }
      const chamouAlguem = alvos.size > 0
      for (const [id, modo] of Object.entries(modos)) {
        if (modo === 'nunca') alvos.delete(id)
        else if (modo === 'sempre' && !chamouAlguem && !alvos.has(id)) {
          const a = db.agente(id)
          if (a && !a.arquivado && a.workspaceId === ws.id) alvos.set(a.id, a)
        }
      }
      if (!alvos.size) {
        const quem = quemRespondeSemMarca({
          agora: Date.now(),
          agentesDoCanal: doCanal.map((a) => a.id),
          thread: b.threadId
            ? db.mensagens(conv.id, { threadId: b.threadId }).filter((x) => x.id !== m.id)
            : [],
          canal: db.mensagens(conv.id, { limite: 40 }).filter((x) => x.id !== m.id),
        })
        const a = quem ? doCanal.find((x) => x.id === quem) : null
        if (a) alvos.set(a.id, a)
      }
    }
    for (const a of alvos.values()) {
      motor.recebe({
        workspaceId: ws.id,
        agenteId: a.id,
        tipo: 'mensagem',
        chave: `mensagem:${m.id}:${a.id}`,
        conversaId: conv.id,
        threadId: b.threadId,
        pessoaId: p.id,
        texto: pedido,
        titulo: (texto || 'Voice message').slice(0, 80),
      })
    }
    return m
  }

  w.post('/conversas/:id/mensagens', async (c) => {
    const conv = conversaVisivel(c, c.req.param('id'))
    const b = await corpo(
      c,
      z.object({
        texto: z.string().trim().max(20_000).default(''),
        threadId: z.string().nullable().default(null),
        onde: z.enum(['conversa', 'notch']).optional(),
        anexos: z.array(z.string().min(1).max(40)).max(10).default([]),
        voz: z
          .object({
            anexo: z.string().min(1).max(40),
            duracaoMs: z.number().int().min(0).max(900_000),
            transcricao: z.string().trim().max(20_000).optional(),
          })
          .optional(),
      }),
    )
    return c.json(await enviaMensagem(c, conv, b), 201)
  })

  const MAX_AGENDADAS = 100
  const comConversa = (a: MensagemAgendada) => {
    const conv = db.conversa(a.conversaId)
    const agente = conv?.agenteId ? db.agente(conv.agenteId) : null
    return {
      ...a,
      onde: !conv
        ? 'conversa apagada'
        : conv.tipo === 'canal'
          ? `#${conv.nome}`
          : agente
            ? agente.nome
            : conv.nome,
    }
  }

  w.post('/conversas/:id/agendadas', async (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const conv = conversaVisivel(c, c.req.param('id'))
    const b = await corpo(
      c,
      z.object({
        texto: z.string().trim().min(1).max(20_000),
        threadId: z.string().nullable().default(null),
        quando: z.number().int(),
      }),
    )
    const agora = Date.now()
    if (b.quando < agora + 60_000) throw new ErroPedido(400, 'Pick a time at least 1 minute from now.')
    if (b.quando > agora + 365 * 86_400_000) throw new ErroPedido(400, 'The time is more than a year away.')
    if (b.threadId && db.mensagem(b.threadId)?.conversaId !== conv.id)
      throw new ErroPedido(400, 'Thread from another conversation.')
    if (conv.arquivada) throw new ErroPedido(409, 'This channel is archived. Unarchive it to write.')
    exigeNoCanal(c, conv, 'enviar')
    if (db.agendadasDa(ws.id, p.id).filter((x) => x.estado === 'agendada').length >= MAX_AGENDADAS)
      throw new ErroPedido(409, 'You already have {max} scheduled messages. Cancel one first.', {
        max: MAX_AGENDADAS,
      })
    const a = db.criaAgendada({
      workspaceId: ws.id,
      conversaId: conv.id,
      threadId: b.threadId,
      pessoaId: p.id,
      texto: b.texto,
      quando: b.quando,
    })
    avisa(ws.id, { tipo: 'agendada', agendada: a })
    return c.json(comConversa(a), 201)
  })

  w.get('/agendadas', (c) =>
    c.json(db.agendadasDa(c.get('workspace').id, c.get('pessoa').id).map(comConversa)),
  )

  w.delete('/agendadas/:id', (c) => {
    const ws = c.get('workspace')
    const a = db.agendada(c.req.param('id'))
    if (!a || a.workspaceId !== ws.id || a.pessoaId !== c.get('pessoa').id)
      throw new ErroPedido(404, 'Scheduled message not found.')
    if (
      !db.mudaAgendada(a.id, 'agendada', { estado: 'cancelada' }) &&
      !db.mudaAgendada(a.id, 'falhou', { estado: 'cancelada' })
    )
      throw new ErroPedido(409, 'That message has already been sent or canceled.')
    const nova = db.agendada(a.id) as MensagemAgendada
    avisa(ws.id, { tipo: 'agendada', agendada: nova })
    return c.json(comConversa(nova))
  })

  w.post('/agendadas/:id/tentar-de-novo', (c) => {
    const ws = c.get('workspace')
    const a = db.agendada(c.req.param('id'))
    if (!a || a.workspaceId !== ws.id || a.pessoaId !== c.get('pessoa').id)
      throw new ErroPedido(404, 'Scheduled message not found.')
    if (!db.mudaAgendada(a.id, 'falhou', { estado: 'agendada', motivo: null, quando: Date.now() + 60_000 }))
      throw new ErroPedido(409, 'Only a message that was not sent can be retried.')
    const nova = db.agendada(a.id) as MensagemAgendada
    avisa(ws.id, { tipo: 'agendada', agendada: nova })
    return c.json(comConversa(nova))
  })

  const enviaAgendadas = async () => {
    if (travaDeDisco.travado) return
    for (const a of db.agendadasVencidas(Date.now())) {
      if (!db.mudaAgendada(a.id, 'agendada', { estado: 'enviada', enviadaEm: Date.now() })) continue
      const falha = (chave: string, parametros?: Campos) => {
        const motivo = traduzNoIdioma(idiomaDaPessoa(db.pessoa(a.pessoaId)), chave, parametros)
        if (!db.agendada(a.id)?.mensagemId)
          db.mudaAgendada(a.id, 'enviada', { estado: 'falhou', motivo: motivo.slice(0, 300) })
        const atual = db.agendada(a.id)
        if (atual) avisa(a.workspaceId, { tipo: 'agendada', agendada: atual })
      }
      const ws = db.workspace(a.workspaceId)
      const pessoa = db.pessoa(a.pessoaId)
      const cargo = ws && pessoa ? db.cargo(ws.id, pessoa.id) : null
      if (!ws || !pessoa || !cargo) {
        falha('You are no longer in this workspace.')
        continue
      }
      const quem: ComQuem = {
        get: ((k: keyof Vars) => ({ workspace: ws, pessoa, cargo })[k]) as ComQuem['get'],
      }
      try {
        const conv = conversaVisivel(quem, a.conversaId)
        if (conv.arquivada) throw new ErroPedido(409, 'The channel was archived.')
        await enviaMensagem(quem, conv, {
          texto: a.texto,
          threadId: a.threadId,
          anexos: [],
          aoGravar: (mensagemId) => db.mudaAgendada(a.id, 'enviada', { mensagemId }),
        })
        const atual = db.agendada(a.id)
        if (atual) avisa(ws.id, { tipo: 'agendada', agendada: atual })
      } catch (erro) {
        if (erro instanceof ErroPedido) falha(erro.chave, erro.parametros)
        else falha('Could not send.')
      }
    }
  }
  relogios.aCada(() => void enviaAgendadas(), 20_000)

  return { enviaAgendadas }
}
