import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { ApprovalView } from './ApprovalCard'

const base = {
  id: 'a1',
  workspaceId: 'w',
  execucaoId: 'e',
  agenteId: 'g',
  conversaId: null,
  ferramenta: 'x',
  argumentos: {},
  titulo: 'Enviar o e-mail',
  resumo: 'SEGREDO-123',
  risco: 'low',
  motivo: '',
  liberavel: false,
  estado: 'approved',
  decididaPor: null,
  decididaEm: 1,
  criadoEm: 0,
} as never

describe('CartaoAprovacao', () => {
  test('shows badge, title, trail and the collapsed detail', () => {
    const h = renderToStaticMarkup(<ApprovalView ap={base} />)
    expect(h).toContain('Approved')
    expect(h).toContain('Enviar o e-mail')
    expect(h).toContain('See what was done')
  })
  test('vault request never shows the summary or the arguments', () => {
    const approval = {
      ...(base as object),
      ferramenta: 'vault_request',
      argumentos: { nome: 'X', valor: 'SEGREDO-9' },
    }
    const h = renderToStaticMarkup(<ApprovalView ap={approval as never} />)
    expect(h).not.toContain('SEGREDO')
    expect(h).not.toContain('See what')
  })
  test('expired says nobody replied, instead of a refusal, and offers to ask again', () => {
    const approval = { ...(base as object), estado: 'expired' } as never
    const h = renderToStaticMarkup(<ApprovalView ap={approval} askAgain={() => {}} />)
    expect(h).toContain('Expired')
    expect(h).toContain('No reply in time')
    expect(h).toContain('Ask again')
    expect(h).not.toContain('Declined')
  })
  test('says where the person decided when it was away from the app', () => {
    const approval = { ...(base as object), decididaPor: 'p', decididaOnde: 'phone' } as never
    expect(renderToStaticMarkup(<ApprovalView ap={approval} quem="Marina" />)).toContain(
      'Approved by Marina on the phone',
    )
  })
  test('pending does not render', () => {
    expect(
      renderToStaticMarkup(<ApprovalView ap={{ ...(base as object), estado: 'pending' } as never} />),
    ).toBe('')
  })
})
