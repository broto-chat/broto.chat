import type { Connection } from '@broto/types'
import { useState } from 'react'
import { api } from '../../../client/api'
import { go } from '../../../client/route'
import { useAppState } from '../../../client/store'
import { useT } from '../../../common/i18n'
import { useLoad } from '../../../hooks/load'
import { Button } from '../../../primitives/base'
import { Choice } from '../../../primitives/Choice'
import { Icon } from '../../../primitives/Icon'
import { agentOption } from '../../../primitives/options'
import { appRoutine, whoDoes } from './appRoutine'

const seenKey = (id: string) => `broto:rotina-do-app:${id}`
const alreadySeen = (id: string) => {
  try {
    return localStorage.getItem(seenKey(id)) !== null
  } catch {
    return false
  }
}
const seenMark = (id: string) => {
  try {
    localStorage.setItem(seenKey(id), '1')
  } catch {}
}

export function SuggestedRoutine({ conexao }: { conexao: Connection }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const panel = useAppState((e) => e.painel)
  const model = appRoutine(conexao.app)
  const [closed, setClosed] = useState(() => alreadySeen(conexao.id))
  const [existing, setExisting] = useState(false)
  const candidates = panel ? whoDoes(panel.agentes, conexao, panel.workspace.ajustes.principalId) : []
  const [agentId, setAgentId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState<{ id: string; agente: string } | null>(null)
  const who = agentId || candidates[0]?.id || ''

  useLoad(() => {
    if (!model || closed) return
    api
      .rotinas(ws)
      .then((rs) => setExisting(rs.some((r) => r.nome === model.nome)))
      .catch(() => {})
  }, [ws, model, closed])

  if (!model || !panel || conexao.estado !== 'connected' || existing || (closed && !created)) return null

  const close = () => {
    seenMark(conexao.id)
    setClosed(true)
  }
  const create = async () => {
    const agent = candidates.find((a) => a.id === who)
    if (!agent) return
    setBusy(true)
    setError('')
    try {
      const conversation =
        panel.conversas.find((c) => c.agenteId === agent.id) ?? (await api.conversaCom(ws, agent.id))
      const r = await api.criaRotina(ws, {
        agenteId: agent.id,
        nome: model.nome,
        quando: model.quando,
        instrucao: model.instrucao(conexao.nome),
        conversaId: conversation.id,
      })
      await api.rodaRotina(ws, r.id).catch(() => {})
      seenMark(conexao.id)
      setCreated({ id: r.id, agente: agent.nome })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (created)
    return (
      <section className="rotina-sugerida feita" aria-live="polite">
        <Icon nome="ok" tamanho={16} />
        <p>
          <strong>{model.nome}</strong>{' '}
          {t('settings.apps.suggested.created', { agente: created.agente, quando: model.quandoTexto })}
        </p>
        <Button pequeno tipo="fantasma" onClick={() => go(`/w/${ws}/trabalho/rotinas`)}>
          {t('settings.apps.suggested.seeRoutines')}
        </Button>
      </section>
    )

  return (
    <section className="rotina-sugerida" aria-label={t('settings.apps.suggested.label')}>
      <div className="rotina-sugerida-topo">
        <Icon nome="relogio" tamanho={16} />
        <div>
          <p className="rotina-sugerida-titulo">
            {model.nome} <span className="discreto">· {model.quandoTexto}</span>
          </p>
          <p className="discreto pequeno">{model.instrucao(conexao.nome)}</p>
        </div>
      </div>
      {candidates.length ? (
        <div className="rotina-sugerida-acoes">
          <Choice
            rotulo={t('settings.apps.suggested.who')}
            valor={who}
            opcoes={candidates.map((a) => agentOption(a))}
            muda={setAgentId}
            tamanho="p"
          />
          <span className="espaco" />
          <Button pequeno tipo="fantasma" onClick={close}>
            {t('settings.apps.suggested.notNow')}
          </Button>
          <Button pequeno tipo="principal" onClick={create} disabled={busy}>
            {busy ? t('settings.apps.suggested.creating') : t('settings.apps.suggested.create')}
          </Button>
        </div>
      ) : (
        <div className="rotina-sugerida-acoes">
          <p className="discreto pequeno">{t('settings.apps.suggested.noAgent')}</p>
          <span className="espaco" />
          <Button pequeno tipo="fantasma" onClick={close}>
            {t('settings.apps.suggested.notNow')}
          </Button>
        </div>
      )}
      {error && <p className="erro-texto pequeno">{error}</p>}
    </section>
  )
}
