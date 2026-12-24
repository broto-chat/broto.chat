import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { RollbackSummary, SummaryItem } from '../../cliente/api'
import {
  anuncio,
  destinoDe,
  dispositivo,
  ResumoDeVoltaVista,
  rotuloCaixa,
  separa,
  tempoFora,
} from './ResumoDeVoltaVista'
import { cacheDeResumo } from './resumoCache'

const item = (n: number, p: Partial<SummaryItem> = {}): SummaryItem => ({
  chave: `k${n}`,
  tipo: 'entrega',
  titulo: `Item ${n}`,
  autor: 'Davi',
  em: Date.now() - 60_000,
  ...p,
})
const resumo = (p: Partial<RollbackSummary> = {}): RollbackSummary => ({
  mostrar: true,
  fora: 3 * 3_600_000,
  grupos: { esperando: [], falhou: [], feito: [] },
  total: 0,
  ...p,
})
const vista = (r: RollbackSummary) =>
  renderToStaticMarkup(
    <ResumoDeVoltaVista resumo={r} aoAbrir={() => {}} aoVerCaixa={() => {}} aoDispensar={() => {}} />,
  )

describe('welcome-back summary (#292)', () => {
  test('nothing to show, does not appear', () => {
    expect(vista(resumo({ mostrar: false }))).toBe('')
    expect(vista(resumo({ total: 0 }))).toBe('')
  })

  test('groups with text and icon, only those with items', () => {
    const h = vista(
      resumo({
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
    const feito = Array.from({ length: 5 }, (_, i) => item(i))
    const falhou = Array.from({ length: 5 }, (_, i) => item(i, { tipo: 'falha' }))
    const h = vista(resumo({ grupos: { esperando: [], falhou, feito }, total: 10 }))
    expect(h).toContain('Item 2')
    expect(h).not.toContain('Item 3')
    // Feito recolhido: a contagem enganaria
    expect(h).toContain('See all in the Inbox')
    expect(h).not.toContain('4 more')
  })

  test('Inbox link counts only what is left of the visible groups', () => {
    const cinco = (tipo?: Partial<SummaryItem>) => Array.from({ length: 5 }, (_, i) => item(i, tipo))
    const falhou = cinco({ tipo: 'falha' })
    expect(rotuloCaixa({ esperando: [], falhou, feito: cinco() }, false)).toBe('See all in the Inbox')
    expect(rotuloCaixa({ esperando: [], falhou, feito: cinco() }, true)).toBe('4 more in the Inbox')
    expect(rotuloCaixa({ esperando: [], falhou, feito: [] }, false)).toBe('2 more in the Inbox')
    expect(rotuloCaixa({ esperando: [], falhou: [], feito: [] }, false)).toBe('See all in the Inbox')
  })

  test('with a pending request, the summary gets com-pedido and yields space (#580)', () => {
    const sem = vista(resumo({ grupos: { esperando: [], falhou: [], feito: [item(1)] }, total: 1 }))
    expect(sem).toContain('resumo-volta"')
    expect(sem).not.toContain('com-pedido')
    const com = vista(
      resumo({
        grupos: { esperando: [item(1, { tipo: 'aprovacao' })], falhou: [], feito: [item(2)] },
        total: 2,
      }),
    )
    expect(com).toContain('resumo-volta com-pedido')
  })

  test('time away without seconds', () => {
    expect(tempoFora(40 * 60_000)).toBe('40 min')
    expect(tempoFora(5 * 3_600_000)).toBe('5 h')
    expect(tempoFora(3 * 86_400_000)).toBe('3 days')
  })

  test('approval leads to the card on Home; conversation leads to the conversation', () => {
    expect(destinoDe('w1', { tela: 'aprovar', aprovacaoId: 'a1' })).toBe('/w/w1')
    expect(destinoDe('w1', undefined)).toBe('/w/w1')
    expect(destinoDe('w1', { tela: 'conversa', conversaId: 'c1', threadId: 't1' })).toBe('/w/w1/c/c1/t/t1')
  })

  test('device: creates a valid id once and reuses it', () => {
    const m = new Map<string, string>()
    const g = {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
    }
    const a = dispositivo(g)
    expect(a).toMatch(/^[\w-]{8,64}$/)
    expect(dispositivo(g)).toBe(a)
    m.set('broto:dispositivo', '../x')
    expect(dispositivo(g)).not.toBe('../x')
  })

  test('Done starts collapsed, with a count; Waiting and Failed open', () => {
    const h = vista(
      resumo({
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
    const r = resumo({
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
    expect(separa(r)).toEqual({ lista: { esperando: [], falhou: [], feito: [] }, aprovacoes: 2 })
    const h = vista(r)
    expect(h).not.toContain('Pedido A')
    expect(h).toContain('Waiting for you')
    expect(h).toContain('in the requests below')
  })

  test('announces only the count, without moving focus', () => {
    const r = resumo({ grupos: { esperando: [item(1), item(2)], falhou: [], feito: [item(3)] }, total: 3 })
    expect(anuncio(r)).toBe('3 updates while you were away, 2 waiting for you')
    expect(vista(r)).toContain('role="status"')
    expect(vista(r)).not.toContain('autofocus')
  })
})

describe('summary request per workspace', () => {
  const r = resumo({ total: 1, grupos: { esperando: [], falhou: [], feito: [item(1)] } })

  test('mount, unmount before the response and mount again: the summary arrives and the visit is marked once', async () => {
    const c = cacheDeResumo()
    let buscas = 0
    let marcas = 0
    let solta: (v: RollbackSummary) => void = () => {}
    const busca = () => {
      buscas++
      return new Promise<RollbackSummary>((ok) => {
        solta = ok
      })
    }
    const primeira = c.pega('w1', busca, () => marcas++)
    const segunda = c.pega('w1', busca, () => marcas++)
    expect(marcas).toBe(0)
    solta(r)
    expect(await segunda).toBe(r)
    expect(await primeira).toBe(r)
    expect(buscas).toBe(1)
    expect(marcas).toBe(1)
  })

  test('failed: does not mark the visit and retries on the next mount', async () => {
    const c = cacheDeResumo()
    let marcas = 0
    expect(
      await c.pega(
        'w1',
        () => Promise.reject(new Error('x')),
        () => marcas++,
      ),
    ).toBeNull()
    expect(marcas).toBe(0)
    expect(
      await c.pega(
        'w1',
        () => Promise.resolve(r),
        () => marcas++,
      ),
    ).toBe(r)
    expect(marcas).toBe(1)
  })

  test('dismissed does not come back on this page', async () => {
    const c = cacheDeResumo()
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
