import { timezoneHour } from '@broto/types'
import { envelope } from './outsideContent'
import { lastSeen } from './screenSeen'
import { type Context, describePage, photo, seenPage, timezoneOf } from './tools/common'

export async function blockReturnedScreen(ctx: Context) {
  const m = ctx.maquina
  if (!m || !m.central.ligada(m.id) || m.central.assumidaPor(m.id, ctx.agente.id)) return null
  const back = ctx.db.screenReturn(ctx.agente.workspaceId, m.id, ctx.agente.id)
  if (!back || back.em <= Math.max(lastSeen(ctx.execucao.id), ctx.execucao.criadoEm)) return null
  const who = (back.pessoaId && ctx.db.person(back.pessoaId)?.nome) || 'A person'
  const notice = `${who} used the screen until ${timezoneHour(back.em, timezoneOf(ctx))}. Look again before acting. This action did not run.`
  const page = await seenPage(ctx, { acao: 'ler' }).then(
    (r) => envelope('page open in the browser', describePage(r.pagina, 3000)),
    () => '',
  )
  const screen = await photo(ctx, '').catch(() => null)
  return {
    notice,
    text: [notice, page].filter(Boolean).join('\n\n'),
    ...(screen && typeof screen !== 'string' && screen.imagem ? { image: screen.imagem } : {}),
  }
}
