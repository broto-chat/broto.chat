export interface PendingUpdate {
  tentativas: number
  database?: string
}

export interface OpeningSteps {
  canSwapApp: () => boolean
  clearOrphans: () => Promise<unknown>
  takeSnapshot: () => string | undefined
  snapshotFailed: (error: Error) => void
  save: () => void
  canRollBack: (snapshot: string | undefined) => boolean
  noRollback: () => void
  restore: (snapshot: string) => void
  restoreFailed: (error: Error) => void
}

export async function prepareOpening(update: PendingUpdate, steps: OpeningSteps): Promise<'open' | 'swap'> {
  if (update.tentativas === 0) {
    try {
      await steps.clearOrphans()
      update.database = steps.takeSnapshot()
    } catch (e) {
      steps.snapshotFailed(e as Error)
    }
  }
  update.tentativas++
  steps.save()
  if (update.tentativas <= 2 || !steps.canSwapApp()) return 'open'
  if (!steps.canRollBack(update.database)) {
    steps.noRollback()
    return 'open'
  }
  if (!update.database) return 'swap'
  try {
    await steps.clearOrphans()
    steps.restore(update.database)
  } catch (e) {
    steps.restoreFailed(e as Error)
    return 'open'
  }
  return 'swap'
}
