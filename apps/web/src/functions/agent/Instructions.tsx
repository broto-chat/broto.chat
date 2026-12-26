import type { Agent as Ag } from '@broto/types'
import { screenLocale } from '@broto/types'
import { useState } from 'react'
import { api } from '../../client/api'
import { useAppState } from '../../client/store'
import { type Key, useT } from '../../common/i18n'
import { useFetched } from '../../hooks/fetched'
import { when } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'
import { Loaded } from '../../primitives/Loaded'
import { Save, useSave } from './common'

export function Instructions({ agente, readOnly }: { agente: Ag; readOnly: boolean }) {
  const { t } = useT()
  const [text, setText] = useState(agente.instrucoes)
  const [nome, setName] = useState(agente.nome)
  const [fn, setFunction] = useState(agente.funcao)
  const { salva, estado } = useSave(agente)
  const changed = text !== agente.instrucoes || nome !== agente.nome || fn !== agente.funcao
  const shortcuts: [Key, Key][] = [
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
            {readOnly ? null : changed ? (
              <button
                type="button"
                className="tm-btn claro mini"
                disabled={estado.salvando}
                onClick={() => salva({ instrucoes: text, nome, funcao: fn })}
              >
                {t('agent.common.save')}
              </button>
            ) : (
              <span className="pf-fraco pf-salvo">
                <Icon nome="ok" tamanho={13} />
                {t('agent.save.saved')}
              </span>
            )}
          </div>
          {estado.erro && <Save {...estado} />}
          <textarea
            className="pf-editor"
            value={text}
            readOnly={readOnly}
            onChange={(e) => setText(e.target.value)}
            rows={14}
            aria-label={t('agent.instructions.label')}
          />
          <span className="pf-fraco">
            {t('agent.instructions.chars', { n: text.length.toLocaleString(screenLocale()) })}
          </span>
        </section>
      </div>
      <div className="pf-lado estreito">
        <section className="pf-cartao">
          <h2>{t('agent.instructions.identity')}</h2>
          <label className="pf-campo">
            <span>{t('agent.instructions.name')}</span>
            <input value={nome} readOnly={readOnly} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="pf-campo">
            <span>{t('agent.instructions.role')}</span>
            <input value={fn} readOnly={readOnly} onChange={(e) => setFunction(e.target.value)} />
          </label>
        </section>
        {!readOnly && (
          <section className="pf-secao">
            <h2>{t('agent.instructions.add')}</h2>
            <div className="pf-botoes">
              {shortcuts.map(([label, insert]) => (
                <button
                  key={label}
                  type="button"
                  className="tm-btn"
                  onClick={() => setText((x) => x + t(insert))}
                >
                  {t(label)}
                </button>
              ))}
            </div>
          </section>
        )}
        <Versions agente={agente} usa={readOnly ? undefined : setText} />
      </div>
    </div>
  )
}

function Versions({ agente, usa }: { agente: Ag; usa: ((text: string) => void) | undefined }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const [open, setOpen] = useState<number | null>(null)
  const versions = useFetched(() => api.versoes(ws, agente.id), [ws, agente.id, agente.instrucoes])
  const list = versions.data
  if (list?.length === 0) return null
  return (
    <section className="pf-secao">
      <h2>{t('agent.instructions.versions')}</h2>
      <Loaded work={versions}>
        {(items) => (
          <div className="pf-lista">
            {items.slice(0, 8).map((v) => (
              <div key={v.em} className="pf-versao">
                <button
                  type="button"
                  className="pf-item"
                  aria-expanded={open === v.em}
                  onClick={() => setOpen(open === v.em ? null : v.em)}
                >
                  <span className="pf-item-textos">
                    <span>{when(v.em)}</span>
                    <small className="tm-corta">{t('agent.instructions.before', { who: v.por })}</small>
                  </span>
                  <Icon nome={open === v.em ? 'baixo' : 'direita'} tamanho={14} />
                </button>
                {open === v.em && (
                  <>
                    <p className="pf-versao-texto">{v.instrucoes || t('agent.instructions.empty')}</p>
                    {usa && (
                      <button type="button" className="tm-btn mini" onClick={() => usa(v.instrucoes)}>
                        {t('agent.instructions.bring')}
                      </button>
                    )}
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </Loaded>
    </section>
  )
}
