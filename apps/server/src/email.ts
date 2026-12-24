import { connect } from 'node:net'
import { connect as conectaTls } from 'node:tls'

export interface Email {
  para: string
  assunto: string
  texto: string
}

export type Sender = (e: Email) => Promise<void>

const addressOf = (sender: string) => {
  const open = sender.indexOf('<')
  const close = sender.indexOf('>', open + 1)
  return open >= 0 && close > open + 1 ? sender.slice(open + 1, close) : sender
}

export function createSender(url: string | undefined, from: string): Sender | null {
  if (!url) return null
  const u = new URL(url)
  const tls = u.protocol === 'smtps:'
  const port = Number(u.port) || (tls ? 465 : 25)
  const remetente = addressOf(from)
  return (e) =>
    sendSmtp(
      {
        host: u.hostname,
        porta: port,
        tls,
        usuario: decodeURIComponent(u.username),
        senha: decodeURIComponent(u.password),
        de: from,
        remetente,
      },
      e,
    )
}

interface Server {
  host: string
  porta: number
  tls: boolean
  usuario: string
  senha: string
  de: string
  remetente: string
}

const clear = (s: string) => s.replace(/[\r\n]+/g, ' ').trim()

function sendSmtp(s: Server, e: Email): Promise<void> {
  return new Promise((ok, failure) => {
    const sock = s.tls
      ? conectaTls({ host: s.host, port: s.porta, servername: s.host })
      : connect(s.porta, s.host)
    sock.setTimeout(20_000, () => sock.destroy(new Error('the email server did not respond')))
    let buffer = ''
    const queue: ((line: string) => void)[] = []
    sock.setEncoding('utf8')
    sock.on('data', (d: string) => {
      buffer += d
      for (;;) {
        const finalLine = buffer.match(/^(\d{3}) .*\r?\n/m)
        if (!finalLine || finalLine.index === undefined) break
        const end = finalLine.index + finalLine[0].length
        const response = buffer.slice(0, end)
        buffer = buffer.slice(end)
        queue.shift()?.(response)
      }
    })
    sock.on('error', failure)
    const wait = () => new Promise<string>((r) => queue.push(r))
    const send = async (line: string, expected: number) => {
      const r = wait()
      sock.write(`${line}\r\n`)
      const response = await r
      if (!response.startsWith(String(expected))) throw new Error(`SMTP: ${response.trim().slice(0, 200)}`)
      return response
    }
    ;(async () => {
      const saudacao = await wait()
      if (!saudacao.startsWith('220')) throw new Error(`SMTP: ${saudacao.trim()}`)
      await send('EHLO broto.chat', 250)
      if (s.usuario) {
        await send('AUTH LOGIN', 334)
        await send(Buffer.from(s.usuario).toString('base64'), 334)
        await send(Buffer.from(s.senha).toString('base64'), 235)
      }
      await send(`MAIL FROM:<${s.remetente}>`, 250)
      await send(`RCPT TO:<${clear(e.para)}>`, 250)
      await send('DATA', 354)
      const body = [
        `From: ${clear(s.de)}`,
        `To: ${clear(e.para)}`,
        `Subject: =?UTF-8?B?${Buffer.from(clear(e.assunto)).toString('base64')}?=`,
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=utf-8',
        'Content-Transfer-Encoding: base64',
        `Date: ${new Date().toUTCString()}`,
        '',
        (
          Buffer.from(e.texto)
            .toString('base64')
            .match(/.{1,76}/g) ?? []
        ).join('\r\n'),
      ].join('\r\n')
      await send(`${body}\r\n.`, 250)
      await send('QUIT', 221).catch(() => '')
      sock.end()
    })().then(ok, (error) => {
      sock.destroy()
      failure(error)
    })
  })
}
