interface Actions {
  cancel: () => Promise<unknown>
  restore: () => Promise<unknown>
  receive: () => boolean
  returned: () => void
  offerUndo: (undo: () => Promise<void>) => void
  failed: (error: unknown) => void
}

export async function cancelScheduled({ cancel, restore, receive, returned, offerUndo, failed }: Actions) {
  try {
    await cancel()
  } catch (error) {
    failed(error)
    return
  }
  if (receive()) returned()
  else
    offerUndo(async () => {
      await restore()
    })
}
