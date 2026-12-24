import { describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { Db } from '@broto/db'
import { VALID_VERDICT_BY_MS } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { noteAuthor, prAuthors, verdictQuery } from './prAuthorship'
import { faltaVeredito } from './verifyPr'

const seed = (db: Db) => {
  const p = db.createPerson('v@b.c', 'Ana', 'x')
  const w = db.createWorkspace('Time', p.id)
  return { p, w }
}

const verdict = (workspaceId: string, verifierId: string, approved: boolean, patchId = 'p1') => ({
  workspaceId,
  repositorio: 'Time/App',
  numero: 3,
  ramo: 'feat/x',
  patchId,
  sha: 'a'.repeat(40),
  verificadorId: verifierId,
  verificador: verifierId,
  aprovado: approved,
  motivo: approved ? 'faz o que diz' : 'muda o que não diz',
  auditoria: 'src/a.ts muda o texto',
  prova: 'rodei os testes',
})

describe('authorship and verdicts in the database', () => {
  test("whoever prepares, opens or checks as author is the author; the author's verdict does not count", () => {
    const db = new Db()
    const { w } = seed(db)
    noteAuthor(db, 'created_branch', {
      workspaceId: w.id,
      repositorio: 'Time/App',
      agenteId: 'teo',
      ramo: 'feat/x',
    })
    noteAuthor(db, 'checked', {
      workspaceId: w.id,
      repositorio: 'time/app',
      agenteId: 'caio',
      ramo: 'feat/y',
      patchId: 'p1',
    })
    noteAuthor(db, 'opened_pr', { workspaceId: w.id, repositorio: 'time/app', agenteId: 'sem-lugar' })
    expect([...prAuthors(db, 'time/app', ['feat/x'], null)]).toEqual(['teo'])
    expect(prAuthors(db, 'TIME/APP', ['outro'], 'p1').has('caio')).toBe(true)
    expect(prAuthors(db, 'time/app', [], null).size).toBe(0)
    const authors = prAuthors(db, 'time/app', ['feat/x'], 'p1')
    const now = Date.now()
    expect(verdictQuery(db, w.id, 'time/app', 'p1', authors, now)).toEqual({
      ok: false,
      falta: 'nenhum',
    })
    db.notePrVerdict(verdict(w.id, 'teo', true), now)
    expect(verdictQuery(db, w.id, 'time/app', 'p1', authors, now)).toMatchObject({ falta: 'autor' })
    db.notePrVerdict(verdict(w.id, 'bia', false), now + 1)
    expect(verdictQuery(db, w.id, 'time/app', 'p1', authors, now + 1)).toMatchObject({
      falta: 'reprovado',
    })
    db.notePrVerdict(verdict(w.id, 'bia', true), now + 2)
    expect(verdictQuery(db, w.id, 'time/app', 'p1', authors, now + 2)).toMatchObject({ ok: true })
    expect(verdictQuery(db, w.id, 'time/app', 'p2', authors, now + 2)).toMatchObject({
      falta: 'nenhum',
    })
    expect(verdictQuery(db, w.id, 'time/app', 'p1', authors, now + 2 + VALID_VERDICT_BY_MS)).toMatchObject({
      falta: 'nenhum',
    })
  })

  test('a verdict given on another team does not count here', () => {
    const db = new Db()
    const { p, w } = seed(db)
    const other = db.createWorkspace('Outro', p.id)
    db.notePrVerdict(verdict(other.id, 'bia', true))
    expect(verdictQuery(db, w.id, 'time/app', 'p1', new Set())).toMatchObject({ falta: 'nenhum' })
  })

  test('guarda auditoria, prova e validade de 6 horas', () => {
    const db = new Db()
    const { w } = seed(db)
    const v = db.notePrVerdict(verdict(w.id, 'bia', true), 1000)
    expect(v).toMatchObject({
      repositorio: 'time/app',
      auditoria: 'src/a.ts muda o texto',
      prova: 'rodei os testes',
      valeAte: 1000 + VALID_VERDICT_BY_MS,
      aprovado: true,
    })
    expect(db.recentVerdicts(w.id, 0)).toHaveLength(1)
  })
})

describe('depois de reiniciar', () => {
  test('a new engine reading the same database sees the authorship and the verdict', () => {
    const folder = temporaryFolder('broto-veredito-')
    const file = join(folder, 'broto.db')
    try {
      const before = new Db(file)
      const { w } = seed(before)
      noteAuthor(before, 'created_branch', {
        workspaceId: w.id,
        repositorio: 'time/app',
        agenteId: 'teo',
        ramo: 'feat/x',
      })
      before.notePrVerdict(verdict(w.id, 'bia', true))
      before.close()

      const after = new Db(file)
      expect(prAuthors(after, 'time/app', ['feat/x'], null).has('teo')).toBe(true)
      const request = {
        db: after,
        workspaceId: w.id,
        repositorio: 'time/app',
        ramo: 'feat/x',
        nivel: 3,
        chamar: 'Chame a pessoa.',
        pr: { patchId: 'p1', ramo: 'feat/x', numero: 3 },
      }
      expect(faltaVeredito({ ...request, agente: 'caio' })).toBeNull()
      expect(faltaVeredito({ ...request, agente: 'bia' })?.texto).toContain('whoever wrote the PR')
      expect(
        faltaVeredito({ ...request, pr: { ...request.pr, patchId: 'p2' }, agente: 'caio' })?.texto,
      ).toContain('another agent must verify')
      expect(
        faltaVeredito({ ...request, pr: { ...request.pr, patchId: null }, agente: 'caio' })?.texto,
      ).toContain('could not read the PR diff')
      after.close()
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })
})
