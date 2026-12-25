import type { Db } from '@broto/db'
import { type Approval, type ChatTelegram, type Id, type Notice, screenFirstLanguage } from '@broto/types'
import { hashOfToken, newPersonalToken } from './auth'
import type { Fields } from './failure'
import { personLanguage, translateInLanguage } from './http/language'

type Cipher = { cifra(t: string): Promise<string>; decifra(t: string): Promise<string> }

export interface DepsTelegram {
  db: Db
  cifra: Cipher
  chamaApi: (method: string, path: string, personPersonalToken: string, body?: unknown) => Promise<Response>
  publicUrl: string
  fetch?: typeof fetch
  pausaEntreTentativasMs?: number
}

const SECRET = 'telegram:bot'
const CODE_VALIDITY = 15 * 60_000
const TEXT_LIMIT = 3900

interface Update {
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

export function pieces(t: string, max = TEXT_LIMIT): string[] {
  const r: string[] = []
  let rest = t.trim()
  while (rest.length > max) {
    let cut = rest.lastIndexOf('\n', max)
    if (cut < max / 2) cut = rest.lastIndexOf(' ', max)
    if (cut < max / 2) cut = max
    r.push(rest.slice(0, cut).trimEnd())
    rest = rest.slice(cut).trimStart()
  }
  if (rest) r.push(rest)
  return r
}

export const telegramDecide = (a: Pick<Approval, 'irreversivel' | 'ferramenta' | 'reservada'>) =>
  !a.irreversivel &&
  !a.reservada &&
  !['cofre_pedir', 'perguntar', 'pedir_ajuda_na_tela'].includes(a.ferramenta)

export class TelegramBridge {
  private bots = new Map<Id, { token: string; usuario: string; para: AbortController }>()
  private t(personId: Id | null, lingua: string | undefined, text: string, fields?: Fields) {
    const language = personId
      ? personLanguage(this.d.db.person(personId))
      : screenFirstLanguage(lingua ? [lingua] : [])
    return translateInLanguage(language, text, fields)
  }

  private codigos = new Map<string, { ws: Id; pessoaId: Id; agenteId: Id; ate: number }>()
  private busca: typeof fetch

  constructor(private d: DepsTelegram) {
    this.busca = d.fetch ?? fetch
  }

  private async call<T>(
    token: string,
    method: string,
    params: Record<string, unknown> = {},
    signal?: AbortSignal,
  ) {
    const r = await this.busca(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
      ...(signal ? { signal: signal } : {}),
    })
    const j = (await r.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string }
    if (!j.ok) throw new Error(j.description ?? `Telegram respondeu ${r.status}`)
    return j.result as T
  }

  state(ws: Id) {
    const b = this.bots.get(ws)
    return b ? { usuario: b.usuario } : null
  }

  async configure(ws: Id, token: string) {
    const eu = await this.call<{ username: string }>(token, 'getMe')
    this.d.db.saveSecret(ws, SECRET, await this.d.cifra.cifra(token))
    this.target(ws)
    this.start(ws, token, eu.username)
    return { usuario: eu.username }
  }

  remove(ws: Id) {
    this.target(ws)
    this.d.db.deleteSecret(ws, SECRET)
    for (const c of this.d.db.telegramChats(ws)) this.disable(c)
  }

  async reconnect() {
    for (const w of this.d.db.allWorkspaces()) {
      const encrypted = this.d.db.secret(w.id, SECRET)
      if (!encrypted || this.bots.has(w.id)) continue
      const token = await this.d.cifra.decifra(encrypted).catch(() => '')
      if (!token) continue
      const eu = await this.call<{ username: string }>(token, 'getMe').catch(() => null)
      if (eu) this.start(w.id, token, eu.username)
    }
  }

  target(ws: Id) {
    this.bots.get(ws)?.para.abort()
    this.bots.delete(ws)
  }

  encerra() {
    for (const ws of [...this.bots.keys()]) this.target(ws)
  }

  code(ws: Id, personId: Id, agentId: Id) {
    const b = this.bots.get(ws)
    if (!b) return null
    const code = Buffer.from(crypto.getRandomValues(new Uint8Array(12))).toString('base64url')
    const now = Date.now()
    for (const [k, v] of this.codigos) if (v.ate < now) this.codigos.delete(k)
    this.codigos.set(code, { ws, pessoaId: personId, agenteId: agentId, ate: now + CODE_VALIDITY })
    return { link: `https://t.me/${b.usuario}?start=${code}`, expiraEm: now + CODE_VALIDITY }
  }

