import { ehCodigoErroConta, erroAntigoLegivel, type Parte, textoErroConta } from '@broto/tipos'
import { useState } from 'react'
import { vai } from '../cliente/rota'
import { useEstado, usePode } from '../cliente/store'
import { Botao } from '../primitivas/base'
import { Icone } from '../primitivas/Icone'
import { useT } from './i18n'

export function ErroConta({
  parte,
  agente,
  vezes = 1,
  tentaDeNovo,
  compacto,
}: {
  parte: Extract<Parte, { tipo: 'erro' }>
  agente?: string | undefined
  vezes?: number | undefined
  tentaDeNovo?: (() => unknown) | undefined
  compacto?: boolean
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const fuso = useEstado((e) => e.painel?.workspace.ajustes.fuso)
  const podeContas = usePode('chaves.ia')
  const [enviando, setEnviando] = useState(false)
  const { codigo, conta, voltaEm } = parte
  const erro = ehCodigoErroConta(codigo)
    ? textoErroConta(
        { codigo, ...(conta ? { conta } : {}), ...(voltaEm ? { voltaEm } : {}) },
        { agente, fuso, podeContas },
      )
    : {
        titulo: t('ui.error.couldntFinish'),
        apoio: codigo ? parte.texto : erroAntigoLegivel(parte.texto),
        acao: null,
        rotulo: null,
      }
  const refaz = async () => {
    setEnviando(true)
    try {
      await tentaDeNovo?.()
    } finally {
      setEnviando(false)
    }
  }
  const pedeDeNovo = erro.acao === 'tentar_de_novo'
  return (
    <div className={`${compacto ? 'bolha-erro' : 'cartao-erro'} erro-conta`} role="status">
      <Icone nome="aviso" tamanho={compacto ? 14 : 16} />
      <div className="erro-conta-miolo">
        <span className="erro-conta-titulo">
          {erro.titulo}
          {vezes > 1 && <span className="discreto"> ×{vezes}</span>}
        </span>
        <span className="erro-conta-apoio">{erro.apoio}</span>
        {erro.rotulo && (!pedeDeNovo || tentaDeNovo) && (
          <span className="erro-conta-acao">
            <Botao
              pequeno
              tipo="secundario"
              disabled={enviando}
              onClick={pedeDeNovo ? refaz : () => vai(`/w/${ws}/ajustes/ia`)}
            >
              {erro.rotulo}
            </Botao>
          </span>
        )}
      </div>
    </div>
  )
}
