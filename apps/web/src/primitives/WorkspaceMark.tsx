import { readIcon, symbolOfId } from '@broto/types'
import { ProfileIcon } from './ProfileIcon'

export function WorkspaceMark({
  id,
  symbol,
  logo,
  size = 28,
}: {
  id: string
  symbol?: string | null
  logo?: string | null
  size?: number
}) {
  if (logo) return <img className="marca-workspace" src={logo} alt="" width={size} height={size} />
  const chosen = readIcon(symbol)
  const icon = chosen && chosen.forma !== 'mascote' ? chosen : symbolOfId(id)
  return (
    <span className="marca-workspace" aria-hidden="true" style={{ width: size, height: size }}>
      <ProfileIcon {...icon} tamanho={size} />
    </span>
  )
}
