import { afterAll, expect, test } from 'bun:test'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { type AddressInfo, connect } from 'node:net'
import { egressProxy, proxyArgs } from '../src/egressProxy'
import { destinationsFor } from '../src/networkFilter'

const site = createServer((req, res) => {
  res.setHeader('content-type', 'text/plain')
  res.end(`site ${req.headers.host} ${req.url}`)
})
await once(site.listen(0, '127.0.0.1'), 'listening')
const sitePort = (site.address() as AddressInfo).port

const dialed: string[] = []
let answers = 0
const rebinding = async () => [answers++ === 0 ? '93.184.216.34' : '127.0.0.1']
const proxy = egressProxy(destinationsFor('rebinding', rebinding), (_, host) => {
  dialed.push(host)
  return connect(sitePort, '127.0.0.1')
})
await once(proxy.listen(0, '127.0.0.1'), 'listening')
const proxyPort = (proxy.address() as AddressInfo).port

afterAll(() => {
  proxy.close()
  site.close()
})

async function send(text: string): Promise<string> {
  const socket = connect(proxyPort, '127.0.0.1')
  let answer = ''
  socket.on('data', (d) => {
    answer += d
  })
  socket.write(text)
  await once(socket, 'close')
  return answer
}

const get = 'GET http://rebind.exemplo/a?b=1 HTTP/1.1\r\nHost: rebind.exemplo\r\nConnection: close\r\n\r\n'

test('the address that was checked is the one connected to', async () => {
  answers = 0
  dialed.length = 0
  expect(await send(get)).toContain('site rebind.exemplo /a?b=1')
  expect(dialed).toEqual(['93.184.216.34'])
  expect(await send(get)).toStartWith('HTTP/1.1 403')
  expect(dialed).toEqual(['93.184.216.34'])
})

test('a tunnel goes to the checked address and is refused after rebinding', async () => {
  answers = 0
  dialed.length = 0
  const tunnel = 'CONNECT rebind.exemplo:443 HTTP/1.1\r\nHost: rebind.exemplo:443\r\n\r\n'
  const inner = 'GET /inside HTTP/1.1\r\nHost: inside\r\nConnection: close\r\n\r\n'
  const socket = connect(proxyPort, '127.0.0.1')
  let answer = ''
  socket.on('data', (d) => {
    const first = !answer
    answer += d
    if (first) socket.write(inner)
  })
  socket.write(tunnel)
  await once(socket, 'close')
  expect(answer).toStartWith('HTTP/1.1 200')
  expect(answer).toContain('site inside /inside')
  expect(await send(tunnel)).toStartWith('HTTP/1.1 403')
  expect(dialed).toEqual(['93.184.216.34'])
})

test('a WebSocket tunnel to an internal address is refused', async () => {
  answers = 1
  dialed.length = 0
  const tunnel = 'CONNECT rebind.exemplo:80 HTTP/1.1\r\nHost: rebind.exemplo:80\r\n\r\n'
  expect(await send(tunnel)).toStartWith('HTTP/1.1 403')
  expect(dialed).toEqual([])
})

test('the browser sends loopback through the proxy too', () => {
  expect(proxyArgs(1234)).toContain('--proxy-server=http://127.0.0.1:1234')
  expect(proxyArgs(1234)).toContain('--proxy-bypass-list=<-loopback>')
})
