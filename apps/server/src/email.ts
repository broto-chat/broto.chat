import { connect } from 'node:net'
import { connect as conectaTls } from 'node:tls'

export interface Email {
  para: string
  assunto: string
  texto: string
}

export type Enviador = (e: Email) => Promise<void>

const addressOf = (sender: string) => {
  const open = sender.indexOf('<')
  const close = sender.indexOf('>', open + 1)
  return open >= 0 && close > open + 1 ? sender.slice(open + 1, close) : sender
}

export function criaEnviador(url: string | undefined, de: string): Enviador | null {
  if (!url) return null
  const u = new URL(url)
  const tls = u.protocol === 'smtps:'
  const porta = Number(u.port) || (tls ? 465 : 25)
  const remetente = addressOf(de)
  return (e) =>
    enviaSmtp(
      {
        host: u.hostname,
        porta,
        tls,
        usuario: decodeURIComponent(u.username),
        senha: decodeURIComponent(u.password),
        de,
        remetente,
      },
      e,
    )
}

interface Servidor {
  host: string
  porta: number
  tls: boolean
  usuario: string
  senha: string
  de: string
  remetente: string
}

const limpa = (s: string) => s.replace(/[\r\n]+/g, ' ').trim()

function enviaSmtp(s: Servidor, e: Email): Promise<void> {
  return new Promise((ok, falha) => {
    const sock = s.tls
      ? conectaTls({ host: s.host, port: s.porta, servername: s.host })
      : connect(s.porta, s.host)
    sock.setTimeout(20_000, () => sock.destroy(new Error('the email server did not respond')))
    let buffer = ''
    const fila: ((linha: string) => void)[] = []
    sock.setEncoding('utf8')
    sock.on('data', (d: string) => {
      buffer += d
      for (;;) {
        const linhaFinal = buffer.match(/^(\d{3}) .*\r?\n/m)
        if (!linhaFinal || linhaFinal.index === undefined) break
        const fim = linhaFinal.index + linhaFinal[0].length
        const resposta = buffer.slice(0, fim)
        buffer = buffer.slice(fim)
        fila.shift()?.(resposta)
      }
    })
    sock.on('error', falha)
    const espera = () => new Promise<string>((r) => fila.push(r))
    const manda = async (linha: string, esperado: number) => {
      const r = espera()
      sock.write(`${linha}\r\n`)
      const resp = await r
      if (!resp.startsWith(String(esperado))) throw new Error(`SMTP: ${resp.trim().slice(0, 200)}`)
      return resp
    }
    ;(async () => {
      const saudacao = await espera()
      if (!saudacao.startsWith('220')) throw new Error(`SMTP: ${saudacao.trim()}`)
      await manda('EHLO broto.chat', 250)
      if (s.usuario) {
        await manda('AUTH LOGIN', 334)
        await manda(Buffer.from(s.usuario).toString('base64'), 334)
        await manda(Buffer.from(s.senha).toString('base64'), 235)
      }
      await manda(`MAIL FROM:<${s.remetente}>`, 250)
      await manda(`RCPT TO:<${limpa(e.para)}>`, 250)
      await manda('DATA', 354)
      const corpo = [
        `From: ${limpa(s.de)}`,
        `To: ${limpa(e.para)}`,
        `Subject: =?UTF-8?B?${Buffer.from(limpa(e.assunto)).toString('base64')}?=`,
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
      await manda(`${corpo}\r\n.`, 250)
      await manda('QUIT', 221).catch(() => '')
      sock.end()
    })().then(ok, (erro) => {
      sock.destroy()
      falha(erro)
    })
  })
}
