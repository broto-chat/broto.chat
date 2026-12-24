import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { type Chave, useT } from '../../comum/i18n'
import { PaginaDeSecoes } from '../../primitivas/Pagina'
import { Operacao } from './Operacao'
import { Organizacao } from './Organizacao'
import { Rotinas } from './Rotinas'
import { Tarefas } from './Tarefas'

const ABAS: [string, Chave][] = [
  ['tarefas', 'work.tab.tasks'],
  ['rotinas', 'work.tab.routines'],
  ['operacao', 'work.tab.operation'],
  ['organizacao', 'work.tab.organization'],
]

export function Trabalho({ aba }: { aba: string }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  return (
    <PaginaDeSecoes
      titulo={t('work.title')}
      atual={aba}
      ir={(k) => vai(`/w/${ws}/trabalho/${k}`)}
      abas={ABAS.map(([k, r]) => ({ chave: k, rotulo: t(r) }))}
    >
      {aba === 'tarefas' && <Tarefas />}
      {aba === 'rotinas' && <Rotinas />}
      {aba === 'operacao' && <Operacao />}
      {aba === 'organizacao' && <Organizacao />}
    </PaginaDeSecoes>
  )
}
