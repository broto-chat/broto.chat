import type { Agent as Ag } from '@broto/types'
import { useState } from 'react'
import { api, type FileEntry } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { useLoad } from '../../ganchos/load'
import { Button, Empty } from '../../primitivas/base'
import { Icon } from '../../primitivas/Icon'

export function ComputadorAba({ agente }: { agente: Ag }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [pasta, setPasta] = useState('.')
  const [itens, setItens] = useState<FileEntry[] | null>(null)
  useLoad(() => {
    setItens(null)
    api
      .arquivos(ws, agente.id, pasta)
      .then(setItens)
      .catch(() => setItens([]))
  }, [ws, agente.id, pasta])
  const caminho = (n: string) => (pasta === '.' ? n : `${pasta}/${n}`)
  return (
    <section className="cartao">
      <div className="cartao-topo">
        <h2>
          <Icon nome="computador" tamanho={18} className="inline" />{' '}
          {t('common.computer.folder', { name: agente.nome })}
          {pasta !== '.' && <span className="discreto"> / {pasta}</span>}
        </h2>
        {pasta !== '.' && (
          <Button
            pequeno
            icone="esquerda"
            onClick={() => setPasta(pasta.split('/').slice(0, -1).join('/') || '.')}
          >
            {t('common.computer.back')}
          </Button>
        )}
      </div>
      <p className="discreto">{t('common.computer.note', { name: agente.nome })}</p>
      {itens === null ? (
        <p className="discreto">{t('common.computer.opening')}</p>
      ) : itens.length === 0 ? (
        <Empty
          titulo={t('common.computer.emptyTitle')}
          texto={t('common.computer.emptyText', { name: agente.nome })}
          estado="idle"
        />
      ) : (
        <ul className="lista-arquivos">
          {itens.map((f) => (
            <li key={f.nome}>
              <Icon nome={f.pasta ? 'pasta' : 'arquivo'} tamanho={16} />
              {f.pasta ? (
                <button type="button" className="link-botao" onClick={() => setPasta(caminho(f.nome))}>
                  {f.nome}/
                </button>
              ) : (
                <a href={api.urlArquivo(ws, agente.id, caminho(f.nome))} target="_blank" rel="noreferrer">
                  {f.nome}
                </a>
              )}
              <span className="espaco" />
              {!f.pasta && (
                <span className="discreto">
                  {f.tamanho < 1024 ? `${f.tamanho} B` : `${Math.round(f.tamanho / 1024)} KB`}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
