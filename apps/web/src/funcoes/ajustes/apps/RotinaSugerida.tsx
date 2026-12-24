import type { Connection } from '@broto/types'
import { useState } from 'react'
import { api } from '../../../cliente/api'
import { go } from '../../../cliente/route'
import { useEstado } from '../../../cliente/store'
import { useT } from '../../../comum/i18n'
import { useLoad } from '../../../ganchos/load'
import { Button } from '../../../primitivas/base'
import { Choice } from '../../../primitivas/Choice'
import { Icon } from '../../../primitivas/Icon'
import { agentOption } from '../../../primitivas/options'
import { quemFaz, rotinaDoApp } from './rotinaDoApp'

const chaveVista = (id: string) => `broto:rotina-do-app:${id}`
const jaVista = (id: string) => {
  try {
    return localStorage.getItem(chaveVista(id)) !== null
  } catch {
    return false
  }
}
const marcaVista = (id: string) => {
  try {
    localStorage.setItem(chaveVista(id), '1')
  } catch {}
}

export function RotinaSugerida({ conexao }: { conexao: Connection }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const modelo = rotinaDoApp(conexao.app)
  const [fechada, setFechada] = useState(() => jaVista(conexao.id))
  const [existe, setExiste] = useState(false)
  const candidatos = painel ? quemFaz(painel.agentes, conexao, painel.workspace.ajustes.principalId) : []
  const [agenteId, setAgenteId] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const [criada, setCriada] = useState<{ id: string; agente: string } | null>(null)
  const quem = agenteId || candidatos[0]?.id || ''

  useLoad(() => {
    if (!modelo || fechada) return
    api
      .rotinas(ws)
      .then((rs) => setExiste(rs.some((r) => r.nome === modelo.nome)))
      .catch(() => {})
  }, [ws, modelo, fechada])

  if (!modelo || !painel || conexao.estado !== 'connected' || existe || (fechada && !criada)) return null

  const fecha = () => {
    marcaVista(conexao.id)
    setFechada(true)
  }
  const cria = async () => {
    const agente = candidatos.find((a) => a.id === quem)
    if (!agente) return
    setOcupado(true)
    setErro('')
    try {
      const conv =
        painel.conversas.find((c) => c.agenteId === agente.id) ?? (await api.conversaCom(ws, agente.id))
      const r = await api.criaRotina(ws, {
        agenteId: agente.id,
        nome: modelo.nome,
        quando: modelo.quando,
        instrucao: modelo.instrucao(conexao.nome),
        conversaId: conv.id,
      })
      await api.rodaRotina(ws, r.id).catch(() => {})
      marcaVista(conexao.id)
      setCriada({ id: r.id, agente: agente.nome })
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  if (criada)
    return (
      <section className="rotina-sugerida feita" aria-live="polite">
        <Icon nome="ok" tamanho={16} />
        <p>
          <strong>{modelo.nome}</strong>{' '}
          {t('settings.apps.suggested.created', { agente: criada.agente, quando: modelo.quandoTexto })}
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
            {modelo.nome} <span className="discreto">· {modelo.quandoTexto}</span>
          </p>
          <p className="discreto pequeno">{modelo.instrucao(conexao.nome)}</p>
        </div>
      </div>
      {candidatos.length ? (
        <div className="rotina-sugerida-acoes">
          <Choice
            rotulo={t('settings.apps.suggested.who')}
            valor={quem}
            opcoes={candidatos.map((a) => agentOption(a))}
            muda={setAgenteId}
            tamanho="p"
          />
          <span className="espaco" />
          <Button pequeno tipo="fantasma" onClick={fecha}>
            {t('settings.apps.suggested.notNow')}
          </Button>
          <Button pequeno tipo="principal" onClick={cria} disabled={ocupado}>
            {ocupado ? t('settings.apps.suggested.creating') : t('settings.apps.suggested.create')}
          </Button>
        </div>
      ) : (
        <div className="rotina-sugerida-acoes">
          <p className="discreto pequeno">{t('settings.apps.suggested.noAgent')}</p>
          <span className="espaco" />
          <Button pequeno tipo="fantasma" onClick={fecha}>
            {t('settings.apps.suggested.notNow')}
          </Button>
        </div>
      )}
      {erro && <p className="erro-texto pequeno">{erro}</p>}
    </section>
  )
}
