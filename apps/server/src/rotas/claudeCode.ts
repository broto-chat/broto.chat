import type { Contexto } from '../http/contexto'
import { ErroPedido } from '../http/pedido'
import { VersoesClaudeCode } from '../versaoClaudeCode'

export function rotas({ w, cfg, exige }: Contexto) {
  const versoes = new VersoesClaudeCode(cfg.CLAUDE_BIN)
  let atualizando = false

  w.get('/claude-code/versao', async (c) => c.json(await versoes.estado()))

  w.post('/claude-code/atualiza', async (c) => {
    exige(c, 'chaves.ia')
    if (atualizando) throw new ErroPedido(409, 'Claude Code is already updating.')
    atualizando = true
    try {
      return c.json(await versoes.atualiza())
    } catch (e) {
      throw new ErroPedido(502, (e as Error).message)
    } finally {
      atualizando = false
    }
  })
}
