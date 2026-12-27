import { go } from '../../client/route'
import { useAppState } from '../../client/store'
import { type Key, useT } from '../../common/i18n'
import { SectionPage } from '../../primitives/Page'
import { Brain } from './Brain'
import { Files } from './Files'
import { Skills } from './Skills'

const TABS: [string, Key][] = [
  ['files', 'library.tab.files'],
  ['skills', 'library.tab.skills'],
  ['wiki', 'library.tab.brain'],
]

export function Library({ tab, id }: { tab: string; id?: string | undefined }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  return (
    <SectionPage
      title={t('library.title')}
      current={tab}
      onGo={(k) => go(`/w/${ws}/library/${k}`)}
      tabs={TABS.map(([k, r]) => ({ chave: k, rotulo: t(r) }))}
    >
      {tab === 'skills' ? <Skills /> : tab === 'wiki' ? <Brain id={id} /> : <Files />}
    </SectionPage>
  )
}
