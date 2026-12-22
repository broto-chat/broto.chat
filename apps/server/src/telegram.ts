import type { Banco } from '@broto/db'
import { type Aprovacao, type Aviso, type ChatTelegram, type Id, primeiroIdiomaDaTela } from '@broto/tipos'
import { hashDoToken, novoTokenPessoal } from './auth'
import type { Campos } from './falha'
import { idiomaDaPessoa, traduzNoIdioma } from './http/idioma'

type Cifra = { cifra(t: string): Promise<string>; decifra(t: string): Promise<string> }

export interface DepsTelegram {
  db: Banco
  cifra: Cifra
  chamaApi: (
    metodo: string,
    caminho: string,
    tokenPessoalDaPessoa: string,
    corpo?: unknown,
  ) => Promise<Response>
  publicUrl: string
  fetch?: typeof fetch
  pausaEntreTentativasMs?: number
}

const SEGREDO = 'telegram:bot'
const VALIDADE_CODIGO = 15 * 60_000
const LIMITE_TEXTO = 3900

interface Atualizacao {
  update_id: number
  message?: {
    chat: { id: number; type: string; title?: string; first_name?: string; username?: string }
    from?: { language_code?: string }
    text?: string
  }
  callback_query?: {
    id: string
    data?: string
    message?: { chat: { id: number; type?: string }; message_id: number }
    from?: { language_code?: string }
  }
}

export function pedacos(t: string, max = LIMITE_TEXTO): string[] {
  const r: string[] = []
  let resto = t.trim()
  while (resto.length > max) {
    let corte = resto.lastIndexOf('\n', max)
    if (corte < max / 2) corte = resto.lastIndexOf(' ', max)
    if (corte < max / 2) corte = max
    r.push(resto.slice(0, corte).trimEnd())
    resto = resto.slice(corte).trimStart()
  }
  if (resto) r.push(resto)
  return r
}

export const decideNoTelegram = (a: Pick<Aprovacao, 'irreversivel' | 'ferramenta' | 'reservada'>) =>
  !a.irreversivel &&
  !a.reservada &&
  !['cofre_pedir', 'perguntar', 'pedir_ajuda_na_tela'].includes(a.ferramenta)

export class PonteTelegram {
  private bots = new Map<Id, { token: string; usuario: string; para: AbortController }>()
  private t(pessoaId: Id | null, lingua: string | undefined, texto: string, campos?: Campos) {
    const idioma = pessoaId
      ? idiomaDaPessoa(this.d.db.pessoa(pessoaId))
      : primeiroIdiomaDaTela(lingua ? [lingua] : [])
    return traduzNoIdioma(idioma, texto, campos)
  }

  private codigos = new Map<string, { ws: Id; pessoaId: Id; agenteId: Id; ate: number }>()
  private busca: typeof fetch

  constructor(private d: DepsTelegram) {
    this.busca = d.fetch ?? fetch
  }

