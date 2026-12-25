import { describe, expect, test } from 'bun:test'
import { cancelScheduled } from './cancelScheduled'

function run(o: { cancelFails?: boolean; emptyField?: boolean }) {
  const calls: string[] = []
  let undo: (() => Promise<void>) | undefined
  const done = cancelScheduled({
    cancel: async () => {
      if (o.cancelFails) throw new Error('offline')
      calls.push('cancel')
    },
    restore: async () => calls.push('restore'),
    receive: () => {
      calls.push('receive')
      return o.emptyField ?? false
    },
    returned: () => calls.push('returned'),
    offerUndo: (f) => {
      undo = f
      calls.push('offerUndo')
    },
    failed: () => calls.push('failed'),
  })
  return { calls, done, undo: () => undo?.() }
}

describe('cancel a scheduled message', () => {
  test('the text goes back to an empty field', async () => {
    const r = run({ emptyField: true })
    await r.done
    expect(r.calls).toEqual(['cancel', 'receive', 'returned'])
  })

  test('with a draft in the field, offers to undo the cancellation', async () => {
    const r = run({})
    await r.done
    await r.undo()
    expect(r.calls).toEqual(['cancel', 'receive', 'offerUndo', 'restore'])
  })

  test('when cancelling fails, says so and leaves the field alone', async () => {
    const r = run({ cancelFails: true })
    await r.done
    expect(r.calls).toEqual(['failed'])
  })
})
