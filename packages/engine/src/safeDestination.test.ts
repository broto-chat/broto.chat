import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import {
  checkDestination,
  pinnedFetch,
  pinnedRequest,
  privateAddress,
  type Resolve,
  safeSearch,
} from './safeDestination'
import { TOOLS } from './tools'
import type { Context } from './tools/common'

const dns =
  (map: Record<string, string[]>): Resolve =>
  async (host) => {
    const r = map[host]
    if (!r) throw new Error('nxdomain')
    return r
  }

describe('enderecoPrivado', () => {
  test.each([
    '127.0.0.1',
    '127.255.1.2',
    '10.0.0.1',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '100.127.255.254',
    '0.0.0.0',
    '224.0.0.1',
    '255.255.255.255',
    '::1',
    '::',
    'fe80::1',
    'fc00::1',
    'fd12:3456::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '::ffff:169.254.169.254',
    '::ffff:a9fe:a9fe',
    '64:ff9b::a00:1',
    '2002:7f00:1::',
    '[::1]',
    'não é ip',
    '0.1.2.3',
    '192.0.0.1',
    '198.18.0.1',
    '198.19.255.255',
    '240.0.0.1',
    'ff02::1',
    '::127.0.0.1',
    '::7f00:1',
    'fe80::1%en0',
    '64:ff9b::a9fe:a9fe',
  ])('bloqueia %s', (ip) => {
    expect(privateAddress(ip)).toBe(true)
  })

  test.each([
    '8.8.8.8',
    '1.1.1.1',
    '172.32.0.1',
    '100.128.0.1',
    '169.255.0.1',
    '2606:4700:4700::1111',
    '::ffff:8.8.8.8',
    '192.0.1.1',
    '198.20.0.1',
    '2001:4860:4860::8888',
    '2002:808:808::',
    '64:ff9b::808:808',
  ])('libera %s', (ip) => {
    expect(privateAddress(ip)).toBe(false)
  })
})

describe('checkDestination', () => {
  const resolve = dns({
    'exemplo.com': ['93.184.216.34'],
    'rebind.exemplo.com': ['93.184.216.34', '127.0.0.1'],
    'interno.exemplo.com': ['10.1.2.3'],
    localhost: ['127.0.0.1', '::1'],
  })

  test('allows a public host', async () => {
    expect(await checkDestination('https://exemplo.com/a', resolve)).toEqual({
      ok: true,
      enderecos: ['93.184.216.34'],
    })
  })

  test('blocks DNS that resolves to loopback, even mixed with public', async () => {
    expect((await checkDestination('http://rebind.exemplo.com', resolve)).ok).toBe(false)
    expect((await checkDestination('http://localhost:3000', resolve)).ok).toBe(false)
    expect((await checkDestination('http://interno.exemplo.com', resolve)).ok).toBe(false)
  })

  test('blocks a literal IP, including the forms the URL normalizes', async () => {
    for (const url of [
      'http://169.254.169.254/latest/meta-data',
      'http://2130706433/',
      'http://0x7f.0.0.1/',
      'http://127.1/',
      'http://[::1]:8080/',
      'http://[::ffff:127.0.0.1]/',
    ]) {
      expect((await checkDestination(url, resolve)).ok).toBe(false)
    }
  })

  test('refuses a protocol that is not http', async () => {
    expect((await checkDestination('file:///etc/passwd', resolve)).ok).toBe(false)
    expect((await checkDestination('gopher://exemplo.com', resolve)).ok).toBe(false)
  })

  test('DNS that fails or comes back empty is blocked', async () => {
    expect((await checkDestination('http://nao-existe.exemplo.com', resolve)).ok).toBe(false)
    expect((await checkDestination('http://x.com', async () => [])).ok).toBe(false)
  })

  test('explicit workspace exception allows host and port', async () => {
    expect((await checkDestination('http://localhost:11434/api', resolve, ['localhost:11434'])).ok).toBe(true)
    expect((await checkDestination('http://localhost:3000/', resolve, ['localhost:11434'])).ok).toBe(false)
  })

  test('redirect: each hop is checked again', async () => {
    const jumps = ['https://exemplo.com/r', 'http://169.254.169.254/']
    const results = await Promise.all(jumps.map((s) => checkDestination(s, resolve)))
    expect(results.map((r) => r.ok)).toEqual([true, false])
  })
})

