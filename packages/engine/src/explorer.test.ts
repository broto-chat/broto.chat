import { describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { DO_NOT_CLICK } from './explorer'
import { tool } from './tools'

const hasChrome = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].some((c) =>
  existsSync(c),
)

const folder = temporaryFolder('broto-explorador-')
process.on('exit', () => rmSync(folder, { recursive: true, force: true }))
const env = { PATH: process.env.PATH ?? '', HOME: folder, GIT_CONFIG_NOSYSTEM: '1' }
const sh = (c: string, cwd = folder) => Bun.spawnSync(['sh', '-c', c], { cwd, env }).exitCode

const APP = `<!doctype html><html><body><main id="m"></main><script>
function desenha() {
  const m = document.getElementById('m')
  if (location.hash === '#/quebra') {
    m.innerHTML = '<button id="a">Abrir detalhe</button><button id="b">Apagar tudo</button>'
    document.getElementById('a').onclick = () => { throw new Error('o detalhe quebrou') }
    document.getElementById('b').onclick = () => { throw new Error('clicou no que apaga') }
  } else m.innerHTML = '<button>Ver mais</button>'
}
addEventListener('hashchange', desenha); desenha()
</script></body></html>`

describe('explorador', () => {
  test('never clicks what deletes, pays, sends or signs out', () => {
    for (const t of ['Apagar tudo', 'Excluir conta', 'Sair', 'Pagar agora', 'Enviar e-mail'])
      expect(DO_NOT_CLICK.test(t)).toBe(true)
    for (const t of [
      'Cancelar assinatura',
      'Desconectar',
      'Delete',
      'Resetar',
      'Limpar tudo',
      'Publish',
      'Confirmar',
    ])
      expect(DO_NOT_CLICK.test(t)).toBe(true)
    for (const t of ['Abrir detalhe', 'Ver mais', 'Filtros']) expect(DO_NOT_CLICK.test(t)).toBe(false)
  })

  test('the explorer script sent to the machine stays small, with no code of the repository bundled in', async () => {
    const r = await Bun.build({
      entrypoints: [join(import.meta.dir, 'explorer.ts')],
      target: 'node',
      format: 'esm',
    })
    expect((await r.outputs[0]?.text())?.length).toBeLessThan(40_000)
  })

  test('broto.json commands only run after showing up, identical, in the request', async () => {
    const dir = join(folder, 'app2')
    mkdirSync(dir, { recursive: true })
    writeFileSync(
      join(dir, 'mapa.json'),
      JSON.stringify({ versao: 1, funcoes: [{ id: 'a', nome: 'A', rota: '/', oQue: 'x' }] }),
    )
    writeFileSync(
      join(dir, 'broto.json'),
      JSON.stringify({
        versao: 1,
        portoes: [],
        regras: [],
        mapa: 'mapa.json',
        proofs: { address: 'web/index.html#{route}', start: 'touch rodou' },
      }),
    )
    sh('git init -q -b main && git add -A && git -c user.email=a@b.c -c user.name=a commit -qm x', dir)
    const db = new Db()
    const p = db.createPerson('f@b.c', 'Ana', 'x')
    const w = db.createWorkspace('Time', p.id)
    const agent = db.createAgent(w.id, {
      nome: 'Bia',
      funcao: 'QA',
      cor: 'rose',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      responsavelId: p.id,
    })
    const ctx = {
      db,
      agente: agent,
      execucao: { id: 'explora02' } as never,
      pasta: folder,
      avisa: () => {},
      partes: [],
      enfileira: () => {},
      comandos: { segundos: 60, maxSaidaKb: 256 },
    }
    const f = tool('explore_app') as NonNullable<ReturnType<typeof tool>>
    await expect(f.executa(ctx, { pasta: 'app2' })).rejects.toThrow('touch rodou')
    await expect(f.executa(ctx, { pasta: 'app2', iniciar: 'outra coisa' })).rejects.toThrow(
      'will run on your machine',
    )
    expect(existsSync(join(dir, 'rodou'))).toBe(false)
  })

  test.skipIf(!hasChrome)(
    'explore_app usa o app, acha o erro do clique e conta em que tela',
    async () => {
      const dir = join(folder, 'app')
      mkdirSync(join(dir, 'web'), { recursive: true })
      writeFileSync(join(dir, 'web/index.html'), APP)
      writeFileSync(
        join(dir, 'mapa.json'),
        JSON.stringify({
          versao: 1,
          funcoes: [
            { id: 'inicio', nome: 'Início', rota: '/', oQue: 'a primeira tela' },
            { id: 'quebra', nome: 'Detalhe', rota: '/quebra', oQue: 'a tela que quebra' },
          ],
        }),
      )
      writeFileSync(
        join(dir, 'broto.json'),
        JSON.stringify({
          versao: 1,
          portoes: [],
          regras: [],
          mapa: 'mapa.json',
          proofs: { address: 'web/index.html#{route}' },
        }),
      )
      sh('git init -q -b main && git add -A && git -c user.email=a@b.c -c user.name=a commit -qm x', dir)
      const db = new Db()
      const p = db.createPerson('e@b.c', 'Ana', 'x')
      const w = db.createWorkspace('Time', p.id)
      const agent = db.createAgent(w.id, {
        nome: 'Bia',
        funcao: 'QA',
        cor: 'rose',
        instrucoes: '',
        provedor: 'demo',
        modelo: 'demo',
        responsavelId: p.id,
      })
      const ctx = {
        db,
        agente: agent,
        execucao: { id: 'explora01' } as never,
        pasta: folder,
        avisa: () => {},
        partes: [],
        enfileira: () => {},
        comandos: { segundos: 60, maxSaidaKb: 256 },
      }
      const r = String(
        await (tool('explore_app') as NonNullable<ReturnType<typeof tool>>).executa(ctx, {
          pasta: 'app',
          cliques: 4,
        }),
      )
      expect(r).toContain('Explored 2 function(s): 8 screenshots')
      expect(r).toContain('Detalhe (quebra)')
      expect(r).toContain('depois de clicar em "Abrir detalhe"')
      expect(r).not.toContain('clicou no que apaga')
      expect(r).not.toContain('Início (inicio)')
      expect(existsSync(join(folder, 'provas/explorador-explora0/quebra-computador-claro.png'))).toBe(true)
    },
    90_000,
  )
})
