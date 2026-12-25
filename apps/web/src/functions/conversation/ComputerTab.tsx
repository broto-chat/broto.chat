import type { Agent as Ag } from '@broto/types'
import { useState } from 'react'
import { api, type FileEntry } from '../../client/api'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { useFetched } from '../../hooks/fetched'
import { Button, Empty } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'
import { Failure } from '../../primitives/States'

export function ComputerTab({ agente }: { agente: Ag }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const [folder, setFolder] = useState('.')
  const files = useFetched<FileEntry[]>(() => api.arquivos(ws, agente.id, folder), [ws, agente.id, folder])
  const items = files.data
  const path = (n: string) => (folder === '.' ? n : `${folder}/${n}`)
  return (
    <section className="cartao">
      <div className="cartao-topo">
        <h2>
          <Icon nome="computador" tamanho={18} className="inline" />{' '}
          {t('common.computer.folder', { name: agente.nome })}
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
      <p className="discreto">{t('common.computer.note', { name: agente.nome })}</p>
      {!items ? (
        files.failed ? (
          <Failure nivel="h3" aoTentar={files.retry} />
        ) : (
          <p className="discreto">{t('common.computer.opening')}</p>
        )
      ) : items.length === 0 ? (
        <Empty
          titulo={t('common.computer.emptyTitle')}
          texto={t('common.computer.emptyText', { name: agente.nome })}
          estado="idle"
        />
      ) : (
        <ul className="lista-arquivos">
          {items.map((f) => (
            <li key={f.nome}>
              <Icon nome={f.pasta ? 'pasta' : 'arquivo'} tamanho={16} />
              {f.pasta ? (
                <button type="button" className="link-botao" onClick={() => setFolder(path(f.nome))}>
                  {f.nome}/
                </button>
              ) : (
                <a href={api.urlArquivo(ws, agente.id, path(f.nome))} target="_blank" rel="noreferrer">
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
