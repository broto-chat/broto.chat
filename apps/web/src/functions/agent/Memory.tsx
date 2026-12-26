import type { Agent as Ag, Memory } from '@broto/types'
import { useState } from 'react'
import { api } from '../../client/api'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { maintains } from '../../common/team'
import { useFetched } from '../../hooks/fetched'
import { when } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'
import { Loaded } from '../../primitives/Loaded'

export function MemoryTab({ agente, review, organize }: { agente: Ag; review: boolean; organize: boolean }) {
  const { t, plural } = useT()
  const ws = useAppState((e) => e.ws) as string
  const panel = useAppState((e) => e.painel)
  const me = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  const mayChange = (m: Memory) => review && !!panel && maintains(panel, me, m, agente)
  const [fresh, setNew] = useState('')
  const [editing, setEditing] = useState<{ id: string; texto: string } | null>(null)
  const [error, setError] = useState('')
  const [organizing, setOrganizing] = useState(false)
  const [notice, setNotice] = useState('')
  const memories = useFetched(() => api.memorias(ws, agente.id), [ws, agente.id], {
    aviso: (a) => a.tipo === 'memoria' && a.memoria.agenteId === agente.id,
  })
  const list = memories.data
  const withoutAccess = (agente.acessos.memory ?? 'none') === 'none'
  const add = async () => {
    const content = fresh.trim()
    if (!content) return
    setError('')
    try {
      await api.criaMemoria(ws, agente.id, content)
      setNew('')
    } catch (x) {
      setError((x as Error).message)
    }
  }
  const line = (m: Memory) => (
    <li key={m.id} className="pf-item memoria">
      {editing?.id === m.id ? (
        <input
          autoFocus
          value={editing.texto}
          aria-label={t('agent.memory.editLabel')}
          onChange={(e) => setEditing({ id: m.id, texto: e.target.value })}
          onKeyDown={async (e) => {
            if (e.key === 'Escape') setEditing(null)
            if (e.key === 'Enter' && editing.texto.trim()) {
              await api.mudaMemoria(ws, m.id, { texto: editing.texto.trim() })
              setEditing(null)
            }
          }}
          onBlur={() => setEditing(null)}
        />
      ) : (
        <span className="pf-item-textos">
          <span>{m.texto}</span>
          <small>
            {m.origem === 'agent'
              ? t('agent.memory.learned', { name: agente.nome })
              : t(m.createdBy === me ? 'agent.memory.taught' : 'agent.memory.taughtInTeam')}{' '}
            · {when(m.criadoEm)}
          </small>
        </span>
      )}
      {m.estado === 'suggested' && <span className="pf-selo quieto">{t('agent.memory.suggested')}</span>}
      {mayChange(m) && m.estado === 'suggested' && (
        <button
          type="button"
          className="tm-btn mini"
          onClick={() => api.mudaMemoria(ws, m.id, { estado: 'active' })}
        >
          {t('agent.memory.keep')}
        </button>
      )}
      {mayChange(m) && (
        <span className="pf-item-acoes">
          <button
            type="button"
            className="botao-icone"
            aria-label={t('agent.memory.edit')}
            title={t('agent.memory.edit')}
            onClick={() => setEditing({ id: m.id, texto: m.texto })}
          >
            <Icon nome="lapis" tamanho={15} />
          </button>
          <button
            type="button"
            className="botao-icone"
            aria-label={t('agent.memory.forgetLabel', { text: m.texto })}
            title={t('agent.memory.forget')}
            onClick={() => api.apagaMemoria(ws, m.id)}
          >
            <Icon nome="x" tamanho={15} />
          </button>
        </span>
      )}
    </li>
  )
  return (
    <div className="pf-estreita">
      {review && (
        <form
          className="pf-ensina"
          onSubmit={(e) => {
            e.preventDefault()
            add()
          }}
        >
          <input
            value={fresh}
            onChange={(e) => setNew(e.target.value)}
            placeholder={t('agent.memory.placeholder', { name: agente.nome })}
            aria-label={t('agent.memory.newLabel')}
            maxLength={500}
          />
          <button type="submit" className="tm-btn grande" disabled={!fresh.trim()}>
            {t('agent.memory.teach')}
          </button>
        </form>
      )}
      {error && <p className="erro-texto">{error}</p>}
      {withoutAccess && (
        <p className="papel-texto-risco pequeno">{t('agent.memory.off', { name: agente.nome })}</p>
      )}
      <section className="pf-secao">
        <div className="pf-titulo">
          <h2 title={`${t('agent.memory.how.one', { name: agente.nome })} ${t('agent.memory.how.two')}`}>
            {t('agent.memory.title', { name: agente.nome })}
          </h2>
          {list && <span className="pf-fraco">{plural('agent.memory.items', list.length)}</span>}
          {organize && list && list.length > 1 && !withoutAccess && (
            <button
              type="button"
              className="tm-btn mini"
              disabled={organizing}
              title={t('agent.memory.organizeHint')}
              onClick={async () => {
                setOrganizing(true)
                setError('')
                try {
                  const r = await api.organizaMemoria(ws, agente.id)
                  setNotice(
                    r.antes === r.depois
                      ? t('agent.memory.nothingToOrganize')
                      : plural('agent.memory.organized', r.depois, { before: r.antes }),
                  )
                  const next = await api.memorias(ws, agente.id)
                  memories.change(() => next)
                } catch (x) {
                  setError((x as Error).message)
                } finally {
                  setOrganizing(false)
                }
              }}
            >
              {organizing ? t('agent.memory.organizing') : t('agent.memory.organize')}
            </button>
          )}
        </div>
        {notice && <p className="papel-texto-pronto pequeno">{notice}</p>}
        <Loaded work={memories}>
          {(items) =>
            items.length === 0 ? (
              <p className="pf-fraco">{t('agent.memory.empty', { name: agente.nome })}</p>
            ) : (
              <ul className="pf-lista">{items.map(line)}</ul>
            )
          }
        </Loaded>
      </section>
    </div>
  )
}