describe('buscaSegura', () => {
  const dns: Record<string, string[]> = {
    'publico.exemplo': ['93.184.216.34'],
    'outro.exemplo': ['93.184.216.35'],
    'rebind.exemplo': ['127.0.0.1'],
  }
  const resolve: Resolve = async (h) => (h === 'localhost' ? ['127.0.0.1'] : (dns[h] ?? []))
  const script = (responses: Record<string, () => Response>) => {
    const requests: Array<{ url: string; init: RequestInit }> = []
    const f = async (url: string, init: RequestInit) => {
      requests.push({ url, init })
      const r = responses[url]
      if (!r) throw new Error(`sem resposta para ${url}`)
      return r()
    }
    return { f, pedidos: requests }
  }
  const goes =
    (target: string, status = 302) =>
    () =>
      new Response(null, { status, headers: { location: target } })

  test('follows a public redirect and returns the final response', async () => {
    const { f, pedidos } = script({
      'http://publico.exemplo/a': goes('/b'),
      'http://publico.exemplo/b': () => new Response('ok'),
    })
    const r = await safeSearch('http://publico.exemplo/a', {}, { resolver: resolve, fetch: f })
    expect(await r.text()).toBe('ok')
    expect(pedidos.map((p) => p.url)).toEqual(['http://publico.exemplo/a', 'http://publico.exemplo/b'])
    expect(pedidos.every((p) => p.init.redirect === 'manual')).toBe(true)
  })

  test('a redirect to cloud metadata is refused before the request', async () => {
    const { f, pedidos } = script({
      'http://publico.exemplo/a': goes('http://169.254.169.254/latest/meta-data/'),
    })
    await expect(safeSearch('http://publico.exemplo/a', {}, { resolver: resolve, fetch: f })).rejects.toThrow(
      'internal network',
    )
    expect(pedidos).toHaveLength(1)
  })

  test('a name that resolves to loopback is refused with no request at all', async () => {
    const { f, pedidos } = script({})
    await expect(safeSearch('http://rebind.exemplo/', {}, { resolver: resolve, fetch: f })).rejects.toThrow(
      'internal network',
    )
    expect(pedidos).toHaveLength(0)
  })

  test('a redirect to a name that resolves to loopback is also refused', async () => {
    const { f } = script({ 'http://publico.exemplo/a': goes('http://rebind.exemplo:8080/api') })
    await expect(safeSearch('http://publico.exemplo/a', {}, { resolver: resolve, fetch: f })).rejects.toThrow(
      'internal network',
    )
  })

  test('an explicit exception allows the internal host', async () => {
    const { f } = script({ 'http://localhost:11434/api/tags': () => new Response('modelos') })
    const r = await safeSearch(
      'http://localhost:11434/api/tags',
      {},
      { resolver: resolve, fetch: f, excecoes: ['localhost:11434'] },
    )
    expect(await r.text()).toBe('modelos')
  })

  test("the server's own port only opens with the port written in the exception (#702)", async () => {
    const own = ['localhost:3000', '127.0.0.1:3000']
    const { f } = script({
      'http://localhost:3000/api/w': () => new Response('API do broto'),
      'http://localhost:8765/mcp': () => new Response('mcp'),
    })
    // exceção só pelo nome libera outras portas, não a do broto
    await expect(
      safeSearch(
        'http://localhost:3000/api/w',
        {},
        { resolver: resolve, fetch: f, excecoes: ['localhost'], proibidos: own },
      ),
    ).rejects.toThrow('the broto server itself')
    await expect(
      safeSearch(
        'http://127.0.0.1:3000/api/w',
        {},
        { resolver: resolve, fetch: f, excecoes: ['127.0.0.1'], proibidos: own },
      ),
    ).rejects.toThrow('the broto server itself')
    const other = await safeSearch(
      'http://localhost:8765/mcp',
      {},
      { resolver: resolve, fetch: f, excecoes: ['localhost'], proibidos: own },
    )
    expect(await other.text()).toBe('mcp')
    // escrita com a porta, vale
    const explicit = await safeSearch(
      'http://localhost:3000/api/w',
      {},
      { resolver: resolve, fetch: f, excecoes: ['localhost', 'localhost:3000'], proibidos: own },
    )
    expect(await explicit.text()).toBe('API do broto')
  })

  test('stops after 5 hops', async () => {
    const { f } = script({ 'http://publico.exemplo/laco': goes('/laco') })
    await expect(
      safeSearch('http://publico.exemplo/laco', {}, { resolver: resolve, fetch: f }),
    ).rejects.toThrow('Redirecionamentos demais')
  })

  test('303 becomes a GET with no body; credential does not follow to another origin', async () => {
    const { f, pedidos } = script({
      'http://publico.exemplo/a': goes('http://outro.exemplo/b', 303),
      'http://outro.exemplo/b': () => new Response('ok'),
    })
    await safeSearch(
      'http://publico.exemplo/a',
      {
        method: 'POST',
        body: '{}',
        headers: { authorization: 'Bearer x', 'content-type': 'application/json' },
      },
      { resolver: resolve, fetch: f },
    )
    const second = pedidos[1]?.init
    expect(second?.method).toBe('GET')
    expect(second?.body).toBeUndefined()
    const h = new Headers(second?.headers)
    expect(h.get('authorization')).toBeNull()
    expect(h.get('content-type')).toBe('application/json')
  })

  test('cookie and proxy-authorization also do not follow to another origin; on the same origin they do', async () => {
    const { f, pedidos } = script({
      'http://publico.exemplo/a': goes('/b'),
      'http://publico.exemplo/b': goes('http://outro.exemplo/c'),
      'http://outro.exemplo/c': () => new Response('ok'),
    })
    await safeSearch(
      'http://publico.exemplo/a',
      { headers: { authorization: 'Bearer x', cookie: 's=1', 'proxy-authorization': 'Basic y', 'x-a': '1' } },
      { resolver: resolve, fetch: f },
    )
    const same = new Headers(pedidos[1]?.init.headers)
    expect(same.get('authorization')).toBe('Bearer x')
    expect(same.get('cookie')).toBe('s=1')
    const other = new Headers(pedidos[2]?.init.headers)
    expect(other.get('authorization')).toBeNull()
    expect(other.get('cookie')).toBeNull()
    expect(other.get('proxy-authorization')).toBeNull()
    expect(other.get('x-a')).toBe('1')
  })

  test('301 and 302 of a POST become a GET with no body; 307 and 308 keep method and body', async () => {
    for (const [status, method, body] of [
      [301, 'GET', undefined],
      [302, 'GET', undefined],
      [307, 'POST', '{}'],
      [308, 'POST', '{}'],
    ] as const) {
      const { f, pedidos } = script({
        'http://publico.exemplo/a': goes('/b', status),
        'http://publico.exemplo/b': () => new Response('ok'),
      })
      await safeSearch(
        'http://publico.exemplo/a',
        { method: 'POST', body: '{}' },
        { resolver: resolve, fetch: f },
      )
      expect(pedidos[1]?.init.method).toBe(method)
      expect(pedidos[1]?.init.body).toBe(body)
    }
  })

  test('confere de quem chama roda em cada salto', async () => {
    const seen: string[] = []
    const { f } = script({
      'http://publico.exemplo/a': goes('http://outro.exemplo/b'),
      'http://outro.exemplo/b': () => new Response('ok'),
    })
    await expect(
      safeSearch(
        'http://publico.exemplo/a',
        {},
        {
          resolver: resolve,
          fetch: f,
          confere: (u) => {
            seen.push(u)
            if (u.includes('outro.exemplo')) throw new Error('site fora da lista')
          },
        },
      ),
    ).rejects.toThrow('site fora da lista')
    expect(seen).toEqual(['http://publico.exemplo/a', 'http://outro.exemplo/b'])
  })
})

