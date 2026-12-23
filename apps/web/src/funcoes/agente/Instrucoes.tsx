import type { Agente as Ag } from '@broto/tipos'
import { localeDaTela } from '@broto/tipos'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { type Chave, useT } from '../../comum/i18n'
import { useCarrega } from '../../ganchos/carga'
import { Botao, Campo, quando } from '../../primitivas/base'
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
    <div className="perfil-grade">
      <section className="cartao coluna-larga">
        <h2>{t('agent.instructions.title', { name: agente.nome })}</h2>
        <textarea
          className="instrucoes"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          rows={16}
          aria-label={t('agent.instructions.label')}
        />
        <div className="linha">
          <span className="discreto">
            {t('agent.instructions.chars', { n: texto.length.toLocaleString(localeDaTela()) })}
          </span>
          <span className="espaco" />
          <Salvar {...estado} />
          <Botao
            tipo="principal"
            pequeno
            disabled={!mudou || estado.salvando}
            onClick={() => salva({ instrucoes: texto, nome, funcao })}
          >
            {t('agent.common.save')}
          </Botao>
        </div>
      </section>
      <div className="coluna">
        <section className="cartao">
          <h2>{t('agent.instructions.add')}</h2>
          {atalhos.map(([rotulo, insere]) => (
            <button
              key={rotulo}
              type="button"
              className="linha-config"
              onClick={() => setTexto((x) => x + t(insere))}
            >
              <Icone nome="mais" tamanho={15} />
              <span>{t(rotulo)}</span>
            </button>
          ))}
        </section>
        <Versoes agente={agente} usa={setTexto} />
        <section className="cartao">
          <h2>{t('agent.instructions.identity')}</h2>
          <Campo rotulo={t('agent.instructions.name')}>
            <input value={nome} onChange={(e) => setNome(e.target.value)} />
          </Campo>
          <Campo rotulo={t('agent.instructions.role')}>
            <input value={funcao} onChange={(e) => setFuncao(e.target.value)} />
          </Campo>
        </section>
      </div>
    </div>
  )
}

function Versoes({ agente, usa }: { agente: Ag; usa: (texto: string) => void }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [lista, setLista] = useState<{ em: number; por: string; instrucoes: string }[] | null>(null)
  const [aberta, setAberta] = useState<number | null>(null)
  useCarrega(() => {
    api
      .versoes(ws, agente.id)
      .then(setLista)
      .catch(() => setLista([]))
  }, [ws, agente.id, agente.instrucoes])
  if (!lista?.length) return null
  return (
    <section className="cartao">
      <h2>{t('agent.instructions.versions')}</h2>
      <ul className="lista-versoes">
        {lista.slice(0, 8).map((v, i) => (
          <li key={v.em}>
            <button type="button" className="linha-config" onClick={() => setAberta(aberta === i ? null : i)}>
              <Icone nome="historico" tamanho={15} />
              <span className="item-textos">
                <span className="item-nome">{quando(v.em)}</span>
                <span className="item-sub">{t('agent.instructions.before', { who: v.por })}</span>
              </span>
              <Icone nome={aberta === i ? 'cima' : 'baixo'} tamanho={14} />
            </button>
            {aberta === i && (
              <div className="versao-aberta">
                <pre>{v.instrucoes || t('agent.instructions.empty')}</pre>
                <Botao pequeno tipo="secundario" icone="desfazer" onClick={() => usa(v.instrucoes)}>
                  {t('agent.instructions.bring')}
                </Botao>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
