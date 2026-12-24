import type { Agent as Ag, Memory } from '@broto/types'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { useCarrega } from '../../ganchos/carga'
import { quando } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'

export function MemoriaAba({ agente }: { agente: Ag }) {
  const { t, plural } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [lista, setLista] = useState<Memory[] | null>(null)
  const [nova, setNova] = useState('')
  const [editando, setEditando] = useState<{ id: string; texto: string } | null>(null)
  const [erro, setErro] = useState('')
  const [organizando, setOrganizando] = useState(false)
  const [aviso, setAviso] = useState('')
  useCarrega(
    () =>
      api
        .memorias(ws, agente.id)
        .then(setLista)
        .catch(() => setLista([])),
    [ws, agente.id],
    { aviso: (a) => a.tipo === 'memoria' && a.memoria.agenteId === agente.id },
  )
  const semAcesso = (agente.acessos.memoria ?? 'nenhum') === 'nenhum'
  const adiciona = async () => {
    const conteudo = nova.trim()
    if (!conteudo) return
    setErro('')
    try {
      await api.criaMemoria(ws, agente.id, conteudo)
      setNova('')
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  const linha = (m: Memory) => (
    <li key={m.id} className="pf-item memoria">
      {editando?.id === m.id ? (
        <input
          autoFocus
          value={editando.texto}
          aria-label={t('agent.memory.editLabel')}
          onChange={(e) => setEditando({ id: m.id, texto: e.target.value })}
          onKeyDown={async (e) => {
            if (e.key === 'Escape') setEditando(null)
            if (e.key === 'Enter' && editando.texto.trim()) {
              await api.mudaMemoria(ws, m.id, { texto: editando.texto.trim() })
              setEditando(null)
            }
          }}
          onBlur={() => setEditando(null)}
        />
      ) : (
        <span className="pf-item-textos">
          <span>{m.texto}</span>
          <small>
            {m.origem === 'agent'
              ? t('agent.memory.learned', { name: agente.nome })
              : t('agent.memory.taught')}{' '}
            · {quando(m.criadoEm)}
          </small>
        </span>
      )}
      {m.estado === 'suggested' && (
        <>
          <span className="pf-selo quieto">{t('agent.memory.suggested')}</span>
          <button
            type="button"
            className="tm-btn mini"
            onClick={() => api.mudaMemoria(ws, m.id, { estado: 'active' })}
          >
            {t('agent.memory.keep')}
          </button>
        </>
      )}
      <span className="pf-item-acoes">
        <button
          type="button"
          className="botao-icone"
          aria-label={t('agent.memory.edit')}
          title={t('agent.memory.edit')}
          onClick={() => setEditando({ id: m.id, texto: m.texto })}
        >
          <Icone nome="lapis" tamanho={15} />
        </button>
        <button
          type="button"
          className="botao-icone"
          aria-label={t('agent.memory.forgetLabel', { text: m.texto })}
          title={t('agent.memory.forget')}
          onClick={() => api.apagaMemoria(ws, m.id)}
        >
          <Icone nome="x" tamanho={15} />
        </button>
      </span>
    </li>
  )
  return (
    <div className="pf-estreita">
      <form
        className="pf-ensina"
        onSubmit={(e) => {
          e.preventDefault()
          adiciona()
        }}
      >
        <input
          value={nova}
          onChange={(e) => setNova(e.target.value)}
          placeholder={t('agent.memory.placeholder', { name: agente.nome })}
          aria-label={t('agent.memory.newLabel')}
          maxLength={500}
        />
        <button type="submit" className="tm-btn grande" disabled={!nova.trim()}>
          {t('agent.memory.teach')}
        </button>
      </form>
      {erro && <p className="erro-texto">{erro}</p>}
      {semAcesso && (
        <p className="papel-texto-risco pequeno">{t('agent.memory.off', { name: agente.nome })}</p>
      )}
      <section className="pf-secao">
        <div className="pf-titulo">
          <h2 title={`${t('agent.memory.how.one', { name: agente.nome })} ${t('agent.memory.how.two')}`}>
            {t('agent.memory.title', { name: agente.nome })}
          </h2>
          {lista && <span className="pf-fraco">{plural('agent.memory.items', lista.length)}</span>}
          {lista && lista.length > 1 && !semAcesso && (
            <button
              type="button"
              className="tm-btn mini"
              disabled={organizando}
              title={t('agent.memory.organizeHint')}
              onClick={async () => {
                setOrganizando(true)
                setErro('')
                try {
                  const r = await api.organizaMemoria(ws, agente.id)
                  setAviso(
                    r.antes === r.depois
                      ? t('agent.memory.nothingToOrganize')
                      : plural('agent.memory.organized', r.depois, { before: r.antes }),
                  )
                  setLista(await api.memorias(ws, agente.id))
                } catch (x) {
                  setErro((x as Error).message)
                } finally {
                  setOrganizando(false)
                }
              }}
            >
              {organizando ? t('agent.memory.organizing') : t('agent.memory.organize')}
            </button>
          )}
        </div>
        {aviso && <p className="papel-texto-pronto pequeno">{aviso}</p>}
        {lista && lista.length === 0 && (
          <p className="pf-fraco">{t('agent.memory.empty', { name: agente.nome })}</p>
        )}
        {lista && lista.length > 0 && <ul className="pf-lista">{lista.map(linha)}</ul>}
      </section>
    </div>
  )
}
