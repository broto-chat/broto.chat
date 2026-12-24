import { ClaudeCodeVersions } from '../claudeCodeVersion'
import type { RouteContext } from '../http/context'
import { RequestError } from '../http/request'

export function claudeCodeRoutes({ w, cfg, exige }: RouteContext) {
  const versions = new ClaudeCodeVersions(cfg.CLAUDE_BIN)
  let atualizando = false

  w.get('/claude-code/version', async (c) => c.json(await versions.state()))

  w.post('/claude-code/update', async (c) => {
    exige(c, 'chaves.ia')
    if (atualizando) throw new RequestError(409, 'Claude Code is already updating.')
    atualizando = true
    try {
      return c.json(await versions.update())
    } catch (e) {
      throw RequestError.from(502, e)
    } finally {
      atualizando = false
    }
  })
}
