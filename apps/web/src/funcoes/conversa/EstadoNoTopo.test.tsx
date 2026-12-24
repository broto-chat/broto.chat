import { describe, expect, it } from 'bun:test'
import type { Agent } from '@broto/types'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Tom } from '../../comum/situacaoDoAgente'
import { CorpoDoEstado } from './EstadoNoTopo'

const de = (tom: Tom) =>
  renderToStaticMarkup(<CorpoDoEstado agente={{ estadoDesde: Date.now() } as Agent} tom={tom} />)

describe('agent status under the name on phones', () => {
  it('says who is waiting and who is working, and nothing otherwise', () => {
    expect(de('atencao')).toContain('waiting for you')
    expect(de('ao-vivo')).toContain('working for')
    expect(de('quieto')).toBe('')
  })
})
