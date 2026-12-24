import type { InboxItem } from '@broto/types'
import { t } from '../../common/i18n'

export type GroupedItem = InboxItem & { chaves: string[]; vezes: number; semConta: boolean }

export const isWithoutAccount = (i: Pick<InboxItem, 'tipo' | 'texto' | 'titulo'>) =>
  i.tipo === 'falha' && /falta a chave d[ao]\s+(anthropic|openai)/i.test(`${i.titulo} ${i.texto}`)

export function groupFailures(items: InboxItem[]): GroupedItem[] {
  const outside: GroupedItem[] = []
  const byGroup = new Map<string, GroupedItem>()
  for (const i of items) {
    const withoutAccount = isWithoutAccount(i)
    const base: GroupedItem = { ...i, chaves: [i.chave], vezes: 1, semConta: withoutAccount }
    if (i.tipo !== 'falha') {
      outside.push(base)
      continue
    }
    const k = withoutAccount ? 'sem-conta' : `${i.titulo}\u0000${i.texto}`
    const g = byGroup.get(k)
    if (!g) {
      byGroup.set(k, base)
      outside.push(base)
    } else {
      g.chaves.push(i.chave)
      g.vezes += 1
      if (i.em > g.em) Object.assign(g, { em: i.em, alvo: i.alvo, agenteId: i.agenteId, autor: i.autor })
    }
  }
  return outside.map((g) =>
    g.semConta ? { ...g, titulo: t('inbox.noAccount.title'), texto: t('inbox.noAccount.text') } : g,
  )
}
