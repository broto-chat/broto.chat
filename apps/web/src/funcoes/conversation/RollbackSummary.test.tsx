import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { RollbackSummary, SummaryItem } from '../../cliente/api'
import { summaryCache } from './cacheSummary'
import {
  destinationOf,
  device,
  inboxLabel,
  outsideTime,
  RollbackSummaryView,
  rollbackSummaryViewAnnouncement,
  split,
} from './RollbackSummaryView'

const item = (n: number, p: Partial<SummaryItem> = {}): SummaryItem => ({
  chave: `k${n}`,
  tipo: 'entrega',
  titulo: `Item ${n}`,
  autor: 'Davi',
  em: Date.now() - 60_000,
  ...p,
})
const summary = (p: Partial<RollbackSummary> = {}): RollbackSummary => ({
  mostrar: true,
  fora: 3 * 3_600_000,
  grupos: { esperando: [], falhou: [], feito: [] },
  total: 0,
  ...p,
})
const seen = (r: RollbackSummary) =>
  renderToStaticMarkup(
    <RollbackSummaryView resumo={r} aoAbrir={() => {}} aoVerCaixa={() => {}} aoDispensar={() => {}} />,
  )

describe('welcome-back summary (#292)', () => {
  test('nothing to show, does not appear', () => {
    expect(seen(summary({ mostrar: false }))).toBe('')
    expect(seen(summary({ total: 0 }))).toBe('')
  })

  test('groups with text and icon, only those with items', () => {
    const h = seen(
      summary({
        grupos: { esperando: [item(1, { tipo: 'mencao' })], falhou: [], feito: [item(2)] },
        total: 2,
      }),
    )
    expect(h).toContain('While you were away')
    expect(h).toContain('3 h · 2 updates')
    expect(h).toContain('Waiting for you')
    expect(h).toContain('Done')
    expect(h).not.toContain('Failed')
    expect(h).toContain('aria-label="Dismiss the summary"')
    expect(h).toContain('aria-expanded="true"')
  })

  test('many items: three per group and the rest goes to the Inbox', () => {
    const done = Array.from({ length: 5 }, (_, i) => item(i))
    const failed = Array.from({ length: 5 }, (_, i) => item(i, { tipo: 'falha' }))
    const h = seen(summary({ grupos: { esperando: [], falhou: failed, feito: done }, total: 10 }))
    expect(h).toContain('Item 2')
    expect(h).not.toContain('Item 3')
    // Feito recolhido: a contagem enganaria
    expect(h).toContain('See all in the Inbox')
    expect(h).not.toContain('4 more')
  })

  test('Inbox link counts only what is left of the visible groups', () => {
    const five = (type?: Partial<SummaryItem>) => Array.from({ length: 5 }, (_, i) => item(i, type))
    const failed = five({ tipo: 'falha' })
    expect(inboxLabel({ esperando: [], falhou: failed, feito: five() }, false)).toBe('See all in the Inbox')
    expect(inboxLabel({ esperando: [], falhou: failed, feito: five() }, true)).toBe('4 more in the Inbox')
    expect(inboxLabel({ esperando: [], falhou: failed, feito: [] }, false)).toBe('2 more in the Inbox')
    expect(inboxLabel({ esperando: [], falhou: [], feito: [] }, false)).toBe('See all in the Inbox')
  })

  test('with a pending request, the summary gets com-pedido and yields space (#580)', () => {
    const without = seen(summary({ grupos: { esperando: [], falhou: [], feito: [item(1)] }, total: 1 }))
    expect(without).toContain('resumo-volta"')
    expect(without).not.toContain('com-pedido')
    const using = seen(
      summary({
        grupos: { esperando: [item(1, { tipo: 'aprovacao' })], falhou: [], feito: [item(2)] },
        total: 2,
      }),
    )
    expect(using).toContain('resumo-volta com-pedido')
  })

  test('time away without seconds', () => {
    expect(outsideTime(40 * 60_000)).toBe('40 min')
    expect(outsideTime(5 * 3_600_000)).toBe('5 h')
    expect(outsideTime(3 * 86_400_000)).toBe('3 days')
  })

  test('approval leads to the card on Home; conversation leads to the conversation', () => {
    expect(destinationOf('w1', { tela: 'aprovar', aprovacaoId: 'a1' })).toBe('/w/w1')
    expect(destinationOf('w1', undefined)).toBe('/w/w1')
    expect(destinationOf('w1', { tela: 'conversa', conversaId: 'c1', threadId: 't1' })).toBe(
      '/w/w1/c/c1/t/t1',
    )
  })

  test('device: creates a valid id once and reuses it', () => {
    const m = new Map<string, string>()
    const g = {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
    }
    const a = device(g)
    expect(a).toMatch(/^[\w-]{8,64}$/)
    expect(device(g)).toBe(a)
    m.set('broto:dispositivo', '../x')
    expect(device(g)).not.toBe('../x')
  })

  test('Done starts collapsed, with a count; Waiting and Failed open', () => {
    const h = seen(
      summary({
        grupos: {
          esperando: [item(1, { tipo: 'mencao' })],
          falhou: [item(2, { tipo: 'falha' })],
          feito: [item(3)],
        },
        total: 3,
      }),
    )
    expect(h).toContain('Item 1')
    expect(h).toContain('Item 2')
    expect(h).not.toContain('Item 3')
    expect(h).toContain('aria-expanded="false"')
    expect(h).toContain('resumo-volta-icone esperando')
    expect(h).toContain('resumo-volta-icone falhou')
    expect(h).toContain('resumo-volta-icone feito')
  })

  test('approvals are not repeated: they stay in the requests below', () => {
    const r = summary({
      grupos: {
        esperando: [
          item(1, { tipo: 'aprovacao', titulo: 'Pedido A' }),
          item(2, { tipo: 'aprovacao', titulo: 'Pedido B' }),
        ],
        falhou: [],
        feito: [],
      },
      total: 2,
    })
    expect(split(r)).toEqual({ lista: { esperando: [], falhou: [], feito: [] }, aprovacoes: 2 })
    const h = seen(r)
    expect(h).not.toContain('Pedido A')
    expect(h).toContain('Waiting for you')
    expect(h).toContain('in the requests below')
  })

  test('announces only the count, without moving focus', () => {
    const r = summary({ grupos: { esperando: [item(1), item(2)], falhou: [], feito: [item(3)] }, total: 3 })
    expect(rollbackSummaryViewAnnouncement(r)).toBe('3 updates while you were away, 2 waiting for you')
    expect(seen(r)).toContain('role="status"')
    expect(seen(r)).not.toContain('autofocus')
  })
})

