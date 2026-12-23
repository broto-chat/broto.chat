import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import {
  buscaSegura,
  conferirDestino,
  enderecoPrivado,
  fetchFixado,
  pedidoFixado,
  type Resolver,
} from './destinoSeguro'
import { FERRAMENTAS } from './ferramentas'
import type { Contexto } from './ferramentas/comum'

const dns =
  (mapa: Record<string, string[]>): Resolver =>
  async (host) => {
    const r = mapa[host]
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
    expect(enderecoPrivado(ip)).toBe(true)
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
    expect(enderecoPrivado(ip)).toBe(false)
  })
})

describe('conferirDestino', () => {
  const resolver = dns({
    'exemplo.com': ['93.184.216.34'],
    'rebind.exemplo.com': ['93.184.216.34', '127.0.0.1'],
    'interno.exemplo.com': ['10.1.2.3'],
    localhost: ['127.0.0.1', '::1'],
  })

  test('allows a public host', async () => {
    expect(await conferirDestino('https://exemplo.com/a', resolver)).toEqual({
      ok: true,
      enderecos: ['93.184.216.34'],
    })
  })

  test('blocks DNS that resolves to loopback, even mixed with public', async () => {
    expect((await conferirDestino('http://rebind.exemplo.com', resolver)).ok).toBe(false)
    expect((await conferirDestino('http://localhost:3000', resolver)).ok).toBe(false)
    expect((await conferirDestino('http://interno.exemplo.com', resolver)).ok).toBe(false)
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
      expect((await conferirDestino(url, resolver)).ok).toBe(false)
    }
  })

  test('refuses a protocol that is not http', async () => {
    expect((await conferirDestino('file:///etc/passwd', resolver)).ok).toBe(false)
    expect((await conferirDestino('gopher://exemplo.com', resolver)).ok).toBe(false)
  })

  test('DNS that fails or comes back empty is blocked', async () => {
    expect((await conferirDestino('http://nao-existe.exemplo.com', resolver)).ok).toBe(false)
    expect((await conferirDestino('http://x.com', async () => [])).ok).toBe(false)
  })

  test('explicit workspace exception allows host and port', async () => {
    expect((await conferirDestino('http://localhost:11434/api', resolver, ['localhost:11434'])).ok).toBe(true)
    expect((await conferirDestino('http://localhost:3000/', resolver, ['localhost:11434'])).ok).toBe(false)
  })

  test('redirect: each hop is checked again', async () => {
    const saltos = ['https://exemplo.com/r', 'http://169.254.169.254/']
    const resultados = await Promise.all(saltos.map((s) => conferirDestino(s, resolver)))
    expect(resultados.map((r) => r.ok)).toEqual([true, false])
  })
})

