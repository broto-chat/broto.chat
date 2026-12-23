import { describe, expect, test } from 'bun:test'
import { mkdirSync, realpathSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { autoresDoPr } from './autoriaPr'
import { anotaPushes, pushesDoComando } from './pushDoAgente'

describe('git push nos comandos', () => {
  test('acha o ramo de cada push', () => {
    expect(pushesDoComando('cd trabalhos/x && git push -u origin feat/a')).toEqual([
      { pasta: 'trabalhos/x', remoto: 'origin', ramos: ['feat/a'], usaAtual: false },
    ])
    expect(pushesDoComando('git push')).toEqual([{ pasta: '.', remoto: '', ramos: [], usaAtual: true }])
    expect(pushesDoComando('git -C copia push --force-with-lease origin HEAD:refs/heads/feat/b')[0]).toEqual({
      pasta: 'copia',
      remoto: 'origin',
      ramos: ['feat/b'],
      usaAtual: true,
    })
    expect(pushesDoComando('git push origin +x:feat/c y').map((p) => p.ramos)).toEqual([['feat/c', 'y']])
    expect(
      pushesDoComando('git add -A && git commit -m x && git push origin feat/d; echo ok')[0]?.ramos,
    ).toEqual(['feat/d'])
    expect(pushesDoComando('git push origin refs/tags/v1')[0]?.ramos).toEqual([])
    expect(pushesDoComando('git status && git log')).toEqual([])
    expect(pushesDoComando('echo gitpush')).toEqual([])
  })

  test('whoever pushes to the PR branch becomes its author', async () => {
    const pasta = realpathSync(pastaTemporaria('broto-push-'))
    try {
      const dir = join(pasta, 'copia')
      mkdirSync(dir)
      const sh = (c: string) => {
        const p = Bun.spawnSync(['sh', '-c', c], {
          cwd: dir,
          env: { PATH: process.env.PATH ?? '', HOME: pasta, GIT_CONFIG_NOSYSTEM: '1' },
          stdout: 'pipe',
          stderr: 'pipe',
        })
        return { codigo: p.exitCode ?? 1, saida: `${p.stdout}${p.stderr}`, estouro: null }
      }
      sh(
        'git init -q -b feat/atual && git remote add origin https://github.com/time/app.git && git -c user.email=a@b.c -c user.name=a commit -q --allow-empty -m x',
      )
      const db = new Banco()
      const p = db.criaPessoa('push@b.c', 'Ana', 'x')
      const w = db.criaWorkspace('Time', p.id)
      const agente = db.criaAgente(w.id, {
        nome: 'Bia',
        funcao: 'QA',
        cor: 'turquoise',
        instrucoes: '',
        provedor: 'demo',
        modelo: 'demo',
      })
      const ctx = {
        db,
        agente,
        execucao: { id: 'x-push' } as never,
        pasta,
        avisa: () => {},
        partes: [],
        enfileira: () => {},
        comandos: { segundos: 30, maxSaidaKb: 64 },
      }
      await anotaPushes(ctx, 'cd copia && git push origin HEAD:feat/pr && git push')
      expect(autoresDoPr(db, 'time/app', ['feat/pr'], null).has(agente.id)).toBe(true)
      expect(autoresDoPr(db, 'time/app', ['feat/atual'], null).has(agente.id)).toBe(true)
      expect(autoresDoPr(db, 'time/app', ['outro'], null).size).toBe(0)
      expect(db.autoriaDoPr('time/app', ['feat/pr'], null)[0]?.papel).toBe('pushed')
    } finally {
      rmSync(pasta, { recursive: true, force: true })
    }
  })
})
