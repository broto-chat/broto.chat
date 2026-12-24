import type { RouteContext } from '../http/context'
import { RequestError } from '../http/request'
import { VersoesClaudeCode } from '../versaoClaudeCode'

export function claudeCodeRoutes({ w, cfg, exige }: RouteContext) {
  const versions = new VersoesClaudeCode(cfg.CLAUDE_BIN)
  let atualizando = false

  w.get('/claude-code/version', async (c) => c.json(await versions.estado()))

  w.post('/claude-code/update', async (c) => {
    exige(c, 'chaves.ia')
    if (atualizando) throw new RequestError(409, 'Claude Code is already updating.')
    atualizando = true
    try {
      return c.json(await versions.atualiza())
    } catch (e) {
      throw RequestError.from(502, e)
    } finally {
      atualizando = false
    }
  })
}