describe('buscaSegura', () => {
  const dns: Record<string, string[]> = {
    'publico.exemplo': ['93.184.216.34'],
    'outro.exemplo': ['93.184.216.35'],
    'rebind.exemplo': ['127.0.0.1'],
  }
  const resolver: Resolver = async (h) => dns[h] ?? []
  const roteiro = (respostas: Record<string, () => Response>) => {
    const pedidos: Array<{ url: string; init: RequestInit }> = []
    const f = async (url: string, init: RequestInit) => {
      pedidos.push({ url, init })
      const r = respostas[url]
      if (!r) throw new Error(`sem resposta para ${url}`)
      return r()
    }
    return { f, pedidos }
  }
  const vai =
    (para: string, status = 302) =>
    () =>
      new Response(null, { status, headers: { location: para } })

  test('follows a public redirect and returns the final response', async () => {
    const { f, pedidos } = roteiro({
      'http://publico.exemplo/a': vai('/b'),
      'http://publico.exemplo/b': () => new Response('ok'),
    })
    const r = await buscaSegura('http://publico.exemplo/a', {}, { resolver, fetch: f })
    expect(await r.text()).toBe('ok')
    expect(pedidos.map((p) => p.url)).toEqual(['http://publico.exemplo/a', 'http://publico.exemplo/b'])
    expect(pedidos.every((p) => p.init.redirect === 'manual')).toBe(true)
  })

  test('a redirect to cloud metadata is refused before the request', async () => {
    const { f, pedidos } = roteiro({
      'http://publico.exemplo/a': vai('http://169.254.169.254/latest/meta-data/'),
    })
    await expect(buscaSegura('http://publico.exemplo/a', {}, { resolver, fetch: f })).rejects.toThrow(
      'internal network',
    )
    expect(pedidos).toHaveLength(1)
  })

  test('a name that resolves to loopback is refused with no request at all', async () => {
    const { f, pedidos } = roteiro({})
    await expect(buscaSegura('http://rebind.exemplo/', {}, { resolver, fetch: f })).rejects.toThrow(
      'internal network',
    )
    expect(pedidos).toHaveLength(0)
  })

  test('a redirect to a name that resolves to loopback is also refused', async () => {
    const { f } = roteiro({ 'http://publico.exemplo/a': vai('http://rebind.exemplo:8080/api') })
    await expect(buscaSegura('http://publico.exemplo/a', {}, { resolver, fetch: f })).rejects.toThrow(
      'internal network',
    )
  })

  test('an explicit exception allows the internal host', async () => {
    const { f } = roteiro({ 'http://localhost:11434/api/tags': () => new Response('modelos') })
    const r = await buscaSegura(
      'http://localhost:11434/api/tags',
      {},
      { resolver, fetch: f, excecoes: ['localhost:11434'] },
    )
    expect(await r.text()).toBe('modelos')
  })

  test("the server's own port only opens with the port written in the exception (#702)", async () => {
    const proprios = ['localhost:3000', '127.0.0.1:3000']
    const { f } = roteiro({
      'http://localhost:3000/api/w': () => new Response('API do broto'),
      'http://localhost:8765/mcp': () => new Response('mcp'),
    })
    // exceção só pelo nome libera outras portas, não a do broto
    await expect(
      buscaSegura(
        'http://localhost:3000/api/w',
        {},
        { resolver, fetch: f, excecoes: ['localhost'], proibidos: proprios },
      ),
    ).rejects.toThrow('the broto server itself')
    await expect(
      buscaSegura(
        'http://127.0.0.1:3000/api/w',
        {},
        { resolver, fetch: f, excecoes: ['127.0.0.1'], proibidos: proprios },
      ),
    ).rejects.toThrow('the broto server itself')
    const outra = await buscaSegura(
      'http://localhost:8765/mcp',
      {},
      { resolver, fetch: f, excecoes: ['localhost'], proibidos: proprios },
    )
    expect(await outra.text()).toBe('mcp')
    // escrita com a porta, vale
    const explicita = await buscaSegura(
      'http://localhost:3000/api/w',
      {},
      { resolver, fetch: f, excecoes: ['localhost', 'localhost:3000'], proibidos: proprios },
    )
    expect(await explicita.text()).toBe('API do broto')
  })

  test('stops after 5 hops', async () => {
    const { f } = roteiro({ 'http://publico.exemplo/laco': vai('/laco') })
    await expect(buscaSegura('http://publico.exemplo/laco', {}, { resolver, fetch: f })).rejects.toThrow(
      'Redirecionamentos demais',
    )
  })

  test('303 becomes a GET with no body; credential does not follow to another origin', async () => {
    const { f, pedidos } = roteiro({
      'http://publico.exemplo/a': vai('http://outro.exemplo/b', 303),
      'http://outro.exemplo/b': () => new Response('ok'),
    })
    await buscaSegura(
      'http://publico.exemplo/a',
      {
        method: 'POST',
        body: '{}',
        headers: { authorization: 'Bearer x', 'content-type': 'application/json' },
      },
      { resolver, fetch: f },
    )
    const segundo = pedidos[1]?.init
    expect(segundo?.method).toBe('GET')
    expect(segundo?.body).toBeUndefined()
    const h = new Headers(segundo?.headers)
    expect(h.get('authorization')).toBeNull()
    expect(h.get('content-type')).toBe('application/json')
  })

  test('cookie and proxy-authorization also do not follow to another origin; on the same origin they do', async () => {
    const { f, pedidos } = roteiro({
      'http://publico.exemplo/a': vai('/b'),
      'http://publico.exemplo/b': vai('http://outro.exemplo/c'),
      'http://outro.exemplo/c': () => new Response('ok'),
    })
    await buscaSegura(
      'http://publico.exemplo/a',
      { headers: { authorization: 'Bearer x', cookie: 's=1', 'proxy-authorization': 'Basic y', 'x-a': '1' } },
      { resolver, fetch: f },
    )
    const mesma = new Headers(pedidos[1]?.init.headers)
    expect(mesma.get('authorization')).toBe('Bearer x')
    expect(mesma.get('cookie')).toBe('s=1')
    const outra = new Headers(pedidos[2]?.init.headers)
    expect(outra.get('authorization')).toBeNull()
    expect(outra.get('cookie')).toBeNull()
    expect(outra.get('proxy-authorization')).toBeNull()
    expect(outra.get('x-a')).toBe('1')
  })

  test('301 and 302 of a POST become a GET with no body; 307 and 308 keep method and body', async () => {
    for (const [status, metodo, corpo] of [
      [301, 'GET', undefined],
      [302, 'GET', undefined],
      [307, 'POST', '{}'],
      [308, 'POST', '{}'],
    ] as const) {
      const { f, pedidos } = roteiro({
        'http://publico.exemplo/a': vai('/b', status),
        'http://publico.exemplo/b': () => new Response('ok'),
      })
      await buscaSegura('http://publico.exemplo/a', { method: 'POST', body: '{}' }, { resolver, fetch: f })
      expect(pedidos[1]?.init.method).toBe(metodo)
      expect(pedidos[1]?.init.body).toBe(corpo)
    }
  })

  test('confere de quem chama roda em cada salto', async () => {
    const vistos: string[] = []
    const { f } = roteiro({
      'http://publico.exemplo/a': vai('http://outro.exemplo/b'),
      'http://outro.exemplo/b': () => new Response('ok'),
    })
    await expect(
      buscaSegura(
        'http://publico.exemplo/a',
        {},
        {
          resolver,
          fetch: f,
          confere: (u) => {
            vistos.push(u)
            if (u.includes('outro.exemplo')) throw new Error('site fora da lista')
          },
        },
      ),
    ).rejects.toThrow('site fora da lista')
    expect(vistos).toEqual(['http://publico.exemplo/a', 'http://outro.exemplo/b'])
  })
})

