import { describe, expect, test } from 'bun:test'
import {
  EXCEPTIONS,
  type Exception,
  expiredExceptions,
  FOLDER_RULES,
  folderAccount,
  lowerFolderRatchet,
  verify,
  verifyFolders,
} from './boundaries'

const exception = (until: string): Exception => ({
  de: 'apps/server/src/a.test.ts',
  para: 'apps/machine/src/',
  motivo: 'teste de ponta a ponta',
  ate: until,
})

describe('exceptions with an expiry date', () => {
  test('valid through the date, inclusive', () => {
    expect(expiredExceptions([exception('2027-01-10')], '2027-01-10')).toEqual([])
    expect(expiredExceptions([exception('2027-01-10')], '2026-12-17')).toEqual([])
  })

  test('expired, says which one it is and what to do', () => {
    const [msg] = expiredExceptions([exception('2027-01-10')], '2027-01-11')
    expect(msg).toContain('expired on 2027-01-10')
    expect(msg).toContain('apps/server/src/a.test.ts imports apps/machine/src/')
    expect(msg).toContain('renew the date')
  })

  test('a date that is not ISO counts as having no expiry', () => {
    for (const bad of ['', '30/06/2027', '2027-02-30', '2027-6-1'])
      expect(expiredExceptions([exception(bad)], '2026-12-17')[0]).toContain('without a valid')
  })

  test('every exception in the list has an ISO date', () => {
    expect(expiredExceptions(EXCEPTIONS, '0000-01-01')).toEqual([])
  })
})

describe('desktop app preload', () => {
  const preload = 'apps/desktop/src/preload/notch.ts'

  test('imports electron and @broto/types', () => {
    const text = [
      "import { contextBridge, ipcRenderer } from 'electron'",
      "import type { Notch } from '@broto/types'",
      "import { voz } from '@broto/types/voz'",
    ].join('\n')
    expect(verify(preload, text)).toEqual([])
  })

  test('anything else is a violation, even what the rest of the app may import', () => {
    const text = [
      "import { config } from '@broto/config'",
      "import { canais } from './canais'",
      "import { join } from 'node:path'",
      "const fs = require('node:fs')",
    ].join('\n')
    expect(verify(preload, text).map((v) => [v.linha, v.importa])).toEqual([
      [1, '@broto/config'],
      [2, './canais'],
      [3, 'node:path'],
      [4, 'node:fs'],
    ])
    expect(verify(preload, "import { x } from './canais'")[0]?.destino).toContain(
      'desktop app preload only imports electron and @broto/types',
    )
  })

  test('the rest of the desktop app follows the usual table', () => {
    expect(verify('apps/desktop/src/main/start/main.ts', "import { config } from '@broto/config'")).toEqual(
      [],
    )
    expect(verify('apps/desktop/src/preload/notch.test.ts', "import { x } from './canais'")).toEqual([])
  })
})

