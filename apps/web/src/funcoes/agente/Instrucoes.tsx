import type { Agent as Ag } from '@broto/types'
import { screenLocale } from '@broto/types'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { type Chave, useT } from '../../comum/i18n'
import { useCarrega } from '../../ganchos/carga'
import { quando } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'
import { Salvar, useSalva } from './comum'

export function Instrucoes({ agente }: { agente: Ag }) {
  const { t } = useT()
  const [texto, setTexto] = useState(agente.instrucoes)
  const [nome, setNome] = useState(agente.nome)
  const [funcao, setFuncao] = useState(agente.funcao)
  const { salva, estado } = useSalva(agente)
  const mudou = texto !== agente.instrucoes || nome !== agente.nome || funcao !== agente.funcao
  const atalhos: [Chave, Chave][] = [
    ['agent.instructions.todo', 'agent.instructions.todoInsert'],
    ['agent.instructions.avoid', 'agent.instructions.avoidInsert'],
    ['agent.instructions.help', 'agent.instructions.helpInsert'],
  ]
  return (
    <div className="pf-grade">
      <div className="pf-principal">
        <section className="pf-secao">
          <div className="pf-titulo">
            <h2>{t('agent.instructions.title', { name: agente.nome })}</h2>
            {mudou ? (
              <button
                type="button"
                className="tm-btn claro mini"
                disabled={estado.salvando}
                onClick={() => salva({ instrucoes: texto, nome, funcao })}
              >
                {t('agent.common.save')}
              </button>
            ) : (
              <span className="pf-fraco pf-salvo">
                <Icone nome="ok" tamanho={13} />
                {t('agent.save.saved')}
              </span>
            )}
          </div>
          {estado.erro && <Salvar {...estado} />}
          <textarea
            className="pf-editor"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            rows={14}
            aria-label={t('agent.instructions.label')}
          />
          <span className="pf-fraco">
            {t('agent.instructions.chars', { n: texto.length.toLocaleString(screenLocale()) })}
          </span>
        </section>
      </div>
      <div className="pf-lado estreito">
        <section className="pf-cartao">
          <h2>{t('agent.instructions.identity')}</h2>
          <label className="pf-campo">
            <span>{t('agent.instructions.name')}</span>
            <input value={nome} onChange={(e) => setNome(e.target.value)} />
          </label>
          <label className="pf-campo">
            <span>{t('agent.instructions.role')}</span>
            <input value={funcao} onChange={(e) => setFuncao(e.target.value)} />
          </label>
        </section>
        <section className="pf-secao">
          <h2>{t('agent.instructions.add')}</h2>
          <div className="pf-botoes">
            {atalhos.map(([rotulo, insere]) => (
              <button
                key={rotulo}
                type="button"
                className="tm-btn"
                onClick={() => setTexto((x) => x + t(insere))}
              >
                {t(rotulo)}
              </button>
            ))}
          </div>
        </section>
        <Versoes agente={agente} usa={setTexto} />
      </div>
    </div>
  )
}

function Versoes({ agente, usa }: { agente: Ag; usa: (texto: string) => void }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [lista, setLista] = useState<{ em: number; por: string; instrucoes: string }[] | null>(null)
  useCarrega(() => {
    api
      .versoes(ws, agente.id)
      .then(setLista)
      .catch(() => setLista([]))
  }, [ws, agente.id, agente.instrucoes])
  if (!lista?.length) return null
  return (
    <section className="pf-secao">
      <h2>{t('agent.instructions.versions')}</h2>
      <div className="pf-lista">
        {lista.slice(0, 8).map((v) => (
          <div key={v.em} className="pf-item">
            <span className="pf-item-textos">
              <span>{quando(v.em)}</span>
              <small className="tm-corta">{t('agent.instructions.before', { who: v.por })}</small>
            </span>
            <button
              type="button"
              className="tm-btn quieto mini"
              title={v.instrucoes || t('agent.instructions.empty')}
              onClick={() => usa(v.instrucoes)}
            >
              {t('agent.instructions.bring')}
            </button>
          </div>
        ))}
      </div>
    </section>
  )
}
