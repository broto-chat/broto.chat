import { expect, test } from 'bun:test'
import type { Agent, Workspace } from '@broto/types'
import { checkDestination } from './safeDestination'
import { agentNetwork } from './tools/common'

const workspace = (networkExceptions?: string[]) => ({
  workspace: () => ({ ajustes: { networkExceptions } }) as unknown as Workspace,
})
const agent = { workspaceId: 'w', sitesLiberados: ['169.254.169.254', 'localhost'] } as Agent
const loopback = async () => ['127.0.0.1']

test('the site list of an agent restricts and never opens the internal network', async () => {
  const n = agentNetwork(workspace(), agent)
  expect(n.excecoes).toEqual([])
  expect((await checkDestination('http://localhost:3000', loopback, n.excecoes)).ok).toBe(false)
  expect(() => n.confere?.('http://outro.exemplo')).toThrow()
})

test('only the workspace exceptions open it', async () => {
  const n = agentNetwork(workspace(['localhost:3000']), agent)
  expect((await checkDestination('http://localhost:3000', loopback, n.excecoes)).ok).toBe(true)
  expect((await checkDestination('http://localhost:4000', loopback, n.excecoes)).ok).toBe(false)
})