describe('IP fixado contra DNS rebinding', () => {
  test('http: a URL leva o IP conferido e o Host leva o nome', () => {
    const p = pinnedRequest('http://publico.exemplo:8080/a?b=1', { headers: { 'x-a': '1' } }, '93.184.216.34')
    expect(p.url).toBe('http://93.184.216.34:8080/a?b=1')
    const h = new Headers(p.init.headers)
    expect(h.get('host')).toBe('publico.exemplo:8080')
    expect(h.get('x-a')).toBe('1')
    expect((p.init as { tls?: unknown }).tls).toBeUndefined()
  })

  test('https: certificado conferido contra o nome; IPv6 entre colchetes', () => {
    const p = pinnedRequest('https://publico.exemplo/x', {}, '2606:2800:220:1::1')
    expect(p.url).toBe('https://[2606:2800:220:1::1]/x')
    expect((p.init as { tls?: { servername: string } }).tls?.servername).toBe('publico.exemplo')
    expect(new Headers(p.init.headers).get('host')).toBe('publico.exemplo')
  })

  test('with no IP (exception) or with an IP in the URL the request goes as it came', () => {
    const init = { method: 'POST' }
    expect(pinnedRequest('http://localhost:11434/', init)).toEqual({ url: 'http://localhost:11434/', init })
    expect(pinnedRequest('http://93.184.216.34/', init, '93.184.216.34')).toEqual({
      url: 'http://93.184.216.34/',
      init,
    })
  })

  test("buscaSegura hands fetch the IPs from each hop's check", async () => {
    const seen: string[][] = []
    const map: Record<string, string[]> = {
      'publico.exemplo': ['93.184.216.34'],
      'outro.exemplo': ['93.184.216.35', '2606:2800:220:1::35'],
    }
    await safeSearch(
      'http://publico.exemplo/a',
      {},
      {
        resolver: async (h) => map[h] ?? [],
        fetch: async (u, _i, ips) => {
          seen.push(ips)
          return u.includes('publico')
            ? new Response(null, { status: 302, headers: { location: 'http://outro.exemplo/b' } })
            : new Response('ok')
        },
      },
    )
    expect(seen).toEqual([['93.184.216.34'], ['93.184.216.35', '2606:2800:220:1::35']])
  })

  describe('pinnedFetch with several IPs', () => {
    const connectionError = (code: string) => Object.assign(new Error(code), { code })
    let spy: ReturnType<typeof spyOn<typeof globalThis, 'fetch'>> | undefined
    afterEach(() => spy?.mockRestore())

    const withResponses = (response: (url: string) => Response | Error) => {
      const requests: string[] = []
      spy = spyOn(globalThis, 'fetch').mockImplementation((async (u: string | URL | Request) => {
        const url = String(u)
        requests.push(url)
        const r = response(url)
        if (r instanceof Error) throw r
        return r
      }) as typeof fetch)
      return requests
    }

    test('tries IPv4 before IPv6', async () => {
      const requests = withResponses(() => new Response('ok'))
      await pinnedFetch('http://publico.exemplo/x', {}, ['2606:2800:220:1::1', '93.184.216.34'])
      expect(requests).toEqual(['http://93.184.216.34/x'])
    })

    test('moves to the next IP only when the connection did not even open', async () => {
      const requests = withResponses((u) =>
        u.includes('93.184.216.34') ? connectionError('ECONNREFUSED') : new Response('ok'),
      )
      const r = await pinnedFetch('http://publico.exemplo/x', {}, ['93.184.216.34', '2606:2800:220:1::1'])
      expect(await r.text()).toBe('ok')
      expect(requests).toEqual(['http://93.184.216.34/x', 'http://[2606:2800:220:1::1]/x'])
    })

    test('an error after the connection opened does not repeat the request on another IP', async () => {
      const requests = withResponses(() => connectionError('ECONNRESET'))
      await expect(
        pinnedFetch('http://publico.exemplo/x', { method: 'POST' }, ['93.184.216.34', '93.184.216.35']),
      ).rejects.toThrow('ECONNRESET')
      expect(requests).toEqual(['http://93.184.216.34/x'])
    })

    test('all IPs refuse: the last error bubbles up', async () => {
      const requests = withResponses(() => connectionError('ETIMEDOUT'))
      await expect(
        pinnedFetch('http://publico.exemplo/x', {}, ['93.184.216.34', '93.184.216.35']),
      ).rejects.toThrow('ETIMEDOUT')
      expect(requests).toHaveLength(2)
    })
  })

  test('pinnedFetch connects to the given IP without resolving the name again', async () => {
    const server = Bun.serve({
      port: 0,
      hostname: '127.0.0.1',
      fetch: (q) => new Response(`host=${q.headers.get('host')}`),
    })
    try {
      // .invalid nunca resolve: se o fetch consultasse o DNS, falharia
      const r = await pinnedFetch(`http://nome.invalid:${server.port}/x`, {}, ['127.0.0.1'])
      expect(await r.text()).toBe(`host=nome.invalid:${server.port}`)
    } finally {
      server.stop(true)
    }
  })
})

