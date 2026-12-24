import { describe, expect, it } from 'bun:test'
import type { Agent } from '@broto/types'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Tom } from '../../common/agentSituation'
import { StateBody } from './TopState'

const from = (tom: Tom) =>
  renderToStaticMarkup(<StateBody agente={{ estadoDesde: Date.now() } as Agent} tom={tom} />)

describe('agent status under the name on phones', () => {
  it('says who is waiting and who is working, and nothing otherwise', () => {
    expect(from('atencao')).toContain('waiting for you')
    expect(from('ao-vivo')).toContain('working for')
    expect(from('quieto')).toBe('')
  })
})
