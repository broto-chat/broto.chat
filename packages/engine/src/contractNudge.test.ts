import { describe, expect, test } from 'bun:test'
import { Db } from '@broto/db'
import { contractNudge, recordProposed, SUGGEST_AGAIN_AFTER_MS } from './contractNudge'

const db = new Db()
const p = db.createPerson('n@b.c', 'Ana', 'x')
const w = db.createWorkspace('Time', p.id)
const who = { workspaceId: w.id, agenteId: 'a1', agenteNome: 'Lia', execucaoId: 'e1' }

describe('a repository without a contract is brought up once', () => {
  test('the first time says to open a separate contract PR, then it stays quiet', () => {
    const t = contractNudge(db, who, 'Time/App')
    expect(t).toContain('Time/App has no project contract')
    expect(t).toContain('propose_contract')
    expect(t).toContain('never mixed into a task PR')
    expect(contractNudge(db, who, 'time/app')).toBe('')
    expect(contractNudge(db, who, 'time/outro')).toContain('time/outro has no project contract')
  })

  test('ignored, it comes back after a week; once proposed, never again', () => {
    const after = Date.now() + SUGGEST_AGAIN_AFTER_MS + 1000
    expect(contractNudge(db, who, 'time/app', after)).toContain('no project contract')
    recordProposed(db, who, 'Time/App')
    expect(contractNudge(db, who, 'time/app', after + 2 * SUGGEST_AGAIN_AFTER_MS)).toBe('')
  })

  test('each workspace keeps its own memory', () => {
    const other = db.createWorkspace('Outro', p.id)
    expect(contractNudge(db, { ...who, workspaceId: other.id }, 'time/app')).toContain('no project contract')
  })
})
