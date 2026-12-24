import { go } from '../../cliente/route'
import { useEstado } from '../../cliente/store'
import { type Key, useT } from '../../comum/i18n'
import { SectionPage } from '../../primitivas/Page'
import { Brain } from './Brain'
import { Files } from './Files'
import { Skills } from './Skills'

const TABS: [string, Key][] = [
  ['arquivos', 'library.tab.files'],
  ['habilidades', 'library.tab.skills'],
  ['wiki', 'library.tab.brain'],
]

export function Library({ aba, id }: { aba: string; id?: string | undefined }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  return (
    <SectionPage
      titulo={t('library.title')}
      atual={aba}
      ir={(k) => go(`/w/${ws}/biblioteca/${k}`)}
      abas={TABS.map(([k, r]) => ({ chave: k, rotulo: t(r) }))}
    >
      {aba === 'habilidades' ? <Skills /> : aba === 'wiki' ? <Brain id={id} /> : <Files />}
    </SectionPage>
  )
}
