import { go } from '../../client/route'
import { useAppState } from '../../client/store'
import { type Key, useT } from '../../common/i18n'
import { SectionPage } from '../../primitives/Page'
import { Operation } from './Operation'
import { Organization } from './Organization'
import { Routines } from './Routines'
import { Tasks } from './Tasks'

const TABS: [string, Key][] = [
  ['tarefas', 'work.tab.tasks'],
  ['rotinas', 'work.tab.routines'],
  ['operacao', 'work.tab.operation'],
  ['organizacao', 'work.tab.organization'],
]

export function Work({ aba }: { aba: string }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  return (
    <SectionPage
      titulo={t('work.title')}
      atual={aba}
      ir={(k) => go(`/w/${ws}/trabalho/${k}`)}
      abas={TABS.map(([k, r]) => ({ chave: k, rotulo: t(r) }))}
    >
      {aba === 'tarefas' && <Tasks />}
      {aba === 'rotinas' && <Routines />}
      {aba === 'operacao' && <Operation />}
      {aba === 'organizacao' && <Organization />}
    </SectionPage>
  )
}
