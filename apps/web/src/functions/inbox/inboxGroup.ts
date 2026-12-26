import { type InboxItem, screenLocale } from '@broto/types'
import { accountProblem, type ProblemButton, readableLine } from '../../common/accountProblem'
import { t } from '../../common/i18n'

export type GroupedItem = InboxItem & {
  chaves: string[]
  vezes: number
  button: ProblemButton | null
  details: string[]
}

export interface Permissions {
  accounts: boolean
  apps: boolean
}

const OWN_SUPPORT = ['pedido_grande_demais', 'contexto_estourado', 'reply_cut']

function groupKey(i: InboxItem) {
  if (!i.erro) return `${i.titulo}\u0000${i.texto}`
  if (i.erro.codigo) return `${i.erro.codigo}\u0000${i.erro.provedor}`
  return `\u0000${readableLine(i.erro.detalhe)}`
}

function whoStopped(names: string[]) {
  const shown = names.slice(0, 3)
  if (names.length > 3) return t('ui.error.stopped.more', { names: shown.join(', '), n: names.length - 3 })
  const list = new Intl.ListFormat(screenLocale(), { type: 'conjunction' }).format(shown)
  return t(shown.length > 1 ? 'ui.error.stopped.several' : 'ui.error.stopped.one', { names: list })
}

function describe(item: GroupedItem, names: string[], permissions: Permissions): GroupedItem {
  const failure = item.erro
  if (!failure) return item
  const problem = accountProblem({ ...failure, texto: failure.detalhe }, { ...permissions, agent: names[0] })
  const { codigo } = failure
  let text = problem.support
  if (codigo && !OWN_SUPPORT.includes(codigo)) {
    const stopped = whoStopped(names)
    text = !problem.button && codigo !== 'falha_do_provedor' ? `${stopped} ${problem.support}` : stopped
  }
  return { ...item, titulo: problem.title, texto: text, button: problem.button }
}

export function groupFailures(items: InboxItem[], permissions: Permissions): GroupedItem[] {
  const outside: GroupedItem[] = []
  const byGroup = new Map<string, { item: GroupedItem; names: Set<string> }>()
  for (const i of items) {
    const details = i.erro ? [i.erro.detalhe] : []
    const base: GroupedItem = { ...i, chaves: [i.chave], vezes: 1, button: null, details }
    if (i.tipo !== 'falha') {
      outside.push(base)
      continue
    }
    const k = groupKey(i)
    const g = byGroup.get(k)
    if (!g) {
      byGroup.set(k, { item: base, names: new Set([i.autor]) })
      outside.push(base)
      continue
    }
    g.names.add(i.autor)
    g.item.chaves.push(i.chave)
    g.item.vezes += 1
    for (const d of details) if (!g.item.details.includes(d)) g.item.details.push(d)
    if (i.em > g.item.em)
      Object.assign(g.item, { em: i.em, alvo: i.alvo, agenteId: i.agenteId, autor: i.autor })
  }
  const grouped = new Map([...byGroup.values()].map((g) => [g.item, [...g.names]]))
  return outside.map((o) => (grouped.has(o) ? describe(o, grouped.get(o) ?? [], permissions) : o))
}
