import { go } from '../../cliente/route'
import { useEstado } from '../../cliente/store'
import { type Key, useT } from '../../comum/i18n'
import { PaginaDeSecoes } from '../../primitivas/Pagina'
import { Operacao } from './Operacao'
import { Organizacao } from './Organizacao'
import { Rotinas } from './Rotinas'
import { Tarefas } from './Tarefas'

const ABAS: [string, Key][] = [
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
      ir={(k) => go(`/w/${ws}/trabalho/${k}`)}
      abas={ABAS.map(([k, r]) => ({ chave: k, rotulo: t(r) }))}
    >
      {aba === 'tarefas' && <Tarefas />}
      {aba === 'rotinas' && <Rotinas />}
      {aba === 'operacao' && <Operacao />}
      {aba === 'organizacao' && <Organizacao />}
    </PaginaDeSecoes>
  )
}
