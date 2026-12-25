import type { Integration } from '@broto/types'
import { useCallback, useState } from 'react'
import { api } from '../../../client/api'
import { useAppState } from '../../../client/store'
import { useT } from '../../../common/i18n'
import { useLoad } from '../../../hooks/load'
import { Broto } from '../../../primitives/Broto'
import { Button, Field, IconButton, when } from '../../../primitives/base'
import { Icon } from '../../../primitives/Icon'
import { Menu } from '../../../primitives/Menu'
import { Modal } from '../../../primitives/Modal'
import { noticesNotify } from '../../../primitives/Notices'
import { Failure, Skeleton } from '../../../primitives/States'
import { TelegramSection } from './Telegram'

const copy = (text: string, notice: string) => {
  navigator.clipboard?.writeText(text)
  noticesNotify(notice)
}

export function Integrations() {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const conversations = useAppState((e) => e.painel?.conversas)
  const channels = (conversations ?? []).filter((c) => c.tipo === 'channel' && !c.arquivada)
  const [list, setList] = useState<Integration[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [fresh, setNew] = useState(false)
  const [editing, setEditing] = useState<Integration | null>(null)
  const [open, setPublic] = useState(location.origin)
  const load = useCallback(() => {
    setFailed(false)
    api
      .integracoes(ws)
      .then(setList)
      .catch(() => setFailed(true))
  }, [ws])
  useLoad(load, [load], { aviso: (a) => a.tipo === 'integracoes' })
  useLoad(
    () =>
      fetch('/api/health')
        .then((r) => r.json())
        .then((j: { publico?: string }) => j.publico && setPublic(j.publico.replace(/\/$/, '')))
        .catch(() => {}),
    [load],
  )
  const address = `${open}/api/v1`
  const channelName = (id: string) => channels.find((c) => c.id === id)?.nome

  return (
    <>
      <TelegramSection />
      <section className="onde-chamam">
        <p className="campo-rotulo">{t('settings.apps.integrations.whereTheyCall')}</p>
        <div className="comando-copia">
          <code>{address}</code>
          <IconButton
            icone="copiar"
            rotulo={t('settings.apps.integrations.copyAddress')}
            onClick={() => copy(address, t('settings.apps.integrations.addressCopied'))}
          />
        </div>
      </section>

      {failed ? (
        <Failure nivel="h3" titulo={t('settings.apps.integrations.loadFailed')} aoTentar={load} />
      ) : !list ? (
        <Skeleton rotulo={t('settings.apps.integrations.loading')} linhas={2} alturaMinima={100} />
      ) : list.length === 0 ? (
        <div className="vazio-integracoes">
          <Broto cor="bleu" tamanho={72} estado="idle" />
          <h3>{t('settings.apps.integrations.emptyTitle')}</h3>
          <p className="discreto">{t('settings.apps.integrations.emptyHint')}</p>
          <Button tipo="principal" icone="mais" onClick={() => setNew(true)}>
            {t('settings.apps.integrations.connectOne')}
          </Button>
        </div>
      ) : (
        <section className="grupo-apps">
          <div className="linha">
            <h3>{t('settings.apps.integrations.external')}</h3>
            <span className="espaco" />
            <Button pequeno icone="mais" onClick={() => setNew(true)}>
              {t('settings.apps.integrations.connectOne')}
            </Button>
          </div>
          <ul className="lista-apps">
            {list.map((i) => (
              <li key={i.id} className="linha-conta">
                <span className="icone-app" style={{ width: 34, height: 34 }} aria-hidden="true">
                  <Icon nome="tomada" tamanho={17} />
                </span>
                <span className="item-textos">
                  <span className="item-nome">{i.nome}</span>
                  <span className="item-sub">
                    {i.canais.length
                      ? t('settings.apps.integrations.writesTo', {
                          canais: i.canais
                            .map((c) => channelName(c))
                            .filter(Boolean)
                            .map((n) => `#${n}`)
                            .join(', '),
                        })
                      : t('settings.apps.integrations.noChannel')}
                  </span>
                  <span className="item-sub">
                    {i.prefixo}… ·{' '}
                    {i.usadaEm
                      ? t('settings.apps.integrations.usedAt', { quando: when(i.usadaEm) })
                      : t('settings.apps.integrations.neverUsed')}
                  </span>
                </span>
                <Menu
                  rotulo={t('settings.apps.integrations.actionsOf', { nome: i.nome })}
                  itens={[
                    {
                      rotulo: t('settings.apps.integrations.channels'),
                      icone: 'hash',
                      faz: () => setEditing(i),
                    },
                    {
                      rotulo: t('settings.apps.integrations.disconnect'),
                      icone: 'lixo',
                      perigo: true,
                      separa: true,
                      faz: async () => {
                        await api
                          .removeIntegracao(ws, i.id)
                          .catch((e) => noticesNotify((e as Error).message, { erro: true }))
                        load()
                      },
                    },
                  ]}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      <details className="como-conectar">
        <summary>{t('settings.apps.integrations.howTo')}</summary>
        <p className="discreto pequeno">{t('settings.apps.integrations.howToHint')}</p>
        <pre className="mono">{`curl -X POST ${address}/messages \\
  -H "Authorization: Bearer brti_…" \\
  -H "Content-Type: application/json" \\
  -d '{"canal": "${t('settings.apps.integrations.sampleChannel')}", "texto": "${t('settings.apps.integrations.sampleMessage')}"}'`}</pre>
        <p className="discreto pequeno">
          <code>GET {address}/channels</code> {t('settings.apps.integrations.channelsEndpoint')}
        </p>
      </details>

      {(fresh || editing) && (
        <IntegrationWindow
          ws={ws}
          canais={channels.map((c) => ({ id: c.id, nome: c.nome }))}
          endereco={address}
          {...(editing ? { editando: editing } : {})}
          fecha={() => {
            setNew(false)
            setEditing(null)
            load()
          }}
        />
      )}
    </>
  )
}

function IntegrationWindow({
  ws,
  canais,
  endereco,
  editando,
  fecha,
}: {
  ws: string
  canais: { id: string; nome: string }[]
  endereco: string
  editando?: Integration
  fecha: () => void
}) {
  const { t } = useT()
  const [nome, setName] = useState(editando?.nome ?? '')
  const [chosen, setChosen] = useState<string[]>(editando?.canais ?? [])
  const [token, setToken] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setError('')
    setBusy(true)
    try {
      if (editando) {
        await api.mudaIntegracao(ws, editando.id, { nome: nome.trim(), canais: chosen })
        fecha()
      } else {
        const r = await api.criaIntegracao(ws, { nome: nome.trim(), canais: chosen })
        setToken(r.token)
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      titulo={
        token
          ? t('settings.apps.integrations.modal.connected', { nome })
          : editando
            ? t('settings.apps.integrations.modal.channelsOf', { nome: editando.nome })
            : t('settings.apps.integrations.connectOne')
      }
      {...(token ? {} : { texto: t('settings.apps.integrations.modal.hint') })}
      fecha={fecha}
      largura="medio"
      rodape={
        token ? (
          <Button tipo="principal" onClick={fecha}>
            {t('settings.apps.integrations.modal.done')}
          </Button>
        ) : (
          <>
            <Button tipo="fantasma" onClick={fecha}>
              {t('settings.apps.integrations.modal.cancel')}
            </Button>
            <Button tipo="principal" disabled={!nome.trim() || busy} onClick={save}>
              {editando
                ? t('settings.apps.integrations.modal.save')
                : t('settings.apps.integrations.modal.createToken')}
            </Button>
          </>
        )
      }
    >
      {token ? (
        <div className="pilha">
          <p className="discreto">{t('settings.apps.integrations.modal.copyNow')}</p>
          <div className="comando-copia">
            <code>{token}</code>
            <IconButton
              icone="copiar"
              rotulo={t('settings.apps.integrations.modal.copyToken')}
              onClick={() => copy(token, t('settings.apps.integrations.modal.tokenCopied'))}
            />
          </div>
          <p className="discreto pequeno">{t('settings.apps.integrations.modal.address', { endereco })}</p>
        </div>
      ) : (
        <div className="pilha">
          {!editando && (
            <Field
              rotulo={t('settings.apps.integrations.modal.name')}
              dica={t('settings.apps.integrations.modal.nameHint')}
            >
              <input
                value={nome}
                maxLength={60}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('settings.apps.integrations.modal.namePlaceholder')}
              />
            </Field>
          )}
          <div>
            <p className="campo-rotulo">{t('settings.apps.integrations.modal.channelsLabel')}</p>
            {canais.length === 0 ? (
              <p className="discreto pequeno">{t('settings.apps.integrations.modal.createChannel')}</p>
            ) : (
              <div className="filtros">
                {canais.map((c) => {
                  const sel = chosen.includes(c.id)
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={sel}
                      className={`pilula ${sel ? 'sel' : ''}`}
                      onClick={() => setChosen((x) => (sel ? x.filter((y) => y !== c.id) : [...x, c.id]))}
                    >
                      #{c.nome}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
          {error && (
            <p className="erro-texto" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </Modal>
  )
}
