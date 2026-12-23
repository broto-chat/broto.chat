import { describe, expect, test } from 'bun:test'
import { lerLaco } from './remotoGithub'

const DIA = 86_400_000
const agora = Date.parse('2026-12-16T12:00:00Z')
const iso = (diasAtras: number) => new Date(agora - diasAtras * DIA).toISOString()

const rede = (respostas: (url: string) => Response) => ({
  resolver: async () => ['140.82.112.6'],
  fetch: async (url: string) => respostas(url),
})

describe('lerLaco', () => {
  test('reads the main branch, the contract and the commits without merge ones', async () => {
    const pedidos: string[] = []
    const r = await lerLaco({
      repositorio: 'time/app',
      token: 't',
      agora,
      rede: rede((u) => {
        pedidos.push(u)
        if (u.endsWith('/repos/time/app')) return Response.json({ default_branch: 'trunk' })
        if (u.includes('/contents/broto.json'))
          return new Response(JSON.stringify({ versao: 1, portoes: [], regras: [] }))
        if (u.includes('/commits'))
          return Response.json([
            { parents: [{}], commit: { message: 'feat: a\n\ncorpo', committer: { date: iso(1) } } },
            { parents: [{}, {}], commit: { message: 'Merge x', committer: { date: iso(2) } } },
            { parents: [{}], commit: { message: 'Revert "feat: b"', committer: { date: iso(3) } } },
          ])
        return new Response('', { status: 404 })
      }),
    })
    if (!r.ok) throw new Error(r.motivo)
    expect(r.principal).toBe('trunk')
    expect(r.contrato).not.toBeNull()
    expect(r.commits.map((c) => c.titulo)).toEqual(['feat: a', 'Revert "feat: b"'])
    expect(pedidos.some((p) => p.includes('sha=trunk'))).toBe(true)
  })

  test('without broto.json, carries on with no contract; a repository that does not open gives the reason', async () => {
    const sem = await lerLaco({
      repositorio: 'time/app',
      token: 't',
      agora,
      rede: rede((u) =>
        u.endsWith('/repos/time/app')
          ? Response.json({ default_branch: 'main' })
          : u.includes('/commits')
            ? Response.json([])
            : new Response('', { status: 404 }),
      ),
    })
    expect(sem.ok && sem.contrato).toBeNull()
    const fora = await lerLaco({
      repositorio: 'time/sumiu',
      token: 't',
      rede: rede(() => new Response('', { status: 404 })),
    })
    expect(fora.ok).toBe(false)
    expect((await lerLaco({ repositorio: 'nao valido', token: 't' })).ok).toBe(false)
  })
})