  disable(c: Pick<ChatTelegram, 'id'> & { tokenHash: string }) {
    this.d.db.deleteSession(c.tokenHash)
    this.d.db.disableTelegram(c.id)
  }

  private start(ws: Id, token: string, user: string) {
    const target = new AbortController()
    this.bots.set(ws, { token, usuario: user, para: target })
    void this.readInLongPolling(ws, token, target.signal)
  }

  private async readInLongPolling(ws: Id, token: string, signal: AbortSignal) {
    let since = 0
    while (!signal.aborted) {
      try {
        const batch = await this.call<Update[]>(
          token,
          'getUpdates',
          { offset: since, timeout: 25, allowed_updates: ['message', 'callback_query'] },
          signal,
        )
        for (const u of batch) {
          since = u.update_id + 1
          await this.handle(ws, token, u).catch(() => {})
        }
      } catch {
        if (signal.aborted) return
        await new Promise((r) => setTimeout(r, this.d.pausaEntreTentativasMs ?? 5000))
      }
    }
  }

  private send(token: string, chatId: string | number, text: string, extra: Record<string, unknown> = {}) {
    return this.call(token, 'sendMessage', { chat_id: chatId, text: text, ...extra })
  }

  async handle(ws: Id, token: string, u: Update) {
    if (u.callback_query) {
      if (u.callback_query.message?.chat.type !== 'private') return
      return this.button(ws, token, u.callback_query)
    }
    const msg = u.message
    if (!msg?.text || msg.chat.type !== 'private') return
    const chatId = String(msg.chat.id)
    const text = msg.text.trim()
    const start = /^\/start(?:@\w+)?\s+([\w-]{8,40})$/.exec(text)
    if (start) return this.enable(ws, token, chatId, msg.chat, start[1] as string, msg.from?.language_code)
    const chat = this.d.db.telegramChats(ws).find((c) => c.chatId === chatId)
    if (!chat) {
      await this.send(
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
    if (/^\/start\b/.test(text)) {
      const agentEntry = this.d.db.agent(chat.agenteId)
      await this.send(
        token,
        chatId,
        this.t(chat.pessoaId, undefined, 'You are talking to {agent}. Just write.', {
          agent: agentEntry?.nome ?? this.t(chat.pessoaId, undefined, 'the agent'),
        }),
      )
      return
    }
    const personalToken = await this.d.cifra.decifra(chat.tokenCifrado).catch(() => '')
    void this.call(token, 'sendChatAction', { chat_id: chatId, action: 'typing' }).catch(() => {})
    const r = await this.d.chamaApi(
      'POST',
      `/api/w/${ws}/conversations/${chat.conversaId}/messages`,
      personalToken,
      { texto: text },
    )
    if (!r.ok) {
      const error = ((await r.json().catch(() => ({}))) as { erro?: string }).erro
      await this.send(
        token,
        chatId,
        r.status === 401
          ? this.t(
              chat.pessoaId,
              undefined,
              'This chat link was undone in broto.chat. Generate a new link to connect again.',
            )
          : this.t(chat.pessoaId, undefined, 'Could not send: {reason}', {
              reason: error ?? this.t(chat.pessoaId, undefined, 'error {status}', { status: r.status }),
            }),
      )
    }
  }

  private async enable(
    ws: Id,
    token: string,
    chatId: string,
    chat: NonNullable<Update['message']>['chat'],
    code: string,
    lingua?: string,
  ) {
    const c = this.codigos.get(code)
    const t = (text: string, fields?: Fields) => this.t(c?.pessoaId ?? null, lingua, text, fields)
    this.codigos.delete(code)
    if (!c || c.ws !== ws || c.ate < Date.now()) {
      await this.send(
        token,
        chatId,
        t('This link has expired or was already used. Generate another in broto.chat.'),
      )
      return
    }
    const agent = this.d.db.agent(c.agenteId)
    if (!agent || agent.arquivado) {
      await this.send(token, chatId, t('That agent is no longer available.'))
      return
    }
    const personalToken = newPersonalToken()
    const tokenHash = hashOfToken(personalToken)
    this.d.db.createSession(tokenHash, c.pessoaId, 100 * 365 * 86_400_000, 'token', 'Telegram')
    const r = await this.d.chamaApi('POST', `/api/w/${ws}/agents/${agent.id}/conversation`, personalToken)
    if (!r.ok) {
      this.d.db.deleteSession(tokenHash)
      await this.send(token, chatId, t('You cannot talk to {agent}.', { agent: agent.nome }))
      return
    }
    const conversation = (await r.json()) as { id: Id }
    for (const old of this.d.db.telegramChats(ws).filter((x) => x.chatId === chatId)) this.disable(old)
    this.d.db.enableTelegram({
      workspaceId: ws,
      pessoaId: c.pessoaId,
      agenteId: agent.id,
      conversaId: conversation.id,
      chatId,
      nomeChat: chat.title ?? chat.first_name ?? chat.username ?? '',
      tokenCifrado: await this.d.cifra.cifra(personalToken),
      tokenHash,
    })
    await this.send(
      token,
      chatId,
      t(
        'Done! This chat talks to {agent}. Whatever you write here goes to your conversation with {agent} in broto.chat, and the reply comes back here.',
        { agent: agent.nome },
      ),
    )
  }

  private async button(ws: Id, token: string, q: NonNullable<Update['callback_query']>) {
    const m = /^ap:([\w-]+):([ar])$/.exec(q.data ?? '')
    const chatId = String(q.message?.chat.id ?? '')
    const chat = this.d.db.telegramChats(ws).find((c) => c.chatId === chatId)
    if (!m || !chat) {
      await this.call(token, 'answerCallbackQuery', { callback_query_id: q.id }).catch(() => {})
      return
    }
    const approval = this.d.db.approval(m[1] as string)
    const personalToken = await this.d.cifra.decifra(chat.tokenCifrado).catch(() => '')
    let notice = ''
    const t = (text: string) => this.t(chat.pessoaId, undefined, text)
    if (!approval || approval.workspaceId !== ws || approval.estado !== 'pending')
      notice = t('This request has already been decided.')
    else if (!telegramDecide(approval)) notice = t('This request can only be decided in broto.chat.')
    else {
      const decision = m[2] === 'a' ? 'approved' : 'declined'
      const r = await this.d.chamaApi('POST', `/api/w/${ws}/approvals/${approval.id}`, personalToken, {
        decisao: decision,
        onde: 'telegram',
        metodo: 'tap',
        ...(approval.versao ? { versao: approval.versao } : {}),
      })
      if (r.ok) {
        notice = decision === 'approved' ? t('Approved.') : t('Declined.')
        if (q.message)
          await this.call(token, 'editMessageReplyMarkup', {
            chat_id: q.message.chat.id,
            message_id: q.message.message_id,
            reply_markup: { inline_keyboard: [] },
          }).catch(() => {})
      } else notice = ((await r.json().catch(() => ({}))) as { erro?: string }).erro ?? t('Could not decide.')
    }
    await this.call(token, 'answerCallbackQuery', { callback_query_id: q.id, text: notice }).catch(() => {})
    if (q.message) await this.send(token, chatId, notice).catch(() => {})
  }

  notice(ws: Id, a: Notice) {
    const b = this.bots.get(ws)
    if (!b) return
    if (a.tipo === 'mensagem') {
      const m = a.mensagem
      if (m.autorTipo !== 'agent' || m.threadId || !m.texto.trim()) return
      for (const c of this.d.db
        .telegramChats(ws)
        .filter((x) => x.conversaId === a.conversaId && x.agenteId === m.autorId))
        void (async () => {
          for (const p of pieces(m.texto)) await this.send(b.token, c.chatId, p)
        })().catch(() => {})
      return
    }
    if (a.tipo === 'aprovacao' && a.aprovacao.estado === 'pending' && a.aprovacao.conversaId) {
      const approval = a.aprovacao
      const agentEntry = this.d.db.agent(approval.agenteId)
      const link = `${this.d.publicUrl.replace(/\/$/, '')}/w/${ws}/c/${approval.conversaId}`
      for (const c of this.d.db.telegramChats(ws).filter((x) => x.conversaId === approval.conversaId)) {
        const t = (text: string, fields?: Fields) => this.t(c.pessoaId, undefined, text, fields)
        const text = `${t('{agent} is asking for your ok: {title}', { agent: agentEntry?.nome ?? t('The agent'), title: approval.titulo })}${approval.resumo ? `\n${approval.resumo}` : ''}`
        const keyboard = telegramDecide(approval)
          ? {
              inline_keyboard: [
                [
                  { text: t('Approve'), callback_data: `ap:${approval.id}:a` },
                  { text: t('Decline'), callback_data: `ap:${approval.id}:r` },
                ],
              ],
            }
          : link.startsWith('https://')
            ? { inline_keyboard: [[{ text: t('Open in broto.chat'), url: link }]] }
            : null
        const body = keyboard ? text : `${text}\n\n${t('Decide in broto.chat:')} ${link}`
        void this.send(b.token, c.chatId, body, keyboard ? { reply_markup: keyboard } : {}).catch(() => {})
      }
    }
  }
}
