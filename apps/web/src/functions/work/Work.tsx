import { go } from '../../client/route'
import { useAppState } from '../../client/store'
import { type Key, useT } from '../../common/i18n'
import { SectionPage } from '../../primitives/Page'
import { Operation } from './Operation'
import { Organization } from './Organization'
import { Routines } from './Routines'
import { Tasks } from './Tasks'

const TABS: [string, Key][] = [
  ['tasks', 'work.tab.tasks'],
  ['routines', 'work.tab.routines'],
  ['operation', 'work.tab.operation'],
  ['organization', 'work.tab.organization'],
]

export function Work({ tab }: { tab: string }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  return (
    <SectionPage
      title={t('work.title')}
      current={tab}
      onGo={(k) => go(`/w/${ws}/work/${k}`)}
      tabs={TABS.map(([k, r]) => ({ chave: k, rotulo: t(r) }))}
    >
      {tab === 'tasks' && <Tasks />}
      {tab === 'routines' && <Routines />}
      {tab === 'operation' && <Operation />}
      {tab === 'organization' && <Organization />}
    </SectionPage>
  )
}
