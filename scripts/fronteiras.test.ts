import { describe, expect, test } from 'bun:test'
import {
  contaPastas,
  desceCatracaDePastas,
  EXCECOES,
  type Excecao,
  excecoesVencidas,
  REGRAS_DE_PASTA,
  verificar,
  verificarPastas,
} from './fronteiras'

const excecao = (ate: string): Excecao => ({
  de: 'apps/server/src/a.test.ts',
  para: 'apps/machine/src/',
  motivo: 'teste de ponta a ponta',
  ate,
})

describe('exceptions with an expiry date', () => {
  test('valid through the date, inclusive', () => {
    expect(excecoesVencidas([excecao('2027-01-10')], '2027-01-10')).toEqual([])
    expect(excecoesVencidas([excecao('2027-01-10')], '2026-12-17')).toEqual([])
  })

  test('expired, says which one it is and what to do', () => {
    const [msg] = excecoesVencidas([excecao('2027-01-10')], '2027-01-11')
    expect(msg).toContain('expired on 2027-01-10')
    expect(msg).toContain('apps/server/src/a.test.ts imports apps/machine/src/')
    expect(msg).toContain('renew the date')
  })

  test('a date that is not ISO counts as having no expiry', () => {
    for (const ruim of ['', '30/06/2027', '2027-02-30', '2027-6-1'])
      expect(excecoesVencidas([excecao(ruim)], '2026-12-17')[0]).toContain('without a valid')
  })

  test('every exception in the list has an ISO date', () => {
    expect(excecoesVencidas(EXCECOES, '0000-01-01')).toEqual([])
  })
})

describe('desktop app preload', () => {
  const preload = 'apps/desktop/src/preload/notch.ts'

  test('imports electron and @broto/types', () => {
    const texto = [
      "import { contextBridge, ipcRenderer } from 'electron'",
      "import type { Notch } from '@broto/types'",
      "import { voz } from '@broto/types/voz'",
    ].join('\n')
    expect(verificar(preload, texto)).toEqual([])
  })

  test('anything else is a violation, even what the rest of the app may import', () => {
    const texto = [
      "import { config } from '@broto/config'",
      "import { canais } from './canais'",
      "import { join } from 'node:path'",
      "const fs = require('node:fs')",
    ].join('\n')
    expect(verificar(preload, texto).map((v) => [v.linha, v.importa])).toEqual([
      [1, '@broto/config'],
      [2, './canais'],
      [3, 'node:path'],
      [4, 'node:fs'],
    ])
    expect(verificar(preload, "import { x } from './canais'")[0]?.destino).toContain(
      'desktop app preload only imports electron and @broto/types',
    )
  })

  test('the rest of the desktop app follows the usual table', () => {
    expect(
      verificar('apps/desktop/src/main/start/main.ts', "import { config } from '@broto/config'"),
    ).toEqual([])
    expect(verificar('apps/desktop/src/preload/notch.test.ts', "import { x } from './canais'")).toEqual([])
  })
})

