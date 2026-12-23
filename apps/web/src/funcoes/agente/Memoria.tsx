import type { Agente as Ag, Memoria } from '@broto/tipos'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { useCarrega } from '../../ganchos/carga'
import { Botao, quando } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'

export function MemoriaAba({ agente }: { agente: Ag }) {
  const { t, plural } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [lista, setLista] = useState<Memoria[] | null>(null)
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
  const linha = (m: Memoria) => (
    <li key={m.id} className={m.estado === 'suggested' ? 'suggested' : ''}>
      <Icone nome={m.origem === 'agente' ? 'memoria' : 'lapis'} tamanho={15} />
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
        <span className="item-textos">
          <span>{m.texto}</span>
          <span className="item-sub">
            {m.origem === 'agente'
              ? t('agent.memory.learned', { name: agente.nome })
              : t('agent.memory.taught')}{' '}
            · {quando(m.criadoEm)}
          </span>
        </span>
      )}
      {m.estado === 'suggested' && (
        <Botao
          pequeno
          tipo="secundario"
          icone="ok"
          onClick={() => api.mudaMemoria(ws, m.id, { estado: 'active' })}
        >
          {t('agent.memory.keep')}
        </Botao>
      )}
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
        <Icone nome="lixo" tamanho={15} />
      </button>
    </li>
  )
  return (
    <div className="perfil-grade">
      <section className="cartao coluna-larga">
        <div className="cartao-topo">
          <h2>{t('agent.memory.title', { name: agente.nome })}</h2>
          {lista && <span className="discreto pequeno">{plural('agent.memory.items', lista.length)}</span>}
          {lista && lista.length > 1 && !semAcesso && (
            <Botao
              pequeno
              tipo="fantasma"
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
            </Botao>
          )}
        </div>
        {aviso && <p className="papel-texto-pronto pequeno">{aviso}</p>}
        {semAcesso && (
          <p className="papel-texto-risco pequeno">{t('agent.memory.off', { name: agente.nome })}</p>
        )}
        <form
          className="linha form-memoria"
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
          <Botao tipo="principal" type="submit" icone="mais" disabled={!nova.trim()}>
            {t('agent.memory.teach')}
          </Botao>
        </form>
        {erro && <p className="erro-texto">{erro}</p>}
        {lista && lista.length === 0 && (
          <p className="discreto">{t('agent.memory.empty', { name: agente.nome })}</p>
        )}
        {lista && lista.length > 0 && <ul className="lista-memorias">{lista.map(linha)}</ul>}
      </section>
      <div className="coluna">
        <section className="cartao">
          <h2>{t('agent.memory.how.title')}</h2>
          <p className="discreto">{t('agent.memory.how.one', { name: agente.nome })}</p>
          <p className="discreto">{t('agent.memory.how.two')}</p>
        </section>
      </div>
    </div>
  )
}
