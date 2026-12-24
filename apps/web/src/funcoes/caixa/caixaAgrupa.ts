import type { InboxItem } from '@broto/tipos'
import { t } from '../../comum/i18n'

export type ItemAgrupado = InboxItem & { chaves: string[]; vezes: number; semConta: boolean }

export const ehSemConta = (i: Pick<InboxItem, 'tipo' | 'texto' | 'titulo'>) =>
  i.tipo === 'falha' && /falta a chave d[ao]\s+(anthropic|openai)/i.test(`${i.titulo} ${i.texto}`)

export function agrupaFalhas(itens: InboxItem[]): ItemAgrupado[] {
  const fora: ItemAgrupado[] = []
  const porGrupo = new Map<string, ItemAgrupado>()
  for (const i of itens) {
    const semConta = ehSemConta(i)
    const base: ItemAgrupado = { ...i, chaves: [i.chave], vezes: 1, semConta }
    if (i.tipo !== 'falha') {
      fora.push(base)
      continue
    }
    const k = semConta ? 'sem-conta' : `${i.titulo}\u0000${i.texto}`
    const g = porGrupo.get(k)
    if (!g) {
      porGrupo.set(k, base)
      fora.push(base)
    } else {
      g.chaves.push(i.chave)
      g.vezes += 1
      if (i.em > g.em) Object.assign(g, { em: i.em, alvo: i.alvo, agenteId: i.agenteId, autor: i.autor })
    }
  }
  return fora.map((g) =>
    g.semConta ? { ...g, titulo: t('inbox.noAccount.title'), texto: t('inbox.noAccount.text') } : g,
  )
}
