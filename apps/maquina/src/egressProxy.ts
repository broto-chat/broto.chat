import { once } from 'node:events'
import { createServer, request, type Server } from 'node:http'
import { type AddressInfo, connect, type Socket } from 'node:net'
import type { Duplex } from 'node:stream'
import type { Destinations } from './networkFilter'

export type Dial = (port: number, host: string) => Socket

const dialSystem: Dial = (port, host) => connect({ port, host })

const running = new Map<string, Promise<number>>()

export function proxyArgs(port: number): string[] {
  return [
    `--proxy-server=http://127.0.0.1:${port}`,
    '--proxy-bypass-list=<-loopback>',
    '--disable-quic',
    '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
  ]
}

async function reach(addresses: string[], port: number, dial: Dial): Promise<Socket> {
  let last: unknown
  for (const address of addresses.toSorted((a, b) => Number(a.includes(':')) - Number(b.includes(':')))) {
    const socket = dial(port, address)
    try {
      await once(socket, 'connect', { signal: AbortSignal.timeout(5_000) })
      return socket
    } catch (e) {
      last = e
      socket.destroy()
    }
  }
  throw last
}

function refuse(client: Duplex, status: string) {
  client.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
}

export function egressProxy(destinations: Destinations, dial: Dial = dialSystem): Server {
  const server = createServer(async (req, res) => {
    const fail = (status: number) => res.writeHead(status, { connection: 'close' }).end()
    const url = URL.parse(req.url ?? '')
    if (url?.protocol !== 'http:') return fail(400)
    const addresses = await destinations(url.href)
    if (!addresses) return fail(403)
    try {
      const socket = await reach(addresses, Number(url.port || 80), dial)
      if (res.destroyed) return socket.destroy()
      const { 'proxy-connection': _, 'proxy-authorization': __, ...headers } = req.headers
      const upstream = request(
        { method: req.method, path: `${url.pathname}${url.search}`, headers, createConnection: () => socket },
        (answer) => {
          answer.on('error', () => res.destroy())
          answer.on('aborted', () => res.destroy())
          try {
            res.writeHead(answer.statusCode ?? 502, answer.headers)
            answer.pipe(res)
          } catch {
            fail(502)
            socket.destroy()
          }
        },
      )
      upstream.on('error', () => (res.headersSent ? res.destroy() : fail(502)))
      res.on('close', () => socket.destroy())
      req.pipe(upstream)
    } catch {
      fail(502)
    }
  })
  server.on('connect', async (req, client, head) => {
    client.on('error', () => {})
    const url = URL.parse(`https://${req.url}`)
    if (!url) return refuse(client, '400 Bad Request')
    const addresses = await destinations(url.href)
    if (!addresses) return refuse(client, '403 Forbidden')
    try {
      const socket = await reach(addresses, Number(url.port || 443), dial)
      if (client.destroyed) return socket.destroy()
      socket.on('error', () => client.destroy())
      socket.on('close', () => client.destroy())
      client.on('close', () => socket.destroy())
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      if (head.length) socket.write(head)
      socket.pipe(client)
      client.pipe(socket)
    } catch {
      refuse(client, '502 Bad Gateway')
    }
  })
  return server
}

export function proxyPort(agent: string, destinations: Destinations): Promise<number> {
  const known = running.get(agent)
  if (known) return known
  const server = egressProxy(destinations)
  const port = new Promise<number>((ok, failure) => {
    server.on('error', failure)
    server.listen(0, '127.0.0.1', () => {
      server.unref()
      ok((server.address() as AddressInfo).port)
    })
  })
  running.set(agent, port)
  port.catch(() => running.delete(agent))
  return port
}
