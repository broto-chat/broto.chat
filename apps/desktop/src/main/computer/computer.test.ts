import { afterAll, beforeAll, expect, mock, test } from 'bun:test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { MACHINE_REFUSED_EXIT_CODE } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'

const root = temporaryFolder('refused-machine-')
const programFolder = join(root, 'apps', 'maquina', 'src')
const theProgram = (code: string) => writeFileSync(join(programFolder, 'main.ts'), code)

mock.module('electron', () => ({
  app: {
    isPackaged: false,
    getAppPath: () => join(root, 'apps', 'desktop'),
    getPath: () => root,
  },
  safeStorage: {
    isEncryptionAvailable: () => true,
    decryptString: () => {
      throw new Error('vault locked')
    },
  },
  desktopCapturer: {},
  Notification: {},
  powerSaveBlocker: {},
  shell: {},
  systemPreferences: {},
}))

const server = 'http://localhost:1'
const machine = (workspaceId: string, token: string) => ({
  servidor: server,
  workspaceId,
  workspaceNome: 'Studio',
  maquinaId: `mq-${workspaceId}`,
  token,
  ligada: true,
})
const readable = 'claro:test'
const locked = 'bG9ja2Vk'

const userShell = process.env.SHELL
let computer: typeof import('./computer')

const seen = (workspaceId: string) =>
  computer.machinesHere(server).find((m) => m.workspaceId === workspaceId)

async function refuse(workspaceId: string) {
  theProgram(`process.exit(${MACHINE_REFUSED_EXIT_CODE})`)
  const refused = new Promise<void>((ok) => {
    computer.onChange(() => {
      if (seen(workspaceId)?.recusada) ok()
    })
  })
  await computer.saveMachine(machine(workspaceId, readable))
  await refused
}

beforeAll(async () => {
  mkdirSync(programFolder, { recursive: true })
  process.env.SHELL = '/usr/bin/false'
  computer = await import('./computer')
})

afterAll(() => {
  computer.onChange(() => {})
  computer.endConnectors()
  if (userShell === undefined) delete process.env.SHELL
  else process.env.SHELL = userShell
})

test('reconnecting fails before the program opens: coming back to the screen still shows it refused', async () => {
  await refuse('w1')
  await expect(computer.saveMachine(machine('w1', locked))).rejects.toThrow('vault locked')
  expect(seen('w1')).toMatchObject({ ligada: true, conectada: false, recusada: true })
}, 30_000)

test('a machine that was never refused does not become refused when it fails to open', async () => {
  await expect(computer.saveMachine(machine('w2', locked))).rejects.toThrow('vault locked')
  expect(seen('w2')).toMatchObject({ conectada: false, recusada: false })
}, 30_000)

test('reconnecting works: the machine is no longer refused', async () => {
  await refuse('w3')
  theProgram('setInterval(() => {}, 1000)')
  await computer.saveMachine(machine('w3', readable))
  expect(seen('w3')).toMatchObject({ conectada: true, recusada: false })
}, 30_000)
