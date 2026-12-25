import type { Approval } from '@broto/types'
import { useState } from 'react'
import { api, decisionError } from '../client/api'
import { reload, useAppState } from '../client/store'
import { Broto } from '../primitives/Broto'
import { Button } from '../primitives/base'
import { useT } from './i18n'
import { LiveScreen } from './LiveScreen'
import { agentMachine } from './machines'
import { approve } from './team'

const update = () => reload().catch(() => {})

export function FormScreenHelp({ aprovacao }: { aprovacao: Approval }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const panel = useAppState((e) => e.painel)
  const eu = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  const agent = panel?.agentes.find((a) => a.id === aprovacao.agenteId)
  const [openItem, setOpenItem] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!panel || !agent) return null
  const machineId = agentMachine(agent, panel.workspace)
  const m = panel.maquinas.find((x) => x.id === machineId)
  const canAssume = panel.permissoes.includes('maquinas.gerenciar') || approve(panel, eu, agent)
  const detail = String(aprovacao.argumentos.detalhe ?? '').trim()

  const ready = async () => {
    setBusy(true)
    setError('')
    try {
      await api.responde(ws, aprovacao.id, note.trim() || t('common.helpScreen.done'), aprovacao.versao)
      setOpenItem(false)
    } catch (e) {
      setError(decisionError(e, update, (e as Error).message))
    } finally {
      setBusy(false)
    }
  }
  const notOf = async () => {
    setBusy(true)
    setError('')
    try {
      await api.decide(ws, aprovacao.id, 'declined', false, undefined, aprovacao.versao)
      setOpenItem(false)
    } catch (e) {
      setError(decisionError(e, update, (e as Error).message))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="form-ajuda-tela">
      {detail && <p className="discreto ajuda-tela-detalhe">{detail}</p>}
      {!m || m.estado !== 'connected' ? (
        <p className="discreto pequeno">{t('common.helpScreen.off', { name: agent.nome })}</p>
      ) : null}
      <div className="linha">
        <Button
          pequeno
          tipo="principal"
          icone="computador"
          disabled={!m || m.estado !== 'connected' || !canAssume || busy}
          title={canAssume ? undefined : t('common.helpScreen.onlyOwner', { name: agent.nome })}
          onClick={() => setOpenItem(true)}
        >
          {t('common.helpScreen.open', { name: agent.nome })}
        </Button>
        <Button pequeno disabled={busy} onClick={ready}>
          {t('common.helpScreen.did')}
        </Button>
        <span className="espaco" />
        <Button pequeno tipo="fantasma" disabled={busy} onClick={notOf}>
          {t('common.helpScreen.cantNow')}
        </Button>
      </div>
      {error && <p className="erro-texto">{error}</p>}
      {openItem && m && (
        <div className="fundo-modal">
          <div
            className="tela-grande ajuda"
            role="dialog"
            aria-label={t('common.helpScreen.screenOf', { name: agent.nome })}
          >
            <div className="linha tela-grande-topo">
              <Broto
                cor={agent.cor}
                agenteId={agent.id}
                estado={agent.estado}
                expressao={agent.expressao}
                tamanho={24}
              />
              <strong>{t('common.helpScreen.screenOf', { name: agent.nome })}</strong>
              <span className="discreto pequeno">· {t('common.helpScreen.inControl')}</span>
            </div>
            <p className="ajuda-tela-pedido">{aprovacao.titulo}</p>
            <LiveScreen maquinaId={m.id} agenteId={agent.id} assumir aoCair={(msg) => setError(msg)} />
            <div className="linha ajuda-tela-acoes">
              <input
                className="campo"
                placeholder={t('common.helpScreen.notePlaceholder', { name: agent.nome })}
                aria-label={t('common.helpScreen.note', { name: agent.nome })}
                value={note}
                maxLength={500}
                onChange={(e) => setNote(e.target.value)}
              />
              <Button pequeno tipo="principal" icone="desfazer" disabled={busy} onClick={ready}>
                {t('common.helpScreen.handBack')}
              </Button>
              <Button pequeno tipo="fantasma" disabled={busy} onClick={notOf}>
                {t('common.helpScreen.cant')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
