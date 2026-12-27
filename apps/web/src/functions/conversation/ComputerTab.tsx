import type { Agent as Ag } from '@broto/types'
import { useState } from 'react'
import { api, type FileEntry } from '../../client/api'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { useFetched } from '../../hooks/fetched'
import { Button, Empty } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'
import { Failure } from '../../primitives/States'

export function ComputerTab({ agent }: { agent: Ag }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const [folder, setFolder] = useState('.')
  const files = useFetched<FileEntry[]>(() => api.arquivos(ws, agent.id, folder), [ws, agent.id, folder])
  const items = files.data
  const path = (n: string) => (folder === '.' ? n : `${folder}/${n}`)
  return (
    <section className="cartao">
      <div className="cartao-topo">
        <h2>
          <Icon name="computador" size={18} className="inline" />{' '}
          {t('common.computer.folder', { name: agent.nome })}
          {folder !== '.' && <span className="discreto"> / {folder}</span>}
        </h2>
        {folder !== '.' && (
          <Button
            pequeno
            icone="esquerda"
            onClick={() => setFolder(folder.split('/').slice(0, -1).join('/') || '.')}
          >
            {t('common.computer.back')}
          </Button>
        )}
      </div>
      <p className="discreto">{t('common.computer.note', { name: agent.nome })}</p>
      {!items ? (
        files.failed ? (
          <Failure level="h3" onTry={files.retry} />
        ) : (
          <p className="discreto">{t('common.computer.opening')}</p>
        )
      ) : items.length === 0 ? (
        <Empty
          title={t('common.computer.emptyTitle')}
          text={t('common.computer.emptyText', { name: agent.nome })}
          state="idle"
        />
      ) : (
        <ul className="lista-arquivos">
          {items.map((f) => (
            <li key={f.nome}>
              <Icon name={f.pasta ? 'pasta' : 'arquivo'} size={16} />
              {f.pasta ? (
                <button type="button" className="link-botao" onClick={() => setFolder(path(f.nome))}>
                  {f.nome}/
                </button>
              ) : (
                <a href={api.urlArquivo(ws, agent.id, path(f.nome))} target="_blank" rel="noreferrer">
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
