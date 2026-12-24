import { describe, expect, test } from 'bun:test'
import { mkdirSync, realpathSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { commandPushes, notePushes } from './agentPush'
import { prAuthors } from './prAuthorship'

describe('git push nos comandos', () => {
  test('acha o ramo de cada push', () => {
    expect(commandPushes('cd trabalhos/x && git push -u origin feat/a')).toEqual([
      { pasta: 'trabalhos/x', remoto: 'origin', ramos: ['feat/a'], usaAtual: false },
    ])
    expect(commandPushes('git push')).toEqual([{ pasta: '.', remoto: '', ramos: [], usaAtual: true }])
    expect(commandPushes('git -C copia push --force-with-lease origin HEAD:refs/heads/feat/b')[0]).toEqual({
      pasta: 'copia',
      remoto: 'origin',
      ramos: ['feat/b'],
      usaAtual: true,
    })
    expect(commandPushes('git push origin +x:feat/c y').map((p) => p.ramos)).toEqual([['feat/c', 'y']])
    expect(
      commandPushes('git add -A && git commit -m x && git push origin feat/d; echo ok')[0]?.ramos,
    ).toEqual(['feat/d'])
    expect(commandPushes('git push origin refs/tags/v1')[0]?.ramos).toEqual([])
    expect(commandPushes('git status && git log')).toEqual([])
    expect(commandPushes('echo gitpush')).toEqual([])
  })

  test('whoever pushes to the PR branch becomes its author', async () => {
    const folder = realpathSync(temporaryFolder('broto-push-'))
    try {
      const dir = join(folder, 'copia')
      mkdirSync(dir)
      const sh = (c: string) => {
        const p = Bun.spawnSync(['sh', '-c', c], {
          cwd: dir,
          env: { PATH: process.env.PATH ?? '', HOME: folder, GIT_CONFIG_NOSYSTEM: '1' },
          stdout: 'pipe',
          stderr: 'pipe',
        })
        return { codigo: p.exitCode ?? 1, saida: `${p.stdout}${p.stderr}`, estouro: null }
      }
      sh(
        'git init -q -b feat/atual && git remote add origin https://github.com/time/app.git && git -c user.email=a@b.c -c user.name=a commit -q --allow-empty -m x',
      )
      const db = new Db()
      const p = db.createPerson('push@b.c', 'Ana', 'x')
      const w = db.createWorkspace('Time', p.id)
      const agent = db.createAgent(w.id, {
        nome: 'Bia',
        funcao: 'QA',
        cor: 'turquoise',
        instrucoes: '',
        provedor: 'demo',
        modelo: 'demo',
      })
      const ctx = {
        db,
        agente: agent,
        execucao: { id: 'x-push' } as never,
        pasta: folder,
        avisa: () => {},
        partes: [],
        enfileira: () => {},
        comandos: { segundos: 30, maxSaidaKb: 64 },
      }
      await notePushes(ctx, 'cd copia && git push origin HEAD:feat/pr && git push')
      expect(prAuthors(db, 'time/app', ['feat/pr'], null).has(agent.id)).toBe(true)
      expect(prAuthors(db, 'time/app', ['feat/atual'], null).has(agent.id)).toBe(true)
      expect(prAuthors(db, 'time/app', ['outro'], null).size).toBe(0)
      expect(db.prAuthorship('time/app', ['feat/pr'], null)[0]?.papel).toBe('pushed')
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })
})
