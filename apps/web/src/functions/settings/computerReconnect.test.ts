import { describe, expect, test } from 'bun:test'
import { ApiError } from '../../client/api'
import { failureReason, linePhase, type ReconnectSteps, reconnect } from './computerReconnect'

function fakeSteps(change: Partial<ReconnectSteps> = {}) {
  const calls: string[] = []
  const steps: ReconnectSteps = {
    newToken: async (id) => {
      calls.push(`token ${id}`)
      return `new-${id}`
    },
    exists: async () => false,
    create: async () => {
      calls.push('create')
      return { machineId: 'mq2', token: 'fresh' }
    },
    created: (id) => {
      calls.push(`created ${id}`)
    },
    connect: async (id, token) => {
      calls.push(`connect ${id} ${token}`)
      return true
    },
    ...change,
  }
  return { calls, steps }
}

const missing = async () => {
  throw new ApiError(404, 'Not found.', { erro: 'Not found.' })
}

describe('reconnect', () => {
  test('changes the access of the same machine', async () => {
    const { calls, steps } = fakeSteps()
    await reconnect('mq1', steps)
    expect(calls).toEqual(['token mq1', 'connect mq1 new-mq1'])
  })
  test('a deleted machine comes back as a new one', async () => {
    const { calls, steps } = fakeSteps({ newToken: missing })
    await reconnect('mq1', steps)
    expect(calls).toEqual(['create', 'created mq2', 'connect mq2 fresh'])
  })
  test('a 404 with the machine still there does not create another', async () => {
    const { calls, steps } = fakeSteps({ newToken: missing, exists: async () => true })
    await expect(reconnect('mq1', steps)).rejects.toBeInstanceOf(ApiError)
    expect(calls).toEqual([])
  })
  test('other failures do not create another', async () => {
    const newToken = async () => {
      throw new ApiError(403, 'No.')
    }
    const { calls, steps } = fakeSteps({ newToken })
    await expect(reconnect('mq1', steps)).rejects.toBeInstanceOf(ApiError)
    expect(calls).toEqual([])
  })
  test('the new machine is remembered even when this computer does not connect', async () => {
    const { calls, steps } = fakeSteps({ newToken: missing, connect: async () => false })
    await expect(reconnect('mq1', steps)).rejects.toThrow('not connected')
    expect(calls).toEqual(['create', 'created mq2'])
  })
})

describe('line phase', () => {
  const refused = { ligada: true, conectada: false, recusada: true }
  test('follows the machine', () => {
    expect(linePhase(undefined, false, true)).toBe('normal')
    expect(linePhase(refused, false, false)).toBe('refused')
    expect(linePhase(refused, true, true)).toBe('reconnecting')
    expect(linePhase(refused, false, true)).toBe('failed')
    expect(linePhase({ ligada: true, conectada: true }, false, true)).toBe('normal')
    expect(linePhase({ ligada: true, conectada: false }, false, false)).toBe('normal')
  })
  test('turned off by the person: no alert', () => {
    expect(linePhase({ ...refused, ligada: false }, false, true)).toBe('normal')
  })
})

test('only known answers from the server become a reason', () => {
  expect(failureReason(new ApiError(403, 'x', { erro: 'Your role does not allow it.' }))).toBe(
    'Your role does not allow it.',
  )
  expect(failureReason(new ApiError(500, 'x', { erro: 'stack trace' }))).toBeNull()
  expect(failureReason(new ApiError(403, 'x'))).toBeNull()
  expect(failureReason(new TypeError('Failed to fetch'))).toBeNull()
})
