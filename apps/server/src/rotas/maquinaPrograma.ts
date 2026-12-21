import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { VERSAO_PROTOCOLO } from '@broto/tipos'
import type { Contexto } from '../http/contexto'

export function rotas({ app, cfg, dirMaquina }: Contexto) {
  let programa: Promise<string> | null = null
  app.get('/api/maquina/instalar.sh', async (c) => {
    const sh = await readFile(join(dirMaquina, 'instalar.sh'), 'utf8')
    c.header('content-type', 'text/x-shellscript; charset=utf-8')
    return c.body(sh.replaceAll('__SERVIDOR__', cfg.PUBLIC_URL.replace(/\/$/, '')))
  })
  const programaPronto = async () => {
    programa ??= Bun.build({
      entrypoints: [join(dirMaquina, 'src', 'main.ts')],
      target: 'bun',
      minify: true,
    }).then(async (r) => {
      const saida = r.outputs[0]
      if (!r.success || !saida)
        throw new Error(r.logs.map(String).join('\n') || 'could not build the program')
      return saida.text()
    })
    return programa.catch((e) => {
      programa = null
      throw e
    })
  }
  app.get('/api/maquina/programa.js', async (c) => {
    const js = await programaPronto()
    c.header('content-type', 'text/javascript; charset=utf-8')
    return c.body(js)
  })
  app.get('/api/maquina/programa.json', async (c) => {
    const js = await programaPronto()
    return c.json({
      protocolo: VERSAO_PROTOCOLO,
      sha256: new Bun.CryptoHasher('sha256').update(js).digest('hex'),
    })
  })
}
