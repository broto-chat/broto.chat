/** ADR 0082: o ambiente dos comandos do agente e o que a máquina conta ter. */
import { describe, expect, test } from 'bun:test'
import { ambienteDoAgente, programasInstalados } from './ambiente'

describe('ambienteDoAgente', () => {
  test('na máquina do agente: HOME, npm -g e PATH na pasta dele, sem variáveis do processo', () => {
    process.env.BROTO_TOKEN = 'segredo'
    const e = ambienteDoAgente({ pasta: '/dados/a1', computador: false, display: 3, extra: { CHAVE: 'x' } })
    expect(e.HOME).toBe('/dados/a1')
    expect(e.NPM_CONFIG_PREFIX).toBe('/dados/a1/.npm-global')
    expect(e.PATH?.startsWith('/dados/a1/.npm-global/bin:/dados/a1/.local/bin:/dados/a1/.bun/bin')).toBe(true)
    expect(e.COREPACK_ENABLE_DOWNLOAD_PROMPT).toBe('0')
    expect(e.DISPLAY).toBe(':3')
    expect(e.CHAVE).toBe('x')
    expect(e.BROTO_TOKEN).toBeUndefined()
    delete process.env.BROTO_TOKEN
  })
  test('no computador da pessoa, HOME e PATH continuam os dela', () => {
    const e = ambienteDoAgente({ pasta: '/p', computador: true, display: null })
    expect(e.HOME).toBe(process.env.HOME as string)
    expect(e.NPM_CONFIG_PREFIX).toBeUndefined()
    expect(e.DISPLAY).toBeUndefined()
  })
  test('sem LANG no processo, os comandos rodam em UTF-8, e um LANG que veio é mantido', () => {
    const antes = process.env.LANG
    delete process.env.LANG
    const sem = ambienteDoAgente({ pasta: '/p', computador: true, display: null })
    expect(sem.LANG).toMatch(/UTF-8$/)
    process.env.LANG = 'pt_BR.UTF-8'
    expect(ambienteDoAgente({ pasta: '/p', computador: false, display: null }).LANG).toBe('pt_BR.UTF-8')
    if (antes === undefined) delete process.env.LANG
    else process.env.LANG = antes
  })
})

test('programasInstalados acha pelo menos o bun e o git', () => {
  const p = programasInstalados()
  expect(p).toContain('bun')
  expect(p).toContain('git')
  for (const x of p) expect(x).toMatch(/^[\w.+ ()-]{1,30}$/)
})
