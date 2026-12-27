import { translate } from '@broto/types'
import { useRef } from 'react'
import { useFocus } from '../hooks/dom'
import { Button } from './base'

export function Skeleton({
  label = translate('ui.states.loading'),
  lines = 3,
  minHeight,
}: {
  label?: string
  lines?: number
  minHeight?: number
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: the spec asks for role=status with aria-busy on a box of lines
    <div
      className="esqueleto"
      role="status"
      aria-busy="true"
      aria-label={label}
      style={minHeight ? { minHeight } : undefined}
    >
      {Array.from({ length: lines }, (_, i) => (
        <span key={i} className="esqueleto-linha" />
      ))}
    </div>
  )
}

export function Failure({
  title = translate('ui.states.failedTitle'),
  text = translate('ui.states.failedText'),
  onTry,
  level = 'h2',
}: {
  title?: string
  text?: string
  onTry: () => void
  level?: 'h2' | 'h3' | 'h4'
}) {
  const Title = level
  const inbox = useRef<HTMLDivElement>(null)
  useFocus(() => inbox.current?.querySelector('button'), [])
  return (
    <div className="falha" role="alert" ref={inbox}>
      <Title className="falha-titulo">{title}</Title>
      <p className="falha-texto">{text}</p>
      <Button onClick={onTry}>{translate('ui.states.retry')}</Button>
    </div>
  )
}
