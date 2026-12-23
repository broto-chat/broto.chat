import { describe, expect, test } from 'bun:test'
import { Banco } from '@broto/db'
import { contractNudge, recordProposed, SUGGEST_AGAIN_AFTER_MS } from './contractNudge'

const db = new Banco()
const p = db.criaPessoa('n@b.c', 'Ana', 'x')
const w = db.criaWorkspace('Time', p.id)
const quem = { workspaceId: w.id, agenteId: 'a1', agenteNome: 'Lia', execucaoId: 'e1' }

describe('a repository without a contract is brought up once', () => {
  test('the first time says to open a separate contract PR, then it stays quiet', () => {
    const t = contractNudge(db, quem, 'Time/App')
    expect(t).toContain('Time/App has no project contract')
    expect(t).toContain('propose_contract')
    expect(t).toContain('never mixed into a task PR')
    expect(contractNudge(db, quem, 'time/app')).toBe('')
    expect(contractNudge(db, quem, 'time/outro')).toContain('time/outro has no project contract')
  })

  test('ignored, it comes back after a week; once proposed, never again', () => {
    const depois = Date.now() + SUGGEST_AGAIN_AFTER_MS + 1000
    expect(contractNudge(db, quem, 'time/app', depois)).toContain('no project contract')
    recordProposed(db, quem, 'Time/App')
    expect(contractNudge(db, quem, 'time/app', depois + 2 * SUGGEST_AGAIN_AFTER_MS)).toBe('')
  })

  test('each workspace keeps its own memory', () => {
    const outro = db.criaWorkspace('Outro', p.id)
    expect(contractNudge(db, { ...quem, workspaceId: outro.id }, 'time/app')).toContain('no project contract')
  })
})
