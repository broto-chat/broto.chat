import { describe, expect, test } from 'bun:test'
import { type OpeningSteps, prepareOpening } from './openCheck'

function record(change: Partial<OpeningSteps> = {}) {
  const calls: string[] = []
  const steps: OpeningSteps = {
    canSwapApp: () => true,
    clearOrphans: async () => calls.push('orphans'),
    takeSnapshot: () => {
      calls.push('copy')
      return 'snapshot'
    },
    snapshotFailed: (e) => calls.push(`copy failed: ${e.message}`),
    save: () => calls.push('save'),
    canRollBack: () => true,
    noRollback: () => calls.push('no rollback'),
    restore: () => calls.push('restore'),
    restoreFailed: (e) => calls.push(`restore failed: ${e.message}`),
    ...change,
  }
  return { calls, steps }
}

describe('opening after an update', () => {
  test('the data is copied before the opening goes on to start the server', async () => {
    const { calls, steps } = record()
    const update = { tentativas: 0, database: undefined as string | undefined }
    expect(await prepareOpening(update, steps)).toBe('open')
    expect(calls).toEqual(['orphans', 'copy', 'save'])
    expect(update.database).toBe('snapshot')
  })

  test('the data is restored before the app is swapped', async () => {
    const { calls, steps } = record()
    expect(await prepareOpening({ tentativas: 2, database: 'snapshot' }, steps)).toBe('swap')
    expect(calls).toEqual(['save', 'orphans', 'restore'])
  })

  test('a failed restore says why and keeps the app', async () => {
    const { calls, steps } = record({
      restore: () => {
        throw new Error('no space left on device')
      },
    })
    expect(await prepareOpening({ tentativas: 2, database: 'snapshot' }, steps)).toBe('open')
    expect(calls).toContain('restore failed: no space left on device')
  })
})
