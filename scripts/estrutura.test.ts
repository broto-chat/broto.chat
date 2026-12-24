import { expect, test } from 'bun:test'
import { destinoDe, verificar } from './fronteiras'
import { aceita, licencaDe, recusados } from './licencas'

test('boundaries: web does not import server or db, motor does not import web', () => {
  expect(verificar('apps/web/src/a.tsx', "import { x } from '@broto/db'")).toHaveLength(1)
  expect(verificar('apps/web/src/a.tsx', "import x from '../../server/src/rotas'")).toHaveLength(1)
  expect(verificar('packages/engine/src/a.ts', "const w = await import('@broto/web')")).toHaveLength(1)
  expect(verificar('packages/db/src/a.ts', "import { M } from '@broto/engine'")).toHaveLength(1)
  expect(verificar('packages/types/src/a.ts', "import { c } from '@broto/config'")).toHaveLength(1)
})

test('boundaries: what is allowed, the package itself, package.json and exceptions pass', () => {
  expect(verificar('apps/server/src/a.ts', "import { Banco } from '@broto/db'")).toEqual([])
  expect(verificar('packages/engine/src/a.ts', "import type { T } from '@broto/types/agente'")).toEqual([])
  expect(verificar('apps/web/src/a/b.tsx', "import { y } from '../c'")).toEqual([])
  expect(verificar('apps/broto/src/main.ts', "import raiz from '../../../package.json'")).toEqual([])
  expect(verificar('apps/web/src/casca/T.tsx', "import { valida } from '@broto/types/cron'")).toEqual([])
  expect(
    verificar('apps/web/src/casca/T.tsx', "import { valida } from '../../../../packages/engine/src/cron'"),
  ).toHaveLength(1)
  expect(verificar('apps/web/src/a.ts', 'const s = \'from "@broto/db" in a text\'')).toHaveLength(0)
  expect(destinoDe('apps/web/src/a.ts', 'react')).toBeUndefined()
})

test('licenses: SPDX expressions', () => {
  expect(aceita('MIT')).toBe(true)
  expect(aceita('(MIT OR Apache-2.0)')).toBe(true)
  expect(aceita('MIT AND CC-BY-4.0')).toBe(true)
  expect(aceita('GPL-2.0-only')).toBe(false)
  expect(aceita('GPL-2.0-only OR MIT')).toBe(true)
  expect(aceita('MIT AND SSPL-1.0')).toBe(false)
  expect(aceita('BUSL-1.1')).toBe(false)
  expect(aceita('CC-BY-NC-4.0')).toBe(false)
  expect(aceita('UNLICENSED')).toBe(false)
  expect(aceita('')).toBe(false)
  expect(aceita('Apache-2.0 WITH LLVM-exception')).toBe(true)
})

test('licenses: old package.json formats and a package without a license', () => {
  expect(licencaDe({ license: { type: 'MIT' } })).toBe('MIT')
  expect(licencaDe({ licenses: [{ type: 'MIT' }, { type: 'Apache-2.0' }] })).toBe('MIT OR Apache-2.0')
  expect(licencaDe({})).toBe('')
  const fora = recusados([
    { nome: 'a', versao: '1.0.0', licenca: 'MIT' },
    { nome: 'b', versao: '1.0.0', licenca: '' },
    { nome: 'c', versao: '1.0.0', licenca: 'SSPL-1.0' },
  ])
  expect(fora.map((p) => p.nome)).toEqual(['b', 'c'])
})
