import { type ReactNode, useRef } from 'react'
import { useSidePanel } from '../../hooks/panel'

export function SidePanel({
  label,
  onClose,
  enter,
  focus,
  back,
  children,
}: {
  label: string
  onClose: () => void
  enter: boolean
  focus: string
  back: string
  children: (close: () => void) => ReactNode
}) {
  const panel = useRef<HTMLElement>(null)
  const { leave } = useSidePanel(panel, { close: onClose, enter, entry: focus, fallback: back })
  return (
    <>
      <div className="painel-veu" aria-hidden="true" onClick={leave} />
      <aside ref={panel} className="painel-direito" aria-label={label}>
        {children(leave)}
      </aside>
    </>
  )
}
