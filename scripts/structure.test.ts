import { expect, test } from 'bun:test'
import { destinationOf, verify } from './boundaries'
import { accept, licenseOf, rejected } from './licenses'

test('boundaries: web does not import server or db, motor does not import web', () => {
  expect(verify('apps/web/src/a.tsx', "import { x } from '@broto/db'")).toHaveLength(1)
  expect(verify('apps/web/src/a.tsx', "import x from '../../server/src/rotas'")).toHaveLength(1)
  expect(verify('packages/engine/src/a.ts', "const w = await import('@broto/web')")).toHaveLength(1)
  expect(verify('packages/db/src/a.ts', "import { M } from '@broto/engine'")).toHaveLength(1)
  expect(verify('packages/types/src/a.ts', "import { c } from '@broto/config'")).toHaveLength(1)
})

test('boundaries: what is allowed, the package itself, package.json and exceptions pass', () => {
  expect(verify('apps/server/src/a.ts', "import { Banco } from '@broto/db'")).toEqual([])
  expect(verify('packages/engine/src/a.ts', "import type { T } from '@broto/types/agente'")).toEqual([])
  expect(verify('apps/web/src/a/b.tsx', "import { y } from '../c'")).toEqual([])
  expect(verify('apps/broto/src/main.ts', "import raiz from '../../../package.json'")).toEqual([])
  expect(verify('apps/web/src/shell/T.tsx', "import { valida } from '@broto/types/cron'")).toEqual([])
  expect(
    verify('apps/web/src/shell/T.tsx', "import { valida } from '../../../../packages/engine/src/cron'"),
  ).toHaveLength(1)
  expect(verify('apps/web/src/a.ts', 'const s = \'from "@broto/db" in a text\'')).toHaveLength(0)
  expect(destinationOf('apps/web/src/a.ts', 'react')).toBeUndefined()
})

test('licenses: SPDX expressions', () => {
  expect(accept('MIT')).toBe(true)
  expect(accept('(MIT OR Apache-2.0)')).toBe(true)
  expect(accept('MIT AND CC-BY-4.0')).toBe(true)
  expect(accept('GPL-2.0-only')).toBe(false)
  expect(accept('GPL-2.0-only OR MIT')).toBe(true)
  expect(accept('MIT AND SSPL-1.0')).toBe(false)
  expect(accept('BUSL-1.1')).toBe(false)
  expect(accept('CC-BY-NC-4.0')).toBe(false)
  expect(accept('UNLICENSED')).toBe(false)
  expect(accept('')).toBe(false)
  expect(accept('Apache-2.0 WITH LLVM-exception')).toBe(true)
})

test('licenses: old package.json formats and a package without a license', () => {
  expect(licenseOf({ license: { type: 'MIT' } })).toBe('MIT')
  expect(licenseOf({ licenses: [{ type: 'MIT' }, { type: 'Apache-2.0' }] })).toBe('MIT OR Apache-2.0')
  expect(licenseOf({})).toBe('')
  const outside = rejected([
    { nome: 'a', versao: '1.0.0', licenca: 'MIT' },
    { nome: 'b', versao: '1.0.0', licenca: '' },
    { nome: 'c', versao: '1.0.0', licenca: 'SSPL-1.0' },
  ])
  expect(outside.map((p) => p.nome)).toEqual(['b', 'c'])
})
