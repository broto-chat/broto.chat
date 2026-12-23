import { describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { Banco } from '@broto/db'
import { VEREDITO_VALE_POR_MS } from '@broto/tipos'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { anotaAutor, autoresDoPr, consultaVeredito } from './autoriaPr'
import { faltaVeredito } from './verificarPr'

const semente = (db: Banco) => {
  const p = db.criaPessoa('v@b.c', 'Ana', 'x')
  const w = db.criaWorkspace('Time', p.id)
  return { p, w }
}

const veredito = (workspaceId: string, verificadorId: string, aprovado: boolean, patchId = 'p1') => ({
  workspaceId,
  repositorio: 'Time/App',
  numero: 3,
  ramo: 'feat/x',
  patchId,
  sha: 'a'.repeat(40),
  verificadorId,
  verificador: verificadorId,
  aprovado,
  motivo: aprovado ? 'faz o que diz' : 'muda o que não diz',
  auditoria: 'src/a.ts muda o texto',
  prova: 'rodei os testes',
})

describe('authorship and verdicts in the database', () => {
  test("whoever prepares, opens or checks as author is the author; the author's verdict does not count", () => {
    const db = new Banco()
    const { w } = semente(db)
    anotaAutor(db, 'created_branch', {
      workspaceId: w.id,
      repositorio: 'Time/App',
      agenteId: 'teo',
      ramo: 'feat/x',
    })
    anotaAutor(db, 'checked', {
      workspaceId: w.id,
      repositorio: 'time/app',
      agenteId: 'caio',
      ramo: 'feat/y',
      patchId: 'p1',
    })
    anotaAutor(db, 'opened_pr', { workspaceId: w.id, repositorio: 'time/app', agenteId: 'sem-lugar' })
    expect([...autoresDoPr(db, 'time/app', ['feat/x'], null)]).toEqual(['teo'])
    expect(autoresDoPr(db, 'TIME/APP', ['outro'], 'p1').has('caio')).toBe(true)
    expect(autoresDoPr(db, 'time/app', [], null).size).toBe(0)
    const autores = autoresDoPr(db, 'time/app', ['feat/x'], 'p1')
    const agora = Date.now()
    expect(consultaVeredito(db, w.id, 'time/app', 'p1', autores, agora)).toEqual({
      ok: false,
      falta: 'nenhum',
    })
    db.anotaVereditoPr(veredito(w.id, 'teo', true), agora)
    expect(consultaVeredito(db, w.id, 'time/app', 'p1', autores, agora)).toMatchObject({ falta: 'autor' })
    db.anotaVereditoPr(veredito(w.id, 'bia', false), agora + 1)
    expect(consultaVeredito(db, w.id, 'time/app', 'p1', autores, agora + 1)).toMatchObject({
      falta: 'reprovado',
    })
    db.anotaVereditoPr(veredito(w.id, 'bia', true), agora + 2)
    expect(consultaVeredito(db, w.id, 'time/app', 'p1', autores, agora + 2)).toMatchObject({ ok: true })
    expect(consultaVeredito(db, w.id, 'time/app', 'p2', autores, agora + 2)).toMatchObject({
      falta: 'nenhum',
    })
    expect(
      consultaVeredito(db, w.id, 'time/app', 'p1', autores, agora + 2 + VEREDITO_VALE_POR_MS),
    ).toMatchObject({ falta: 'nenhum' })
  })

  test('a verdict given on another team does not count here', () => {
    const db = new Banco()
    const { p, w } = semente(db)
    const outro = db.criaWorkspace('Outro', p.id)
    db.anotaVereditoPr(veredito(outro.id, 'bia', true))
    expect(consultaVeredito(db, w.id, 'time/app', 'p1', new Set())).toMatchObject({ falta: 'nenhum' })
  })

  test('guarda auditoria, prova e validade de 6 horas', () => {
    const db = new Banco()
    const { w } = semente(db)
    const v = db.anotaVereditoPr(veredito(w.id, 'bia', true), 1000)
    expect(v).toMatchObject({
      repositorio: 'time/app',
      auditoria: 'src/a.ts muda o texto',
      prova: 'rodei os testes',
      valeAte: 1000 + VEREDITO_VALE_POR_MS,
      aprovado: true,
    })
    expect(db.vereditosRecentes(w.id, 0)).toHaveLength(1)
  })
})

describe('depois de reiniciar', () => {
  test('a new engine reading the same database sees the authorship and the verdict', () => {
    const pasta = pastaTemporaria('broto-veredito-')
    const arquivo = join(pasta, 'broto.db')
    try {
      const antes = new Banco(arquivo)
      const { w } = semente(antes)
      anotaAutor(antes, 'created_branch', {
        workspaceId: w.id,
        repositorio: 'time/app',
        agenteId: 'teo',
        ramo: 'feat/x',
      })
      antes.anotaVereditoPr(veredito(w.id, 'bia', true))
      antes.fecha()

      const depois = new Banco(arquivo)
      expect(autoresDoPr(depois, 'time/app', ['feat/x'], null).has('teo')).toBe(true)
      const pedido = {
        db: depois,
        workspaceId: w.id,
        repositorio: 'time/app',
        ramo: 'feat/x',
        nivel: 3,
        chamar: 'Chame a pessoa.',
        pr: { patchId: 'p1', ramo: 'feat/x', numero: 3 },
      }
      expect(faltaVeredito({ ...pedido, agente: 'caio' })).toBeNull()
      expect(faltaVeredito({ ...pedido, agente: 'bia' })?.texto).toContain('whoever wrote the PR')
      expect(
        faltaVeredito({ ...pedido, pr: { ...pedido.pr, patchId: 'p2' }, agente: 'caio' })?.texto,
      ).toContain('another agent must verify')
      expect(
        faltaVeredito({ ...pedido, pr: { ...pedido.pr, patchId: null }, agente: 'caio' })?.texto,
      ).toContain('could not read the PR diff')
      depois.fecha()
    } finally {
      rmSync(pasta, { recursive: true, force: true })
    }
  })
})
