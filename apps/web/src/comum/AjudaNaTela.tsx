import type { Aprovacao } from '@broto/tipos'
import { useState } from 'react'
import { api, erroDaDecisao } from '../cliente/api'
import { recarrega, useEstado } from '../cliente/store'
import { Broto } from '../primitivas/Broto'
import { Botao } from '../primitivas/base'
import { useT } from './i18n'
import { maquinaDoAgente } from './maquinas'
import { TelaAoVivo } from './TelaAoVivo'
import { aprovo } from './time'

const atualiza = () => recarrega().catch(() => {})

export function FormAjudaTela({ aprovacao }: { aprovacao: Aprovacao }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const agente = painel?.agentes.find((a) => a.id === aprovacao.agenteId)
  const [aberta, setAberta] = useState(false)
  const [recado, setRecado] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  if (!painel || !agente) return null
  const maquinaId = maquinaDoAgente(agente, painel.workspace)
  const m = painel.maquinas.find((x) => x.id === maquinaId)
  const podeAssumir = painel.permissoes.includes('maquinas.gerenciar') || aprovo(painel, eu, agente)
  const detalhe = String(aprovacao.argumentos.detalhe ?? '').trim()

  const pronto = async () => {
    setOcupado(true)
    setErro('')
    try {
      await api.responde(ws, aprovacao.id, recado.trim() || t('common.helpScreen.done'), aprovacao.versao)
      setAberta(false)
    } catch (e) {
      setErro(erroDaDecisao(e, atualiza, (e as Error).message))
    } finally {
      setOcupado(false)
    }
  }
  const naoDa = async () => {
    setOcupado(true)
    setErro('')
    try {
      await api.decide(ws, aprovacao.id, 'declined', false, undefined, aprovacao.versao)
      setAberta(false)
    } catch (e) {
      setErro(erroDaDecisao(e, atualiza, (e as Error).message))
    } finally {
      setOcupado(false)
    }
  }

  return (
    <div className="form-ajuda-tela">
      {detalhe && <p className="discreto ajuda-tela-detalhe">{detalhe}</p>}
      {!m || m.estado !== 'connected' ? (
        <p className="discreto pequeno">{t('common.helpScreen.off', { name: agente.nome })}</p>
      ) : null}
      <div className="linha">
        <Botao
          pequeno
          tipo="principal"
          icone="computador"
          disabled={!m || m.estado !== 'connected' || !podeAssumir || ocupado}
          title={podeAssumir ? undefined : t('common.helpScreen.onlyOwner', { name: agente.nome })}
          onClick={() => setAberta(true)}
        >
          {t('common.helpScreen.open', { name: agente.nome })}
        </Botao>
        <Botao pequeno disabled={ocupado} onClick={pronto}>
          {t('common.helpScreen.did')}
        </Botao>
        <span className="espaco" />
        <Botao pequeno tipo="fantasma" disabled={ocupado} onClick={naoDa}>
          {t('common.helpScreen.cantNow')}
        </Botao>
      </div>
      {erro && <p className="erro-texto">{erro}</p>}
      {aberta && m && (
        <div className="fundo-modal">
          <div
            className="tela-grande ajuda"
            role="dialog"
            aria-label={t('common.helpScreen.screenOf', { name: agente.nome })}
          >
            <div className="linha tela-grande-topo">
              <Broto
                cor={agente.cor}
                agenteId={agente.id}
                estado={agente.estado}
                expressao={agente.expressao}
                tamanho={24}
              />
              <strong>{t('common.helpScreen.screenOf', { name: agente.nome })}</strong>
              <span className="discreto pequeno">· {t('common.helpScreen.inControl')}</span>
            </div>
            <p className="ajuda-tela-pedido">{aprovacao.titulo}</p>
            <TelaAoVivo maquinaId={m.id} agenteId={agente.id} assumir aoCair={(msg) => setErro(msg)} />
            <div className="linha ajuda-tela-acoes">
              <input
                className="campo"
                placeholder={t('common.helpScreen.notePlaceholder', { name: agente.nome })}
                aria-label={t('common.helpScreen.note', { name: agente.nome })}
                value={recado}
                maxLength={500}
                onChange={(e) => setRecado(e.target.value)}
              />
              <Botao pequeno tipo="principal" icone="desfazer" disabled={ocupado} onClick={pronto}>
                {t('common.helpScreen.handBack')}
              </Botao>
              <Botao pequeno tipo="fantasma" disabled={ocupado} onClick={naoDa}>
                {t('common.helpScreen.cant')}
              </Botao>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
