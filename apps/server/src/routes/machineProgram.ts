import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PROTOCOL_VERSION } from '@broto/types'
import type { RouteContext } from '../http/context'

export function machineProgramRoutes({ app, cfg, dirMaquina }: RouteContext) {
  let program: Promise<string> | null = null
  app.get('/api/machine/install.sh', async (c) => {
    const sh = await readFile(join(dirMaquina, 'instalar.sh'), 'utf8')
    c.header('content-type', 'text/x-shellscript; charset=utf-8')
    return c.body(sh.replaceAll('__SERVIDOR__', cfg.PUBLIC_URL.replace(/\/$/, '')))
  })
  const readyProgram = async () => {
    program ??= Bun.build({
      entrypoints: [join(dirMaquina, 'src', 'main.ts')],
      target: 'bun',
      minify: true,
    }).then(async (r) => {
      const output = r.outputs[0]
      if (!r.success || !output)
        throw new Error(r.logs.map(String).join('\n') || 'could not build the program')
      return output.text()
    })
    return program.catch((e) => {
      program = null
      throw e
    })
  }
  app.get('/api/machine/program.js', async (c) => {
    const js = await readyProgram()
    c.header('content-type', 'text/javascript; charset=utf-8')
    return c.body(js)
  })
  app.get('/api/machine/program.json', async (c) => {
    const js = await readyProgram()
    return c.json({
      protocolo: PROTOCOL_VERSION,
      sha256: new Bun.CryptoHasher('sha256').update(js).digest('hex'),
    })
  })
}
