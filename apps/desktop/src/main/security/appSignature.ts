import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { tr } from '../i18n'

export const TEAM_ID_BROTO = ''

export interface Output {
  codigo: number
  texto: string
}
export type Executor = (cmd: string, args: string[]) => Promise<Output>

export const execute: Executor = (cmd, args) =>
  new Promise((ok) =>
    execFile(cmd, args, { timeout: 120_000 }, (e, output, error) =>
      ok({ codigo: e ? (typeof e.code === 'number' ? e.code : 1) : 0, texto: `${output}${error}` }),
    ),
  )

export async function teamIdOf(app: string, exec: Executor = execute): Promise<string | null> {
  const r = await exec('codesign', ['-dv', '--verbose=2', app])
  if (r.codigo !== 0) return null
  const id = /^TeamIdentifier=(.+)$/m.exec(r.texto)?.[1]?.trim()
  return id && id !== 'not set' && /^[A-Z0-9]{10}$/.test(id) ? id : null
}

let adhoc: Promise<boolean> | null = null
export const isAdhocApp = () => {
  adhoc ??=
    process.platform === 'darwin'
      ? teamIdOf(join(process.execPath, '..', '..', '..')).then((id) => id === null)
      : Promise.resolve(false)
  return adhoc
}

export const teamRequirement = (teamId: string) =>
  '=anchor apple generic' +
  ' and certificate 1[field.1.2.840.113635.100.6.2.6] exists' +
  ' and certificate leaf[field.1.2.840.113635.100.6.1.13] exists' +
  ` and certificate leaf[subject.OU] = "${teamId}"`

export class DeclinedSignature extends Error {}

export async function checkSignature(
  fresh: string,
  current: string,
  { exec = execute, teamFixo = TEAM_ID_BROTO }: { exec?: Executor; teamFixo?: string } = {},
): Promise<{ teamId: string | null }> {
  const verify = await exec('codesign', ['--verify', '--deep', '--strict', fresh])
  if (verify.codigo !== 0) throw new DeclinedSignature(tr('sig.app.bad'))

  const currentTeam = await teamIdOf(current, exec)
  const newTeam = await teamIdOf(fresh, exec)
  if (!newTeam) {
    if (currentTeam) throw new DeclinedSignature(tr('sig.app.noTeam'))
    return { teamId: null }
  }

  const expected = currentTeam ?? teamFixo
  if (!expected || newTeam !== expected) throw new DeclinedSignature(tr('sig.app.otherDev'))
  const requirement = await exec('codesign', [
    '--verify',
    '--deep',
    '--strict',
    '-R',
    teamRequirement(expected),
    fresh,
  ])
  if (requirement.codigo !== 0) throw new DeclinedSignature(tr('sig.app.noApple'))
  const gatekeeper = await exec('spctl', ['--assess', '--type', 'execute', fresh])
  if (gatekeeper.codigo !== 0) throw new DeclinedSignature(tr('sig.app.notNotarized'))
  return { teamId: newTeam }
}
