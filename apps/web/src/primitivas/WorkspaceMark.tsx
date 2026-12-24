import { readIcon, symbolOfId } from '@broto/types'
import { ProfileIcon } from './ProfileIcon'

export function WorkspaceMark({
  id,
  simbolo,
  logo,
  tamanho = 28,
}: {
  id: string
  simbolo?: string | null
  logo?: string | null
  tamanho?: number
}) {
  if (logo) return <img className="marca-workspace" src={logo} alt="" width={tamanho} height={tamanho} />
  const chosen = readIcon(simbolo)
  const icon = chosen && chosen.forma !== 'mascote' ? chosen : symbolOfId(id)
  return (
    <span className="marca-workspace" aria-hidden="true" style={{ width: tamanho, height: tamanho }}>
      <ProfileIcon {...icon} tamanho={tamanho} />
    </span>
  )
}
