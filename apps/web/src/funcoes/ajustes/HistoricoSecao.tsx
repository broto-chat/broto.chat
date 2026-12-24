import { FIELD_NAME, type ManagementChange, readableValue } from '@broto/tipos'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { resumoDaMudanca } from '../../comum/Gestao'
import { useT } from '../../comum/i18n'
import { useCarrega } from '../../ganchos/carga'
import { Broto } from '../../primitivas/Broto'
import { Botao, Etiqueta, iniciais, quando, Vazio } from '../../primitivas/base'
import { Escolha } from '../../primitivas/Escolha'
import { Icone } from '../../primitivas/Icone'
import { TopoAjustes } from './TopoAjustes'

export function HistoricoSecao() {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const ws = painel?.workspace.id ?? ''
  const [lista, setLista] = useState<ManagementChange[] | null>(null)
  const [filtro, setFiltro] = useState('')
  const [aberta, setAberta] = useState<string | null>(null)
  const [erro, setErro] = useState<{ id: string; texto: string } | null>(null)
  useCarrega(
    () => {
      if (!ws) return
      api
        .mudancas(ws, filtro || undefined)
        .then(setLista)
        .catch(() => setLista([]))
    },
    [ws, filtro],
    { aviso: (a) => a.tipo === 'mudanca' },
  )
  if (!painel) return null
  const agente = (id: string | null) => painel.agentes.find((a) => a.id === id)
  const pessoa = (id: string | null) => painel.membros.find((m) => m.id === id)
  const desfaz = async (m: ManagementChange) => {
    setErro(null)
    try {
      await api.desfazMudanca(ws, m.id)
    } catch (x) {
      setErro({ id: m.id, texto: (x as Error).message })
    }
  }
  return (
    <section className="grupo-ajustes">
      <TopoAjustes titulo={t('settings.history.title')} texto={t('settings.history.hint')}>
        <Escolha
          rotulo={t('settings.history.filter')}
          tamanho="p"
          valor={filtro}
          muda={setFiltro}
          opcoes={[
            { valor: '', rotulo: t('settings.history.filter.all') },
            { valor: ws, rotulo: t('settings.history.filter.workspace') },
            ...painel.agentes.map((a) => ({ valor: a.id, rotulo: a.nome })),
            ...painel.membros.map((x) => ({ valor: x.id, rotulo: x.nome })),
            ...painel.setores.map((x) => ({
              valor: x.id,
              rotulo: t('settings.history.filter.sector', { nome: x.nome }),
            })),
            ...painel.cargosTime.map((x) => ({
              valor: x.id,
              rotulo: t('settings.history.filter.role', { nome: x.nome }),
            })),
          ]}
        />
      </TopoAjustes>
      {!lista ? (
        <p className="discreto">{t('settings.history.loading')}</p>
      ) : lista.length === 0 ? (
        <Vazio
          titulo={t('settings.history.empty.title')}
          texto={t('settings.history.empty.hint')}
          estado="idle"
        />
      ) : (
        <ul className="historico-lista">
          {lista.map((m) => {
            const ag = m.autorTipo === 'agent' ? agente(m.autorId) : undefined
            const p = m.autorTipo === 'person' ? pessoa(m.autorId) : undefined
            const emNome = m.autorTipo === 'agent' ? pessoa(m.emNomeDe) : undefined
            const abre = aberta === m.id
            const campos =
              m.acao === 'apagar'
                ? Object.entries(m.antes ?? {})
                    .filter(([, v]) => v === null || typeof v !== 'object')
                    .map(([k]) => k)
                : Object.keys(m.depois)
            const semVolta = m.acao === 'apagar' && ['cofre', 'conexao', 'maquina'].includes(m.alvoTipo)
            return (
              <li key={m.id} className={m.desfeitaEm ? 'desfeita' : ''}>
                <div className="historico-linha">
                  <span className="historico-autor" title={ag?.nome ?? p?.nome ?? ''}>
                    {ag ? (
                      <Broto cor={ag.cor} agenteId={ag.id} expressao={ag.expressao} tamanho={22} />
                    ) : (
                      <span className="avatar-pessoa pequeno">{iniciais(p?.nome ?? '?')}</span>
                    )}
                  </span>
                  <button
                    type="button"
                    className="historico-texto"
                    aria-expanded={abre}
                    onClick={() => setAberta(abre ? null : m.id)}
                  >
                    <span>
                      <strong>{ag?.nome ?? p?.nome ?? t('settings.history.someone')}</strong>{' '}
                      {resumoDaMudanca(m).replace(/^./, (x) => x.toLowerCase())}
                      {m.desfeitaEm && <Etiqueta papel="neutro">{t('settings.history.undone')}</Etiqueta>}
                    </span>
                    <span className="discreto pequeno">
                      {quando(m.criadoEm)}
                      {emNome ? t('settings.history.onBehalf', { nome: emNome.nome }) : ''}
                      {m.propostaId ? t('settings.history.byProposal') : ''}
                      {m.motivo ? ` · ${m.motivo}` : ''}
                    </span>
                  </button>
                  {!m.desfeitaEm && m.acao !== 'desfazer' && !semVolta && (
                    <Botao pequeno tipo="fantasma" icone="desfazer" onClick={() => desfaz(m)}>
                      {t('settings.history.undo')}
                    </Botao>
                  )}
                </div>
                {erro?.id === m.id && <p className="erro-texto pequeno">{erro.texto}</p>}
                {abre && (
                  <dl className="historico-diff">
                    {campos.map((k) => (
                      <div key={k}>
                        <dt>{FIELD_NAME[k] ?? k}</dt>
                        {m.antes && (
                          <dd className="antes">
                            <Icone nome="menos" tamanho={11} /> <code>{readableValue(m.antes[k])}</code>
                          </dd>
                        )}
                        <dd className="depois">
                          <Icone nome="mais" tamanho={11} /> <code>{readableValue(m.depois[k])}</code>
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
