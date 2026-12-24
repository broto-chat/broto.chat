import { describe, expect, test } from 'bun:test'
import { checkSignature, DeclinedSignature, type Executor, teamIdOf, teamRequirement } from './appSignature'

const TIME = 'ABCDE12345'
const OTHER = 'ZZZZZ99999'

interface App {
  team?: string
  /** the signature checks out (`--verify --deep --strict`) */
  integro?: boolean
  /** Gatekeeper accepts (notarized) */
  notarizado?: boolean
}

/** Simulates codesign and spctl for two apps: the current and the new one. Records what was called. */
function simulador(apps: Record<string, App>) {
  const calls: string[] = []
  const exec: Executor = async (cmd, args) => {
    calls.push(`${cmd} ${args.join(' ')}`)
    const app = apps[args.at(-1) as string] ?? {}
    if (cmd === 'spctl') return { codigo: app.notarizado ? 0 : 3, texto: '' }
    if (args[0] === '-dv') {
      const team = app.team ?? 'not set'
      return { codigo: 0, texto: `Executable=/x\nIdentifier=chat.broto\nTeamIdentifier=${team}\n` }
    }
    if (app.integro === false) return { codigo: 1, texto: 'invalid signature' }
    const r = args.indexOf('-R')
    if (r >= 0 && args[r + 1] !== teamRequirement(app.team ?? '-')) return { codigo: 3, texto: '' }
    return { codigo: 0, texto: '' }
  }
  return { exec, chamadas: calls }
}

const check = (current: App, fresh: App, fixedTeam = TIME) => {
  const s = simulador({ '/atual.app': current, '/novo.app': fresh })
  return { ...s, r: checkSignature('/novo.app', '/atual.app', { exec: s.exec, teamFixo: fixedTeam }) }
}

describe('teamIdDe', () => {
  test('reads the Team ID and treats ad-hoc as no team', async () => {
    const { exec } = simulador({ '/a.app': { team: TIME }, '/b.app': {} })
    expect(await teamIdOf('/a.app', exec)).toBe(TIME)
    expect(await teamIdOf('/b.app', exec)).toBeNull()
  })
  test('with no signature or a team in the wrong format, there is no team', async () => {
    const withoutSignature: Executor = async () => ({ codigo: 1, texto: 'code object is not signed at all' })
    expect(await teamIdOf('/a.app', withoutSignature)).toBeNull()
    const estranho: Executor = async () => ({ codigo: 0, texto: 'TeamIdentifier=abc"; x' })
    expect(await teamIdOf('/a.app', estranho)).toBeNull()
  })
})

describe('confereAssinatura', () => {
  test('ad-hoc to ad-hoc is still accepted, after --verify', async () => {
    const { r, chamadas } = check({}, {})
    expect(await r).toEqual({ teamId: null })
    expect(chamadas[0]).toBe('codesign --verify --deep --strict /novo.app')
  })

  test('rejects an app with a broken signature', async () => {
    await expect(check({}, { integro: false }).r).rejects.toThrow(DeclinedSignature)
  })

  test('same team, notarized: accepts (the update keeps the signature)', async () => {
    const { r, chamadas } = check({ team: TIME }, { team: TIME, notarizado: true })
    expect(await r).toEqual({ teamId: TIME })
    expect(chamadas).toContain(`codesign --verify --deep --strict -R ${teamRequirement(TIME)} /novo.app`)
    expect(chamadas).toContain('spctl --assess --type execute /novo.app')
  })

  test('never downgrades: with a team on the current one, rejects the new ad-hoc', async () => {
    await expect(check({ team: TIME }, {}).r).rejects.toThrow('lacks the')
  })

  test('rejects another team, even notarized', async () => {
    await expect(check({ team: TIME }, { team: OTHER, notarizado: true }).r).rejects.toThrow(
      'another developer',
    )
  })

  test('rejects the same team without notarization', async () => {
    await expect(check({ team: TIME }, { team: TIME, notarizado: false }).r).rejects.toThrow('notarized')
  })

  test('transition: ad-hoc accepts the first version with the team fixed in the code', async () => {
    expect(await check({}, { team: TIME, notarizado: true }).r).toEqual({ teamId: TIME })
  })

  test('transition: ad-hoc rejects a team that is not the broto.chat one', async () => {
    await expect(check({}, { team: OTHER, notarizado: true }).r).rejects.toThrow('another developer')
  })

  test('transition: with no team fixed in the code, no version with a team passes', async () => {
    await expect(check({}, { team: TIME, notarizado: true }, '').r).rejects.toThrow(DeclinedSignature)
  })
})