describe('boundaries between folders of an app', () => {
  const taken = (file: string, line: string) => verifyFolders(file, line).map((v) => v.regra)

  test('a function does not import another one, but imports what is in its own folder', () => {
    const conversation = 'apps/web/src/functions/conversation/Conversation.tsx'
    expect(taken(conversation, "import { Caixa } from '../caixa/Caixa'")).toEqual([
      'function-does-not-import-function',
    ])
    expect(taken(conversation, "import { Caixa } from '../caixa'")).toEqual([
      'function-does-not-import-function',
    ])
    expect(taken(conversation, "import { linha } from './linha'")).toEqual([])
    expect(taken(conversation, "import { api } from '../../client/api'")).toEqual([])
    expect(
      taken('apps/web/src/functions/conversation/partes/Topo.tsx', "import { x } from '../linha'"),
    ).toEqual([])
  })

  test('a loose file in funcoes/ (the contract and the generated list) is not another function', () => {
    const route = 'apps/web/src/functions/conversation/route.tsx'
    const line = "import type { AppFunction } from '../appFunction'"
    const modules = new Set(['apps/web/src/functions/appFunction'])
    expect(verifyFolders(route, line, FOLDER_RULES, modules)).toEqual([])
    expect(verifyFolders(route, "import { x } from '../inbox'", FOLDER_RULES, modules).length).toBe(1)
  })

  test('a primitive does not import client or function; hook and client do not import screens', () => {
    const button = 'apps/web/src/primitives/Botao.tsx'
    expect(taken(button, "import { api } from '../client/api'")).toEqual([
      'primitive-does-not-import-client-or-function',
    ])
    expect(taken(button, "import { Caixa } from '../functions/inbox/Inbox'")).toEqual([
      'primitive-does-not-import-client-or-function',
    ])
    expect(taken(button, "import { Icone } from './Icone'")).toEqual([])
    expect(taken('apps/web/src/client/store.ts', "import { Botao } from '../primitives/Botao'")).toEqual([
      'client-does-not-import-screen',
    ])
    expect(taken('apps/web/src/hooks/useLoad.ts', "import { api } from '../client/api'")).toEqual([])
    expect(taken('apps/web/src/hooks/useLoad.ts', "import { Lista } from '../functions/inbox/List'")).toEqual(
      ['hook-does-not-import-screen'],
    )
  })

  test('the shell only finds the functions through the generated list', () => {
    const shell = 'apps/web/src/shell/Shell.tsx'
    const modules = new Set([
      'apps/web/src/functions/index',
      'apps/web/src/functions/conversation/Conversation',
    ])
    expect(
      verifyFolders(shell, "import { FUNCTIONS } from '../functions/index'", FOLDER_RULES, modules),
    ).toEqual([])
    expect(
      verifyFolders(
        shell,
        "import { Conversa } from '../functions/conversation/Conversation'",
        FOLDER_RULES,
        modules,
      ).map((v) => v.regra),
    ).toEqual(['shell-does-not-import-function'])
  })

  test('on mobile the same rules apply, also through the @/ shortcut', () => {
    const conversation = 'apps/mobile/src/functions/conversation/Conversation.tsx'
    expect(taken(conversation, "import { Caixa } from '@/functions/inbox/Inbox'")).toEqual([
      'function-does-not-import-function-on-mobile',
    ])
    expect(taken(conversation, "import { agrupa } from './agrupa'")).toEqual([])
    expect(taken(conversation, "import { readState } from '@/client/state'")).toEqual([])
    expect(
      taken('apps/mobile/src/primitives/Broto.tsx', "import { readState } from '@/client/state'"),
    ).toEqual(['primitive-does-not-import-client-or-function-on-mobile'])
    expect(
      taken('apps/mobile/src/client/session.ts', "import { reage } from '../primitives/liveBroto'"),
    ).toEqual(['client-does-not-import-screen-on-mobile'])
    expect(taken('apps/mobile/src/hooks/mascot.ts', "import { Broto } from '../primitives/Broto'")).toEqual([
      'hook-does-not-import-screen-on-mobile',
    ])
    expect(taken('apps/mobile/src/shell/Root.tsx', "import Caixa from '@/functions/inbox/Inbox'")).toEqual([
      'shell-does-not-import-function-on-mobile',
    ])
    expect(
      taken('apps/web/src/functions/inbox/Inbox.tsx', "import { x } from '@/functions/conversation/x'"),
    ).toEqual([])
  })

  test('a mobile route only re-exports the function or the shell', () => {
    const route = 'apps/mobile/src/app/caixa.tsx'
    expect(taken(route, "export { default } from '@/functions/inbox/Inbox'")).toEqual([])
    expect(taken('apps/mobile/src/app/_layout.tsx', "export { default } from '@/shell/Root'")).toEqual([])
    expect(taken(route, "import { useEstado } from '@/client/state'")).toEqual([
      'route-only-imports-function-and-shell',
    ])
    expect(taken(route, "import { Texto } from '@/primitives/TextBlock'")).toEqual([
      'route-only-imports-function-and-shell',
    ])
  })

  test('the desktop app main process does not import the preload', () => {
    const windows = 'apps/desktop/src/main/janelas/janelas.ts'
    expect(taken(windows, "import { x } from '../../preload/app'")).toEqual(['main-does-not-import-preload'])
    expect(taken(windows, "import { config } from '../config/config'")).toEqual([])
  })

  test('a types domain file does not import the index, in any way', () => {
    const voice = 'packages/types/src/voice.ts'
    expect(taken(voice, "import type { Id } from './index'")).toEqual(['domain-does-not-import-index'])
    expect(taken(voice, "import type { Id } from '.'")).toEqual(['domain-does-not-import-index'])
    expect(taken(voice, "import type { Id } from './id'")).toEqual([])
    expect(taken('packages/types/src/index.ts', "export * from './voz'")).toEqual([])
  })

  test('tests are left out, and a package import is not a folder rule', () => {
    expect(taken('packages/types/src/voz.test.ts', "import { x } from './index'")).toEqual([])
    expect(taken('apps/web/src/primitives/Botao.tsx', "import type { Agente } from '@broto/types'")).toEqual(
      [],
    )
  })

  test('the ratchet counts per file and only goes down', () => {
    const violations = [
      ...verifyFolders(
        'apps/web/src/primitives/A.tsx',
        "import { a } from '../client/api'\nimport { s } from '../client/store'",
      ),
      ...verifyFolders('apps/web/src/primitives/B.tsx', "import { a } from '../client/api'"),
    ]
    const current = folderAccount(FOLDER_RULES, violations)
    expect(current['primitive-does-not-import-client-or-function']).toEqual({
      'apps/web/src/primitives/A.tsx': 2,
      'apps/web/src/primitives/B.tsx': 1,
    })
    const saved = {
      'primitive-does-not-import-client-or-function': {
        'apps/web/src/primitives/A.tsx': 3,
        'apps/web/src/primitives/C.tsx': 1,
      },
    }
    expect(
      lowerFolderRatchet(saved, current, FOLDER_RULES)['primitive-does-not-import-client-or-function'],
    ).toEqual({
      'apps/web/src/primitives/A.tsx': 2,
    })
  })
})

describe('packages table', () => {
  test('what is not in the table is forbidden, and a package does not import an app', () => {
    expect(verify('packages/types/src/a.ts', "import { config } from '@broto/config'")[0]?.destino).toBe(
      'packages/config',
    )
    expect(verify('packages/db/src/a.ts', "import { x } from '../../../apps/server/src/x'").length).toBe(1)
  })

  test('reading package.json is allowed anywhere', () => {
    expect(verify('packages/types/src/a.ts', "import pacote from '../../../apps/web/package.json'")).toEqual(
      [],
    )
  })

  test('an exception ending in / covers the whole folder, only for the source file', () => {
    const line = "import { x } from '../../machine/src/cliente/conecta'"
    expect(verify('apps/server/src/machines.test.ts', line)).toEqual([])
    expect(verify('apps/server/src/outro.ts', line).length).toBe(1)
  })

  test('finds multi-line imports, dynamic imports and require', () => {
    const bad = 'packages/types/src/a.ts'
    expect(verify(bad, "} from '@broto/db'").length).toBe(1)
    expect(verify(bad, "const m = await import('@broto/db')").length).toBe(1)
    expect(verify(bad, "const m = require('@broto/db')").length).toBe(1)
    expect(verify(bad, "import '@broto/db'").length).toBe(1)
  })
})