describe('boundaries between folders of an app', () => {
  const pegos = (arquivo: string, linha: string) => verificarPastas(arquivo, linha).map((v) => v.regra)

  test('a function does not import another one, but imports what is in its own folder', () => {
    const conversa = 'apps/web/src/functions/conversation/Conversation.tsx'
    expect(pegos(conversa, "import { Caixa } from '../caixa/Caixa'")).toEqual([
      'function-does-not-import-function',
    ])
    expect(pegos(conversa, "import { Caixa } from '../caixa'")).toEqual(['function-does-not-import-function'])
    expect(pegos(conversa, "import { linha } from './linha'")).toEqual([])
    expect(pegos(conversa, "import { api } from '../../client/api'")).toEqual([])
    expect(
      pegos('apps/web/src/functions/conversation/partes/Topo.tsx', "import { x } from '../linha'"),
    ).toEqual([])
  })

  test('a loose file in funcoes/ (the contract and the generated list) is not another function', () => {
    const rota = 'apps/web/src/functions/conversation/route.tsx'
    const linha = "import type { AppFunction } from '../appFunction'"
    const modulos = new Set(['apps/web/src/functions/appFunction'])
    expect(verificarPastas(rota, linha, REGRAS_DE_PASTA, modulos)).toEqual([])
    expect(verificarPastas(rota, "import { x } from '../inbox'", REGRAS_DE_PASTA, modulos).length).toBe(1)
  })

  test('a primitive does not import client or function; hook and client do not import screens', () => {
    const botao = 'apps/web/src/primitives/Botao.tsx'
    expect(pegos(botao, "import { api } from '../client/api'")).toEqual([
      'primitive-does-not-import-client-or-function',
    ])
    expect(pegos(botao, "import { Caixa } from '../functions/inbox/Inbox'")).toEqual([
      'primitive-does-not-import-client-or-function',
    ])
    expect(pegos(botao, "import { Icone } from './Icone'")).toEqual([])
    expect(pegos('apps/web/src/client/store.ts', "import { Botao } from '../primitives/Botao'")).toEqual([
      'client-does-not-import-screen',
    ])
    expect(pegos('apps/web/src/hooks/useLoad.ts', "import { api } from '../client/api'")).toEqual([])
    expect(pegos('apps/web/src/hooks/useLoad.ts', "import { Lista } from '../functions/inbox/List'")).toEqual(
      ['hook-does-not-import-screen'],
    )
  })

  test('the shell only finds the functions through the generated list', () => {
    const casca = 'apps/web/src/shell/Shell.tsx'
    const modulos = new Set([
      'apps/web/src/functions/index',
      'apps/web/src/functions/conversation/Conversation',
    ])
    expect(
      verificarPastas(casca, "import { FUNCTIONS } from '../functions/index'", REGRAS_DE_PASTA, modulos),
    ).toEqual([])
    expect(
      verificarPastas(
        casca,
        "import { Conversa } from '../functions/conversation/Conversation'",
        REGRAS_DE_PASTA,
        modulos,
      ).map((v) => v.regra),
    ).toEqual(['shell-does-not-import-function'])
  })

  test('on mobile the same rules apply, also through the @/ shortcut', () => {
    const conversa = 'apps/mobile/src/functions/conversation/Conversation.tsx'
    expect(pegos(conversa, "import { Caixa } from '@/functions/inbox/Inbox'")).toEqual([
      'function-does-not-import-function-on-mobile',
    ])
    expect(pegos(conversa, "import { agrupa } from './agrupa'")).toEqual([])
    expect(pegos(conversa, "import { readState } from '@/client/state'")).toEqual([])
    expect(
      pegos('apps/mobile/src/primitives/Broto.tsx', "import { readState } from '@/client/state'"),
    ).toEqual(['primitive-does-not-import-client-or-function-on-mobile'])
    expect(
      pegos('apps/mobile/src/client/session.ts', "import { reage } from '../primitives/liveBroto'"),
    ).toEqual(['client-does-not-import-screen-on-mobile'])
    expect(pegos('apps/mobile/src/hooks/mascot.ts', "import { Broto } from '../primitives/Broto'")).toEqual([
      'hook-does-not-import-screen-on-mobile',
    ])
    expect(pegos('apps/mobile/src/shell/Root.tsx', "import Caixa from '@/functions/inbox/Inbox'")).toEqual([
      'shell-does-not-import-function-on-mobile',
    ])
    expect(
      pegos('apps/web/src/functions/inbox/Inbox.tsx', "import { x } from '@/functions/conversation/x'"),
    ).toEqual([])
  })

  test('a mobile route only re-exports the function or the shell', () => {
    const rota = 'apps/mobile/src/app/caixa.tsx'
    expect(pegos(rota, "export { default } from '@/functions/inbox/Inbox'")).toEqual([])
    expect(pegos('apps/mobile/src/app/_layout.tsx', "export { default } from '@/shell/Root'")).toEqual([])
    expect(pegos(rota, "import { useEstado } from '@/client/state'")).toEqual([
      'route-only-imports-function-and-shell',
    ])
    expect(pegos(rota, "import { Texto } from '@/primitives/TextBlock'")).toEqual([
      'route-only-imports-function-and-shell',
    ])
  })

  test('the desktop app main process does not import the preload', () => {
    const janelas = 'apps/desktop/src/main/janelas/janelas.ts'
    expect(pegos(janelas, "import { x } from '../../preload/app'")).toEqual(['main-does-not-import-preload'])
    expect(pegos(janelas, "import { config } from '../config/config'")).toEqual([])
  })

  test('a types domain file does not import the index, in any way', () => {
    const voz = 'packages/types/src/voice.ts'
    expect(pegos(voz, "import type { Id } from './index'")).toEqual(['domain-does-not-import-index'])
    expect(pegos(voz, "import type { Id } from '.'")).toEqual(['domain-does-not-import-index'])
    expect(pegos(voz, "import type { Id } from './id'")).toEqual([])
    expect(pegos('packages/types/src/index.ts', "export * from './voz'")).toEqual([])
  })

  test('tests are left out, and a package import is not a folder rule', () => {
    expect(pegos('packages/types/src/voz.test.ts', "import { x } from './index'")).toEqual([])
    expect(pegos('apps/web/src/primitives/Botao.tsx', "import type { Agente } from '@broto/types'")).toEqual(
      [],
    )
  })

  test('the ratchet counts per file and only goes down', () => {
    const violacoes = [
      ...verificarPastas(
        'apps/web/src/primitives/A.tsx',
        "import { a } from '../client/api'\nimport { s } from '../client/store'",
      ),
      ...verificarPastas('apps/web/src/primitives/B.tsx', "import { a } from '../client/api'"),
    ]
    const atual = contaPastas(REGRAS_DE_PASTA, violacoes)
    expect(atual['primitive-does-not-import-client-or-function']).toEqual({
      'apps/web/src/primitives/A.tsx': 2,
      'apps/web/src/primitives/B.tsx': 1,
    })
    const guardada = {
      'primitive-does-not-import-client-or-function': {
        'apps/web/src/primitives/A.tsx': 3,
        'apps/web/src/primitives/C.tsx': 1,
      },
    }
    expect(
      desceCatracaDePastas(guardada, atual, REGRAS_DE_PASTA)['primitive-does-not-import-client-or-function'],
    ).toEqual({
      'apps/web/src/primitives/A.tsx': 2,
    })
  })
})

