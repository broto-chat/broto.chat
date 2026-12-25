import { timezoneHour } from '@broto/types'
import { envelope } from './outsideContent'
import { lastSeen, proveScreen, rereadCode, shownSince } from './screenSeen'
import { type Context, describePage, photo, screenKey, seenPage, timezoneOf } from './tools/common'

export const REREAD = 'releitura'

export const withReread = <T extends { actsOnScreen?: boolean; parametros: Record<string, unknown> }>(
  tool: T,
): T =>
  tool.actsOnScreen
    ? {
        ...tool,
        parametros: {
          ...tool.parametros,
          properties: {
            ...(tool.parametros.properties as Record<string, unknown>),
            [REREAD]: {
              type: 'string',
              description: 'the reread code from the latest look, only after a person has used the screen',
            },
          },
        },
      }
    : tool

function unseenReturn(ctx: Context) {
  const m = ctx.maquina
  if (!m || m.central.assumidaPor(m.id, ctx.agente.id)) return null
  const back = ctx.db.screenReturn(ctx.agente.workspaceId, m.id, ctx.agente.id)
  return back && back.em > lastSeen(screenKey(ctx)) ? back : null
}

export function acceptReread(ctx: Context, code: unknown) {
  const back = unseenReturn(ctx)
  if (back) proveScreen(screenKey(ctx), back.em, code)
}

export function rereadNote(ctx: Context, startedAt: number) {
  const back = unseenReturn(ctx)
  if (!back || !shownSince(ctx.execucao.id, screenKey(ctx), startedAt)) return ''
  return `\n\nA person used the screen. To act on it, send ${REREAD}: "${rereadCode(screenKey(ctx), back.em)}" with each screen action.`
}

export async function blockReturnedScreen(ctx: Context) {
  const back = unseenReturn(ctx)
  if (!back) return null
  const who = (back.pessoaId && ctx.db.person(back.pessoaId)?.nome) || 'A person'
  const notice = `${who} used the screen until ${timezoneHour(back.em, timezoneOf(ctx))}. Look again before acting. This action did not run.`
  const page = await seenPage(ctx, { acao: 'ler' }).then(
    (r) => envelope('page open in the browser', describePage(r.pagina, 3000)),
    () => '',
  )
  const screen = await photo(ctx, '').catch(() => null)
  return {
    notice,
    shown: {
      conteudo: [notice, page].filter(Boolean).join('\n\n'),
      ...(screen && typeof screen !== 'string' && screen.imagem ? { imagem: screen.imagem } : {}),
    },
  }
}
