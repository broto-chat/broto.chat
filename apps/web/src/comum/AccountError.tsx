import { go } from '../cliente/route'
import { useEstado } from '../cliente/store'
import { Button } from '../primitivas/base'
import { errorAction, errorText } from '../primitivas/errorAction'
import { Icon } from '../primitivas/Icon'

export function AccountError({
  texto,
  codigo,
  compacto,
}: {
  texto: string
  codigo?: string
  compacto?: boolean
}) {
  const ws = useEstado((e) => e.ws) as string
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