describe('IP fixado contra DNS rebinding', () => {
  test('http: a URL leva o IP conferido e o Host leva o nome', () => {
    const p = pedidoFixado('http://publico.exemplo:8080/a?b=1', { headers: { 'x-a': '1' } }, '93.184.216.34')
    expect(p.url).toBe('http://93.184.216.34:8080/a?b=1')
    const h = new Headers(p.init.headers)
    expect(h.get('host')).toBe('publico.exemplo:8080')
    expect(h.get('x-a')).toBe('1')
    expect((p.init as { tls?: unknown }).tls).toBeUndefined()
  })

  test('https: certificado conferido contra o nome; IPv6 entre colchetes', () => {
    const p = pedidoFixado('https://publico.exemplo/x', {}, '2606:2800:220:1::1')
    expect(p.url).toBe('https://[2606:2800:220:1::1]/x')
    expect((p.init as { tls?: { servername: string } }).tls?.servername).toBe('publico.exemplo')
    expect(new Headers(p.init.headers).get('host')).toBe('publico.exemplo')
  })

  test('with no IP (exception) or with an IP in the URL the request goes as it came', () => {
    const init = { method: 'POST' }
    expect(pedidoFixado('http://localhost:11434/', init)).toEqual({ url: 'http://localhost:11434/', init })
    expect(pedidoFixado('http://93.184.216.34/', init, '93.184.216.34')).toEqual({
      url: 'http://93.184.216.34/',
      init,
    })
  })

  test("buscaSegura hands fetch the IPs from each hop's check", async () => {
    const vistos: string[][] = []
    const mapa: Record<string, string[]> = {
      'publico.exemplo': ['93.184.216.34'],
      'outro.exemplo': ['93.184.216.35', '2606:2800:220:1::35'],
    }
    await buscaSegura(
      'http://publico.exemplo/a',
      {},
      {
        resolver: async (h) => mapa[h] ?? [],
        fetch: async (u, _i, ips) => {
          vistos.push(ips)
          return u.includes('publico')
            ? new Response(null, { status: 302, headers: { location: 'http://outro.exemplo/b' } })
            : new Response('ok')
        },
      },
    )
    expect(vistos).toEqual([['93.184.216.34'], ['93.184.216.35', '2606:2800:220:1::35']])
  })

  describe('fetchFixado with several IPs', () => {
    const erroDeConexao = (code: string) => Object.assign(new Error(code), { code })
    let espiao: ReturnType<typeof spyOn<typeof globalThis, 'fetch'>> | undefined
    afterEach(() => espiao?.mockRestore())

    const comRespostas = (resposta: (url: string) => Response | Error) => {
      const pedidos: string[] = []
      espiao = spyOn(globalThis, 'fetch').mockImplementation((async (u: string | URL | Request) => {
        const url = String(u)
        pedidos.push(url)
        const r = resposta(url)
        if (r instanceof Error) throw r
        return r
      }) as typeof fetch)
      return pedidos
    }

    test('tries IPv4 before IPv6', async () => {
      const pedidos = comRespostas(() => new Response('ok'))
      await fetchFixado('http://publico.exemplo/x', {}, ['2606:2800:220:1::1', '93.184.216.34'])
      expect(pedidos).toEqual(['http://93.184.216.34/x'])
    })

    test('moves to the next IP only when the connection did not even open', async () => {
      const pedidos = comRespostas((u) =>
        u.includes('93.184.216.34') ? erroDeConexao('ECONNREFUSED') : new Response('ok'),
      )
      const r = await fetchFixado('http://publico.exemplo/x', {}, ['93.184.216.34', '2606:2800:220:1::1'])
      expect(await r.text()).toBe('ok')
      expect(pedidos).toEqual(['http://93.184.216.34/x', 'http://[2606:2800:220:1::1]/x'])
    })

    test('an error after the connection opened does not repeat the request on another IP', async () => {
      const pedidos = comRespostas(() => erroDeConexao('ECONNRESET'))
      await expect(
        fetchFixado('http://publico.exemplo/x', { method: 'POST' }, ['93.184.216.34', '93.184.216.35']),
      ).rejects.toThrow('ECONNRESET')
      expect(pedidos).toEqual(['http://93.184.216.34/x'])
    })

    test('all IPs refuse: the last error bubbles up', async () => {
      const pedidos = comRespostas(() => erroDeConexao('ETIMEDOUT'))
      await expect(
        fetchFixado('http://publico.exemplo/x', {}, ['93.184.216.34', '93.184.216.35']),
      ).rejects.toThrow('ETIMEDOUT')
      expect(pedidos).toHaveLength(2)
    })
  })

  test('fetchFixado connects to the given IP without resolving the name again', async () => {
    const servidor = Bun.serve({
      port: 0,
      hostname: '127.0.0.1',
      fetch: (q) => new Response(`host=${q.headers.get('host')}`),
    })
    try {
      // .invalid nunca resolve: se o fetch consultasse o DNS, falharia
      const r = await fetchFixado(`http://nome.invalid:${servidor.port}/x`, {}, ['127.0.0.1'])
      expect(await r.text()).toBe(`host=nome.invalid:${servidor.port}`)
    } finally {
      servidor.stop(true)
    }
  })
})

