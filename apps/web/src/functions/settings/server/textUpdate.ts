import type { UpdateState } from '@broto/types'
import { t } from '../../../common/i18n'

export type Range =
  | { de: 'app'; versao: string }
  | { de: 'servidor'; versao: string; botao: boolean; atualizando: boolean }
  | null

export function rangeOf(
  app: { disponivel: string | null } | null,
  server: UpdateState | null,
  after: string | null,
): Range {
  if (app?.disponivel && app.disponivel !== after) return { de: 'app', versao: app.disponivel }
  if (!server || server.modo === 'nenhum') return null
  if (server.atualizandoDesde && server.nova)
    return { de: 'servidor', versao: server.nova.versao, botao: false, atualizando: true }
  if (!server.nova || server.nova.versao === after) return null
  return { de: 'servidor', versao: server.nova.versao, botao: server.podeAplicar, atualizando: false }
}

export function situation(e: UpdateState): string {
  if (e.atualizandoDesde)
    return t('settings.server.status.updating', {
      versao: e.nova?.versao ?? t('settings.server.status.newVersionFallback'),
    })
  if (e.resultado && !e.resultado.ok)
    return e.resultado.erro
      ? t('settings.server.status.failedWithError', { erro: e.resultado.erro })
      : t('settings.server.status.failed')
  if (e.nova) return t('settings.server.status.ready', { versao: e.nova.versao })
  if (e.erro) return t('settings.server.status.checkFailed', { erro: e.erro })
  if (e.resultado?.ok && e.resultado.versao === e.atual)
    return t('settings.server.status.updated', { versao: e.atual })
  return t('settings.server.status.upToDate')
}

export function shortNotes(notes: string, max = 8): string[] {
  return notes
    .split('\n')
    .map((l) =>
      l
        .replace(/^#+\s*/, '')
        .replace(/^[-*]\s+/, '')
        .trim(),
    )
    .filter((l) => l && !/^\W*full changelog/i.test(l))
    .slice(0, max)
}

export const changeItems = (notes: string) =>
  notes.split('\n').flatMap((l) => l.match(/^\s*[-*]\s+(\S.*?)\s*$/)?.[1] ?? [])

export const percentOf = (b: { feitos: number; total: number } | null) =>
  b?.total ? Math.min(100, Math.floor((b.feitos * 100) / b.total)) : null
