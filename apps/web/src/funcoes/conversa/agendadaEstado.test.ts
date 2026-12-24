import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ScheduledMessage } from '@broto/types'

const ESTADOS: Record<ScheduledMessage['estado'], true> = {
  scheduled: true,
  sent: true,
  canceled: true,
  failed: true,
}

test('the styles of a scheduled message use the states it really has', () => {
  const css = readFileSync(join(import.meta.dir, '../../estilo.css'), 'utf8')
  const usados = [...css.matchAll(/\.agendada\.([\w-]+)/g)].map((m) => m[1] as string)
  expect(usados).toContain('failed')
  expect(usados.filter((e) => !Object.hasOwn(ESTADOS, e))).toEqual([])
})
