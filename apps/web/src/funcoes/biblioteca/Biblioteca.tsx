import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { type Chave, useT } from '../../comum/i18n'
import { PaginaDeSecoes } from '../../primitivas/Pagina'
import { Arquivos } from './Arquivos'
import { Cerebro } from './Cerebro'
import { Habilidades } from './Habilidades'

const ABAS: [string, Chave][] = [
  ['arquivos', 'library.tab.files'],
  ['habilidades', 'library.tab.skills'],
  ['wiki', 'library.tab.brain'],
]

export function Biblioteca({ aba, id }: { aba: string; id?: string | undefined }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  return (
    <PaginaDeSecoes
      titulo={t('library.title')}
      atual={aba}
      ir={(k) => vai(`/w/${ws}/biblioteca/${k}`)}
      abas={ABAS.map(([k, r]) => ({ chave: k, rotulo: t(r) }))}
    >
      {aba === 'habilidades' ? <Habilidades /> : aba === 'wiki' ? <Cerebro id={id} /> : <Arquivos />}
    </PaginaDeSecoes>
  )
}
