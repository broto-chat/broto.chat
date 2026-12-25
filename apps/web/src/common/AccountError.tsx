import { go } from '../client/route'
import { useAppState } from '../client/store'
import { Button } from '../primitives/base'
import { errorAction, errorText } from '../primitives/errorAction'
import { Icon } from '../primitives/Icon'

export function AccountError({
  texto,
  codigo,
  compacto,
}: {
  texto: string
  codigo?: string
  compacto?: boolean
}) {
  const ws = useAppState((e) => e.ws) as string
  const action = errorAction(codigo)
  return (
    <div className={`${compacto ? 'bolha-erro' : 'cartao-erro'} erro-conta`} role="alert">
      <Icon nome="aviso" tamanho={compacto ? 14 : 16} />
      <span className="erro-conta-texto">{errorText(texto, codigo)}</span>
      {action && (
        <Button pequeno onClick={() => go(`/w/${ws}/ajustes/ia`)}>
          {action.rotulo}
        </Button>
      )}
    </div>
  )
}