describe('packages table', () => {
  test('what is not in the table is forbidden, and a package does not import an app', () => {
    expect(verificar('packages/types/src/a.ts', "import { config } from '@broto/config'")[0]?.destino).toBe(
      'packages/config',
    )
    expect(verificar('packages/db/src/a.ts', "import { x } from '../../../apps/server/src/x'").length).toBe(1)
  })

  test('reading package.json is allowed anywhere', () => {
    expect(
      verificar('packages/types/src/a.ts', "import pacote from '../../../apps/web/package.json'"),
    ).toEqual([])
  })

  test('an exception ending in / covers the whole folder, only for the source file', () => {
    const linha = "import { x } from '../../machine/src/cliente/conecta'"
    expect(verificar('apps/server/src/machines.test.ts', linha)).toEqual([])
    expect(verificar('apps/server/src/outro.ts', linha).length).toBe(1)
  })

  test('finds multi-line imports, dynamic imports and require', () => {
    const ruim = 'packages/types/src/a.ts'
    expect(verificar(ruim, "} from '@broto/db'").length).toBe(1)
    expect(verificar(ruim, "const m = await import('@broto/db')").length).toBe(1)
    expect(verificar(ruim, "const m = require('@broto/db')").length).toBe(1)
    expect(verificar(ruim, "import '@broto/db'").length).toBe(1)
  })
})
