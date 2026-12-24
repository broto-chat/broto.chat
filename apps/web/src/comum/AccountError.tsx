import { go } from '../cliente/route'
import { useEstado } from '../cliente/store'
import { acaoDoErro, textoDoErro } from '../primitivas/acaoDoErro'
import { Botao } from '../primitivas/base'
import { Icone } from '../primitivas/Icone'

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
  const action = acaoDoErro(codigo)
  return (
    <div className={`${compacto ? 'bolha-erro' : 'cartao-erro'} erro-conta`} role="alert">
      <Icone nome="aviso" tamanho={compacto ? 14 : 16} />
      <span className="erro-conta-texto">{textoDoErro(texto, codigo)}</span>
      {action && (
        <Botao pequeno onClick={() => go(`/w/${ws}/ajustes/ia`)}>
          {action.rotulo}
        </Botao>
      )}
    </div>
  )
}
