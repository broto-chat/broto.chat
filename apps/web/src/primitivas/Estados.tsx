import { translate } from '@broto/tipos'
import { useRef } from 'react'
import { useFoco } from '../ganchos/dom'
import { Botao } from './base'

export function Esqueleto({
  rotulo = translate('ui.states.loading'),
  linhas = 3,
  alturaMinima,
}: {
  rotulo?: string
  linhas?: number
  alturaMinima?: number
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: the spec asks for role=status with aria-busy on a box of lines
    <div
      className="esqueleto"
      role="status"
      aria-busy="true"
      aria-label={rotulo}
      style={alturaMinima ? { minHeight: alturaMinima } : undefined}
    >
      {Array.from({ length: linhas }, (_, i) => (
        <span key={i} className="esqueleto-linha" />
      ))}
    </div>
  )
}

export function Falha({
  titulo = translate('ui.states.failedTitle'),
  texto = translate('ui.states.failedText'),
  aoTentar,
  nivel = 'h2',
}: {
  titulo?: string
  texto?: string
  aoTentar: () => void
  nivel?: 'h2' | 'h3' | 'h4'
}) {
  const Titulo = nivel
  const caixa = useRef<HTMLDivElement>(null)
  useFoco(() => caixa.current?.querySelector('button'), [])
  return (
    <div className="falha" role="alert" ref={caixa}>
      <Titulo className="falha-titulo">{titulo}</Titulo>
      <p className="falha-texto">{texto}</p>
      <Botao onClick={aoTentar}>{translate('ui.states.retry')}</Botao>
    </div>
  )
}
