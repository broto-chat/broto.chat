import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

export const ROUND_PREFIX = 'broto-testes-'

const KEYS = ['TMPDIR', 'TMP', 'TEMP'] as const

const alive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM'
  }
}

export const deadRounds = (names: string[], isAlive: (pid: number) => boolean) =>
  names.filter((name) => {
    const pid = new RegExp(`^${ROUND_PREFIX}(\\d+)-`).exec(name)?.[1]
    return pid !== undefined && !isAlive(Number(pid))
  })

export function openRound(base: string, isAlive = alive) {
  for (const name of deadRounds(readdirSync(base), isAlive))
    rmSync(join(base, name), { recursive: true, force: true })
  const folder = mkdtempSync(join(base, `${ROUND_PREFIX}${process.pid}-`))
  const before = KEYS.map((key) => [key, process.env[key]] as const)
  for (const key of KEYS) process.env[key] = folder
  const close = () => {
    for (const [key, value] of before) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    rmSync(folder, { recursive: true, force: true })
  }
  return { pasta: folder, fecha: close }
}