  private async chama<T>(
    token: string,
    metodo: string,
    params: Record<string, unknown> = {},
    sinal?: AbortSignal,
  ) {
    const r = await this.busca(`https://api.telegram.org/bot${token}/${metodo}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
      ...(sinal ? { signal: sinal } : {}),
    })
    const j = (await r.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string }
    if (!j.ok) throw new Error(j.description ?? `Telegram respondeu ${r.status}`)
    return j.result as T
  }

  estado(ws: Id) {
    const b = this.bots.get(ws)
    return b ? { usuario: b.usuario } : null
  }

  async configura(ws: Id, token: string) {
    const eu = await this.chama<{ username: string }>(token, 'getMe')
    this.d.db.guardaSegredo(ws, SEGREDO, await this.d.cifra.cifra(token))
    this.para(ws)
    this.comeca(ws, token, eu.username)
    return { usuario: eu.username }
  }

  remove(ws: Id) {
    this.para(ws)
    this.d.db.apagaSegredo(ws, SEGREDO)
    for (const c of this.d.db.chatsTelegram(ws)) this.desliga(c)
  }

  async religa() {
    for (const w of this.d.db.todosWorkspaces()) {
      const cifrado = this.d.db.segredo(w.id, SEGREDO)
      if (!cifrado || this.bots.has(w.id)) continue
      const token = await this.d.cifra.decifra(cifrado).catch(() => '')
      if (!token) continue
      const eu = await this.chama<{ username: string }>(token, 'getMe').catch(() => null)
      if (eu) this.comeca(w.id, token, eu.username)
    }
  }

  para(ws: Id) {
    this.bots.get(ws)?.para.abort()
    this.bots.delete(ws)
  }

  encerra() {
    for (const ws of [...this.bots.keys()]) this.para(ws)
  }

  codigo(ws: Id, pessoaId: Id, agenteId: Id) {
    const b = this.bots.get(ws)
    if (!b) return null
    const codigo = Buffer.from(crypto.getRandomValues(new Uint8Array(12))).toString('base64url')
    const agora = Date.now()
    for (const [k, v] of this.codigos) if (v.ate < agora) this.codigos.delete(k)
    this.codigos.set(codigo, { ws, pessoaId, agenteId, ate: agora + VALIDADE_CODIGO })
    return { link: `https://t.me/${b.usuario}?start=${codigo}`, expiraEm: agora + VALIDADE_CODIGO }
  }

  desliga(c: Pick<ChatTelegram, 'id'> & { tokenHash: string }) {
    this.d.db.apagaSessao(c.tokenHash)
    this.d.db.desligaTelegram(c.id)
  }

  private comeca(ws: Id, token: string, usuario: string) {
    const para = new AbortController()
    this.bots.set(ws, { token, usuario, para })
    void this.leEmLongPolling(ws, token, para.signal)
  }

  private async leEmLongPolling(ws: Id, token: string, sinal: AbortSignal) {
    let desde = 0
    while (!sinal.aborted) {
      try {
        const lote = await this.chama<Atualizacao[]>(
          token,
          'getUpdates',
          { offset: desde, timeout: 25, allowed_updates: ['message', 'callback_query'] },
          sinal,
        )
        for (const u of lote) {
          desde = u.update_id + 1
          await this.trata(ws, token, u).catch(() => {})
        }
      } catch {
        if (sinal.aborted) return
        await new Promise((r) => setTimeout(r, this.d.pausaEntreTentativasMs ?? 5000))
      }
    }
  }

  private envia(token: string, chatId: string | number, texto: string, extra: Record<string, unknown> = {}) {
    return this.chama(token, 'sendMessage', { chat_id: chatId, text: texto, ...extra })
  }

  async trata(ws: Id, token: string, u: Atualizacao) {
    if (u.callback_query) {
      if (u.callback_query.message?.chat.type !== 'private') return
      return this.botao(ws, token, u.callback_query)
    }
    const msg = u.message
    if (!msg?.text || msg.chat.type !== 'private') return
    const chatId = String(msg.chat.id)
    const texto = msg.text.trim()
    const inicio = /^\/start(?:@\w+)?\s+([\w-]{8,40})$/.exec(texto)
    if (inicio) return this.liga(ws, token, chatId, msg.chat, inicio[1] as string, msg.from?.language_code)
    const chat = this.d.db.chatsTelegram(ws).find((c) => c.chatId === chatId)
    if (!chat) {
      await this.envia(
        token,
        chatId,
        this.t(
          null,
          msg.from?.language_code,
          'This chat is not linked to an agent yet. In broto.chat, open Settings › Apps › Integrations › Telegram and generate the link.',
        ),
      )
      return
    }
    if (/^\/start\b/.test(texto)) {
      const ag = this.d.db.agente(chat.agenteId)
      await this.envia(
        token,
        chatId,
        this.t(chat.pessoaId, undefined, 'You are talking to {agent}. Just write.', {
          agent: ag?.nome ?? this.t(chat.pessoaId, undefined, 'the agent'),
        }),
      )
      return
    }
    const tokenPessoal = await this.d.cifra.decifra(chat.tokenCifrado).catch(() => '')
    void this.chama(token, 'sendChatAction', { chat_id: chatId, action: 'typing' }).catch(() => {})
    const r = await this.d.chamaApi(
      'POST',
      `/api/w/${ws}/conversations/${chat.conversaId}/messages`,
      tokenPessoal,
      { texto },
    )
    if (!r.ok) {
      const erro = ((await r.json().catch(() => ({}))) as { erro?: string }).erro
      await this.envia(
        token,
        chatId,
        r.status === 401
          ? this.t(
              chat.pessoaId,
              undefined,
              'This chat link was undone in broto.chat. Generate a new link to connect again.',
            )
          : this.t(chat.pessoaId, undefined, 'Could not send: {reason}', {
              reason: erro ?? this.t(chat.pessoaId, undefined, 'error {status}', { status: r.status }),
            }),
      )
    }
  }

  private async liga(
    ws: Id,
    token: string,
    chatId: string,
    chat: NonNullable<Atualizacao['message']>['chat'],
    codigo: string,
    lingua?: string,
  ) {
    const c = this.codigos.get(codigo)
    const t = (texto: string, campos?: Campos) => this.t(c?.pessoaId ?? null, lingua, texto, campos)
    this.codigos.delete(codigo)
    if (!c || c.ws !== ws || c.ate < Date.now()) {
      await this.envia(
        token,
        chatId,
        t('This link has expired or was already used. Generate another in broto.chat.'),
      )
      return
    }
    const agente = this.d.db.agente(c.agenteId)
    if (!agente || agente.arquivado) {
      await this.envia(token, chatId, t('That agent is no longer available.'))
      return
    }
    const tokenPessoal = novoTokenPessoal()
    const tokenHash = hashDoToken(tokenPessoal)
    this.d.db.criaSessao(tokenHash, c.pessoaId, 100 * 365 * 86_400_000, 'token', 'Telegram')
    const r = await this.d.chamaApi('POST', `/api/w/${ws}/agents/${agente.id}/conversation`, tokenPessoal)
    if (!r.ok) {
      this.d.db.apagaSessao(tokenHash)
      await this.envia(token, chatId, t('You cannot talk to {agent}.', { agent: agente.nome }))
      return
    }
    const conversa = (await r.json()) as { id: Id }
    for (const velho of this.d.db.chatsTelegram(ws).filter((x) => x.chatId === chatId)) this.desliga(velho)
    this.d.db.ligaTelegram({
      workspaceId: ws,
      pessoaId: c.pessoaId,
      agenteId: agente.id,
      conversaId: conversa.id,
      chatId,
      nomeChat: chat.title ?? chat.first_name ?? chat.username ?? '',
      tokenCifrado: await this.d.cifra.cifra(tokenPessoal),
      tokenHash,
    })
    await this.envia(
      token,
      chatId,
      t(
        'Done! This chat talks to {agent}. Whatever you write here goes to your conversation with {agent} in broto.chat, and the reply comes back here.',
        { agent: agente.nome },
      ),
    )
  }

  private async botao(ws: Id, token: string, q: NonNullable<Atualizacao['callback_query']>) {
    const m = /^ap:([\w-]+):([ar])$/.exec(q.data ?? '')
    const chatId = String(q.message?.chat.id ?? '')
    const chat = this.d.db.chatsTelegram(ws).find((c) => c.chatId === chatId)
    if (!m || !chat) {
      await this.chama(token, 'answerCallbackQuery', { callback_query_id: q.id }).catch(() => {})
      return
    }
    const ap = this.d.db.aprovacao(m[1] as string)
    const tokenPessoal = await this.d.cifra.decifra(chat.tokenCifrado).catch(() => '')
    let aviso = ''
    const t = (texto: string) => this.t(chat.pessoaId, undefined, texto)
    if (!ap || ap.workspaceId !== ws || ap.estado !== 'pendente')
      aviso = t('This request has already been decided.')
    else if (!decideNoTelegram(ap)) aviso = t('This request can only be decided in broto.chat.')
    else {
      const decisao = m[2] === 'a' ? 'aprovada' : 'recusada'
      const r = await this.d.chamaApi('POST', `/api/w/${ws}/approvals/${ap.id}`, tokenPessoal, {
        decisao,
        onde: 'telegram',
        metodo: 'toque',
        ...(ap.versao ? { versao: ap.versao } : {}),
      })
      if (r.ok) {
        aviso = decisao === 'aprovada' ? t('Approved.') : t('Declined.')
        if (q.message)
          await this.chama(token, 'editMessageReplyMarkup', {
            chat_id: q.message.chat.id,
            message_id: q.message.message_id,
            reply_markup: { inline_keyboard: [] },
          }).catch(() => {})
      } else aviso = ((await r.json().catch(() => ({}))) as { erro?: string }).erro ?? t('Could not decide.')
    }
    await this.chama(token, 'answerCallbackQuery', { callback_query_id: q.id, text: aviso }).catch(() => {})
    if (q.message) await this.envia(token, chatId, aviso).catch(() => {})
  }

  aviso(ws: Id, a: Aviso) {
    const b = this.bots.get(ws)
    if (!b) return
    if (a.tipo === 'mensagem') {
      const m = a.mensagem
      if (m.autorTipo !== 'agente' || m.threadId || !m.texto.trim()) return
      for (const c of this.d.db
        .chatsTelegram(ws)
        .filter((x) => x.conversaId === a.conversaId && x.agenteId === m.autorId))
        void (async () => {
          for (const p of pedacos(m.texto)) await this.envia(b.token, c.chatId, p)
        })().catch(() => {})
      return
    }
    if (a.tipo === 'aprovacao' && a.aprovacao.estado === 'pendente' && a.aprovacao.conversaId) {
      const ap = a.aprovacao
      const ag = this.d.db.agente(ap.agenteId)
      const link = `${this.d.publicUrl.replace(/\/$/, '')}/w/${ws}/c/${ap.conversaId}`
      for (const c of this.d.db.chatsTelegram(ws).filter((x) => x.conversaId === ap.conversaId)) {
        const t = (texto: string, campos?: Campos) => this.t(c.pessoaId, undefined, texto, campos)
        const texto = `${t('{agent} is asking for your ok: {title}', { agent: ag?.nome ?? t('The agent'), title: ap.titulo })}${ap.resumo ? `\n${ap.resumo}` : ''}`
        const teclado = decideNoTelegram(ap)
          ? {
              inline_keyboard: [
                [
                  { text: t('Approve'), callback_data: `ap:${ap.id}:a` },
                  { text: t('Decline'), callback_data: `ap:${ap.id}:r` },
                ],
              ],
            }
          : link.startsWith('https://')
            ? { inline_keyboard: [[{ text: t('Open in broto.chat'), url: link }]] }
            : null
        const corpo = teclado ? texto : `${texto}\n\n${t('Decide in broto.chat:')} ${link}`
        void this.envia(b.token, c.chatId, corpo, teclado ? { reply_markup: teclado } : {}).catch(() => {})
      }
    }
  }
}
