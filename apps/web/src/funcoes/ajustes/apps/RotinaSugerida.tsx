import type { Connection } from '@broto/tipos'
import { useState } from 'react'
import { api } from '../../../cliente/api'
import { vai } from '../../../cliente/rota'
import { useEstado } from '../../../cliente/store'
import { useT } from '../../../comum/i18n'
import { useCarrega } from '../../../ganchos/carga'
import { Botao } from '../../../primitivas/base'
import { Escolha } from '../../../primitivas/Escolha'
import { Icone } from '../../../primitivas/Icone'
import { opcaoAgente } from '../../../primitivas/opcoes'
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

  useCarrega(() => {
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
        <Icone nome="ok" tamanho={16} />
        <p>
          <strong>{modelo.nome}</strong>{' '}
          {t('settings.apps.suggested.created', { agente: criada.agente, quando: modelo.quandoTexto })}
        </p>
        <Botao pequeno tipo="fantasma" onClick={() => vai(`/w/${ws}/trabalho/rotinas`)}>
          {t('settings.apps.suggested.seeRoutines')}
        </Botao>
      </section>
    )

  return (
    <section className="rotina-sugerida" aria-label={t('settings.apps.suggested.label')}>
      <div className="rotina-sugerida-topo">
        <Icone nome="relogio" tamanho={16} />
        <div>
          <p className="rotina-sugerida-titulo">
            {modelo.nome} <span className="discreto">· {modelo.quandoTexto}</span>
          </p>
          <p className="discreto pequeno">{modelo.instrucao(conexao.nome)}</p>
        </div>
      </div>
      {candidatos.length ? (
        <div className="rotina-sugerida-acoes">
          <Escolha
            rotulo={t('settings.apps.suggested.who')}
            valor={quem}
            opcoes={candidatos.map((a) => opcaoAgente(a))}
            muda={setAgenteId}
            tamanho="p"
          />
          <span className="espaco" />
          <Botao pequeno tipo="fantasma" onClick={fecha}>
            {t('settings.apps.suggested.notNow')}
          </Botao>
          <Botao pequeno tipo="principal" onClick={cria} disabled={ocupado}>
            {ocupado ? t('settings.apps.suggested.creating') : t('settings.apps.suggested.create')}
          </Botao>
        </div>
      ) : (
        <div className="rotina-sugerida-acoes">
          <p className="discreto pequeno">{t('settings.apps.suggested.noAgent')}</p>
          <span className="espaco" />
          <Botao pequeno tipo="fantasma" onClick={fecha}>
            {t('settings.apps.suggested.notNow')}
          </Botao>
        </div>
      )}
      {erro && <p className="erro-texto pequeno">{erro}</p>}
    </section>
  )
}