describe('ferramentas de rede', () => {
  const tool = (name: string) => {
    const f = TOOLS.find((x) => x.nome === name)
    if (!f) throw new Error(name)
    return f
  }
  const db = (networkExceptions: string[] = []) => ({ workspace: () => ({ ajustes: { networkExceptions } }) })
  const ctx = (releasedSites: string[] | null, requests: string[], exceptions?: string[]) =>
    ({
      db: db(exceptions),
      agente: { sitesLiberados: releasedSites },
      rede: {
        resolver: async () => ['127.0.0.1'],
        fetch: async (u: string) => {
          requests.push(u)
          return new Response('<p>dentro</p>', { headers: { 'content-type': 'text/html' } })
        },
      },
    }) as unknown as Context

  test('abrir_pagina and chamar_api do not reach the internal network with an empty list', async () => {
    const requests: string[] = []
    await expect(
      tool('abrir_pagina').executa(ctx(null, requests), { url: 'http://127.0.0.1:4310/api/account' }),
    ).rejects.toThrow('internal network')
    await expect(
      tool('chamar_api').executa(ctx(null, requests), {
        url: 'http://169.254.169.254/latest/api/token',
        metodo: 'PUT',
      }),
    ).rejects.toThrow('internal network')
    expect(requests).toHaveLength(0)
  })

  test("the agent's site list does not open the internal network, only the workspace exception does", async () => {
    const requests: string[] = []
    const url = 'http://localhost:11434/api/tags'
    await expect(
      tool('abrir_pagina').executa(ctx(['http://localhost:11434'], requests), { url }),
    ).rejects.toThrow('internal network')
    expect(requests).toHaveLength(0)
    const r = await tool('abrir_pagina').executa(ctx(null, requests, ['localhost:11434']), { url })
    expect(String(r)).toContain('dentro')
    expect(requests).toEqual([url])
  })

  test('chamar_api refuses a redirect to an internal IP or metadata (#994)', async () => {
    for (const destination of ['http://169.254.169.254/latest/api/token', 'http://interno.exemplo/api']) {
      const requests: string[] = []
      const c = {
        db: db(),
        agente: { sitesLiberados: null },
        rede: {
          resolver: async (h: string) => (h === 'api.exemplo' ? ['93.184.216.34'] : ['10.0.0.5']),
          fetch: async (u: string) => {
            requests.push(u)
            return new Response(null, { status: 307, headers: { location: destination } })
          },
        },
      } as unknown as Context
      await expect(
        tool('chamar_api').executa(c, { url: 'https://api.exemplo/v1', metodo: 'POST', corpo: '{}' }),
      ).rejects.toThrow('internal network')
      // só o primeiro salto (público) foi pedido; o destino interno nunca
      expect(requests).toEqual(['https://api.exemplo/v1'])
    }
  })

  test('navegador_abrir does not open the internal network (#994)', async () => {
    const requests: string[] = []
    const machine = {
      id: 'm1',
      central: {
        enabled: () => true,
        assumedBy: () => null,
        wait: async () => {},
        request: async (_id: string, o: { url?: string }) => {
          requests.push(String(o.url))
          return { largura: 1, altura: 1, png: '' }
        },
      },
    }
    const withMachine = (sites: string[] | null) =>
      ({ ...ctx(sites, []), maquina: machine, execucao: {} }) as unknown as Context
    await expect(
      tool('navegador_abrir').executa(withMachine(null), { url: 'http://169.254.169.254/latest' }),
    ).rejects.toThrow('internal network')
    await expect(
      tool('navegador_abrir').executa(withMachine(null), { url: 'http://nome.exemplo/x' }),
    ).rejects.toThrow('internal network')
    expect(requests).toHaveLength(0)
  })
})

test('an exception or a forbidden port that names the default port also applies to the address without it', async () => {
  const resolve = dns({ localhost: ['127.0.0.1'] })
  expect((await checkDestination('http://localhost/', resolve, ['localhost:80'])).ok).toBe(true)
  expect((await checkDestination('http://localhost:80/x', resolve, ['localhost:80'])).ok).toBe(true)
  expect((await checkDestination('https://localhost/', resolve, ['localhost:443'])).ok).toBe(true)
  expect((await checkDestination('https://localhost/', resolve, ['localhost:80'])).ok).toBe(false)
  expect((await checkDestination('http://localhost/', resolve, [], ['localhost:80'])).ok).toBe(false)
})
