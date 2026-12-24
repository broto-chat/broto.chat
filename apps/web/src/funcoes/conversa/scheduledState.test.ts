import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ScheduledMessage } from '@broto/types'

const STATES: Record<ScheduledMessage['estado'], true> = {
  scheduled: true,
  sent: true,
  canceled: true,
  failed: true,
}

test('the styles of a scheduled message use the states it really has', () => {
  const css = readFileSync(join(import.meta.dir, '../../style.css'), 'utf8')
  const used = [...css.matchAll(/\.agendada\.([\w-]+)/g)].map((m) => m[1] as string)
  expect(used).toContain('failed')
  expect(used.filter((e) => !Object.hasOwn(STATES, e))).toEqual([])
})
