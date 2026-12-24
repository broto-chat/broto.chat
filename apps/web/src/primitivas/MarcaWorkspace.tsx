import { readIcon, symbolOfId } from '@broto/types'
import { IconePerfil } from './IconePerfil'

export function MarcaWorkspace({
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
  const escolhido = readIcon(simbolo)
  const icone = escolhido && escolhido.forma !== 'mascote' ? escolhido : symbolOfId(id)
  return (
    <span className="marca-workspace" aria-hidden="true" style={{ width: tamanho, height: tamanho }}>
      <IconePerfil {...icone} tamanho={tamanho} />
    </span>
  )
}
