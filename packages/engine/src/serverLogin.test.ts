import { afterAll, describe, expect, test } from 'bun:test'
import { chmodSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import type { AccountChoice } from './accounts'
import { Engine } from './engine'

const dir = temporaryFolder('broto-machine-login-')
afterAll(() => rmSync(dir, { recursive: true, force: true }))

function fakeBin(name: string, script: string) {
  const bin = join(dir, name)
  writeFileSync(bin, `#!/bin/sh\ncat > /dev/null\n${script}\n`)
  chmodSync(bin, 0o755)
  return bin
}
const claudeBin = fakeBin('claude', `echo '{"result":"ok claude"}'`)
const codexBin = fakeBin(
  'codex',
  `while [ $# -gt 0 ]; do [ "$1" = "-o" ] && echo "ok codex" > "$2"; shift; done`,
)

const request = {
  sistema: 's',
  turnos: [{ papel: 'usuario' as const, texto: 'oi' }],
  ferramentas: [],
  modelo: 'default',
  esforco: 'medium' as const,
  pasta: dir,
}

function scenario(choice?: AccountChoice) {
  const db = new Db()
  const host = db.createPerson('host@broto.test', 'Host', 'x')
  const guest = db.createPerson('guest@broto.test', 'Guest', 'x')
  const engine = new Engine({
    db,
    dataDir: dir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://127.0.0.1:1',
    claudeBin,
    codexBin,
    ...(choice ? { contas: { contaPara: () => choice } } : {}),
    juntaMs: 0,
  })
  const ask = (workspaceId: string, provider: 'claude-code' | 'codex') =>
    engine
      .provider(
        db.createAgent(workspaceId, {
          nome: 'Lia',
          funcao: 'PM',
          cor: 'turquoise',
          instrucoes: '',
          provedor: provider,
          modelo: 'default',
          acessos: {},
          responsavelId: null,
        }),
      )
      .responde(request)
  return { db, host, guest, ask }
}

describe.each([
  ['without the accounts option', undefined],
  ['with no account connected', { tipo: 'nenhuma' } as const],
])('the login of the machine, %s', (_name, choice) => {
  for (const provider of ['claude-code', 'codex'] as const) {
    test(`${provider}: a team of the server owner uses it`, async () => {
      const { db, host, ask } = scenario(choice)
      const team = db.createWorkspace('Home', host.id)
      expect((await ask(team.id, provider)).texto).toStartWith('ok')
    })

    test(`${provider}: any other team is told to connect its own account`, async () => {
      const { db, host, guest, ask } = scenario(choice)
      const team = db.createWorkspace('Visitors', guest.id)
      await expect(ask(team.id, provider)).rejects.toMatchObject({ codigo: 'sem_conta' })
      db.addMember(team.id, host.id, 'member')
      await expect(ask(team.id, provider)).rejects.toMatchObject({ codigo: 'sem_conta' })
    })
  }
})

test('a team with its own account uses it', async () => {
  const { db, guest, ask } = scenario({ tipo: 'conta', id: 'c1', apelido: 'Own', chave: '', pasta: dir })
  const team = db.createWorkspace('Visitors', guest.id)
  expect((await ask(team.id, 'claude-code')).texto).toBe('ok claude')
})