describe('ferramentas de rede', () => {
  const ferramenta = (nome: string) => {
    const f = FERRAMENTAS.find((x) => x.nome === nome)
    if (!f) throw new Error(nome)
    return f
  }
  const ctx = (sitesLiberados: string[] | null, pedidos: string[]) =>
    ({
      agente: { sitesLiberados },
      rede: {
        resolver: async () => ['127.0.0.1'],
        fetch: async (u: string) => {
          pedidos.push(u)
          return new Response('<p>dentro</p>', { headers: { 'content-type': 'text/html' } })
        },
      },
    }) as unknown as Contexto

  test('abrir_pagina and chamar_api do not reach the internal network with an empty list', async () => {
    const pedidos: string[] = []
    await expect(
      ferramenta('abrir_pagina').executa(ctx(null, pedidos), { url: 'http://127.0.0.1:4310/api/account' }),
    ).rejects.toThrow('internal network')
    await expect(
      ferramenta('chamar_api').executa(ctx(null, pedidos), {
        url: 'http://169.254.169.254/latest/api/token',
        metodo: 'PUT',
      }),
    ).rejects.toThrow('internal network')
    expect(pedidos).toHaveLength(0)
  })

  test("an internal host written in the agent's site list counts as an exception", async () => {
    const pedidos: string[] = []
    const r = await ferramenta('abrir_pagina').executa(ctx(['http://localhost:11434'], pedidos), {
      url: 'http://localhost:11434/api/tags',
    })
    expect(String(r)).toContain('dentro')
    expect(pedidos).toEqual(['http://localhost:11434/api/tags'])
  })
  test('chamar_api refuses a redirect to an internal IP or metadata (#994)', async () => {
    for (const destino of ['http://169.254.169.254/latest/api/token', 'http://interno.exemplo/api']) {
      const pedidos: string[] = []
      const c = {
        agente: { sitesLiberados: null },
        rede: {
          resolver: async (h: string) => (h === 'api.exemplo' ? ['93.184.216.34'] : ['10.0.0.5']),
          fetch: async (u: string) => {
            pedidos.push(u)
            return new Response(null, { status: 307, headers: { location: destino } })
          },
        },
      } as unknown as Contexto
      await expect(
        ferramenta('chamar_api').executa(c, { url: 'https://api.exemplo/v1', metodo: 'POST', corpo: '{}' }),
      ).rejects.toThrow('internal network')
      // só o primeiro salto (público) foi pedido; o destino interno nunca
      expect(pedidos).toEqual(['https://api.exemplo/v1'])
    }
  })

  test("navegador_abrir does not open the internal network, except for the agent's exception (#994)", async () => {
    const pedidos: string[] = []
    const maquina = {
      id: 'm1',
      central: {
        ligada: () => true,
        assumidaPor: () => null,
        pede: async (_id: string, o: { url?: string }) => {
          pedidos.push(String(o.url))
          return { largura: 1, altura: 1, png: '' }
        },
      },
    }
    const comMaquina = (sites: string[] | null) =>
      ({ ...ctx(sites, []), maquina, execucao: {} }) as unknown as Contexto
    await expect(
      ferramenta('navegador_abrir').executa(comMaquina(null), { url: 'http://169.254.169.254/latest' }),
    ).rejects.toThrow('internal network')
    await expect(
      ferramenta('navegador_abrir').executa(comMaquina(null), { url: 'http://nome.exemplo/x' }),
    ).rejects.toThrow('internal network')
    expect(pedidos).toHaveLength(0)
  })
})