describe('summary request per workspace', () => {
  const r = summary({ total: 1, grupos: { esperando: [], falhou: [], feito: [item(1)] } })

  test('mount, unmount before the response and mount again: the summary arrives and the visit is marked once', async () => {
    const c = summaryCache()
    let searches = 0
    let marks = 0
    let drop: (v: RollbackSummary) => void = () => {}
    const search = () => {
      searches++
      return new Promise<RollbackSummary>((ok) => {
        drop = ok
      })
    }
    const first = c.pega('w1', search, () => marks++)
    const second = c.pega('w1', search, () => marks++)
    expect(marks).toBe(0)
    drop(r)
    expect(await second).toBe(r)
    expect(await first).toBe(r)
    expect(searches).toBe(1)
    expect(marks).toBe(1)
  })

  test('failed: does not mark the visit and retries on the next mount', async () => {
    const c = summaryCache()
    let marks = 0
    expect(
      await c.pega(
        'w1',
        () => Promise.reject(new Error('x')),
        () => marks++,
      ),
    ).toBeNull()
    expect(marks).toBe(0)
    expect(
      await c.pega(
        'w1',
        () => Promise.resolve(r),
        () => marks++,
      ),
    ).toBe(r)
    expect(marks).toBe(1)
  })

  test('dismissed does not come back on this page', async () => {
    const c = summaryCache()
    await c.pega(
      'w1',
      () => Promise.resolve(r),
      () => {},
    )
    c.dispensa('w1')
    expect(
      await c.pega(
        'w1',
        () => Promise.resolve(r),
        () => {},
      ),
    ).toBeNull()
  })
})
