/** ADR 0082: o ambiente dos comandos do agente e o que a máquina conta ter. */
import { describe, expect, test } from 'bun:test'
import { agentEnvironment, installedPrograms } from './environment'

describe('ambienteDoAgente', () => {
  test('on the agent machine: HOME, npm -g and PATH in its folder, without process variables', () => {
    process.env.BROTO_TOKEN = 'segredo'
    const e = agentEnvironment({ pasta: '/dados/a1', computador: false, display: 3, extra: { CHAVE: 'x' } })
    expect(e.HOME).toBe('/dados/a1')
    expect(e.NPM_CONFIG_PREFIX).toBe('/dados/a1/.npm-global')
    expect(e.PATH?.startsWith('/dados/a1/.npm-global/bin:/dados/a1/.local/bin:/dados/a1/.bun/bin')).toBe(true)
    expect(e.COREPACK_ENABLE_DOWNLOAD_PROMPT).toBe('0')
    expect(e.DISPLAY).toBe(':3')
    expect(e.CHAVE).toBe('x')
    expect(e.BROTO_TOKEN).toBeUndefined()
    delete process.env.BROTO_TOKEN
  })
  test("on the person's computer, HOME and PATH stay theirs", () => {
    const e = agentEnvironment({ pasta: '/p', computador: true, display: null })
    expect(e.HOME).toBe(process.env.HOME as string)
    expect(e.NPM_CONFIG_PREFIX).toBeUndefined()
    expect(e.DISPLAY).toBeUndefined()
  })
  test('without LANG in the process, commands run in UTF-8, and a LANG that was set is kept', () => {
    const before = process.env.LANG
    delete process.env.LANG
    const without = agentEnvironment({ pasta: '/p', computador: true, display: null })
    expect(without.LANG).toMatch(/UTF-8$/)
    process.env.LANG = 'pt_BR.UTF-8'
    expect(agentEnvironment({ pasta: '/p', computador: false, display: null }).LANG).toBe('pt_BR.UTF-8')
    if (before === undefined) delete process.env.LANG
    else process.env.LANG = before
  })
})

test('programasInstalados finds at least bun and git', () => {
  const p = installedPrograms()
  expect(p).toContain('bun')
  expect(p).toContain('git')
  for (const x of p) expect(x).toMatch(/^[\w.+ ()-]{1,30}$/)
})
