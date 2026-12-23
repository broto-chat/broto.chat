import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// The final image does not run as root (#461): non-root `USER` after the last FROM, and /dados owned by `bun`.
const dockerfile = readFileSync(join(import.meta.dir, '..', 'Dockerfile'), 'utf8')
const linhas = dockerfile
  .split('\n')
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith('#'))
const ultimoFrom = linhas.map((l) => l.startsWith('FROM ')).lastIndexOf(true)
const final = linhas.slice(ultimoFrom)

test('the final image runs as an unprivileged user', () => {
  const users = final.filter((l) => l.startsWith('USER '))
  expect(users.length).toBeGreaterThan(0)
  const ultimo = users[users.length - 1]?.split(/\s+/)[1] ?? ''
  expect(['root', '0', '0:0', 'root:root']).not.toContain(ultimo)
})

test('/dados belongs to the user before VOLUME and USER comes after the chown', () => {
  const iChown = final.findIndex((l) => /chown .*\/dados/.test(l))
  const iVolume = final.findIndex((l) => l.startsWith('VOLUME '))
  const iUser = final.findIndex((l) => l.startsWith('USER '))
  expect(iChown).toBeGreaterThanOrEqual(0)
  expect(iChown).toBeLessThan(iVolume)
  expect(iChown).toBeLessThan(iUser)
})

test('the healthcheck and the command stay in the final image', () => {
  expect(final.some((l) => l.startsWith('HEALTHCHECK'))).toBe(true)
  expect(final.some((l) => l.startsWith('CMD '))).toBe(true)
})

test('git, gh and Node go in as root, before USER, for the commands of the agents (ADR 0135)', () => {
  const iApt = final.findIndex((l) => l.startsWith('RUN apt-get update'))
  const iUser = final.findIndex((l) => l.startsWith('USER '))
  expect(iApt).toBeGreaterThanOrEqual(0)
  expect(iApt).toBeLessThan(iUser)
  expect(dockerfile).toMatch(/install -y --no-install-recommends git gh nodejs npm/)
})
