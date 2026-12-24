import { translate } from '@broto/types'
import { useRef } from 'react'
import { useFocus } from '../ganchos/dom'
import { Button } from './base'

export function Skeleton({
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

export function Failure({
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
  const Title = nivel
  const inbox = useRef<HTMLDivElement>(null)
  useFocus(() => inbox.current?.querySelector('button'), [])
  return (
    <div className="falha" role="alert" ref={inbox}>
      <Title className="falha-titulo">{titulo}</Title>
      <p className="falha-texto">{texto}</p>
      <Button onClick={aoTentar}>{translate('ui.states.retry')}</Button>
    </div>
  )
}
