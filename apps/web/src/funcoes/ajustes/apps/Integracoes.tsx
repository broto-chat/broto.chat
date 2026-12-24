import type { Integration } from '@broto/types'
import { useCallback, useState } from 'react'
import { api } from '../../../cliente/api'
import { useEstado } from '../../../cliente/store'
import { useT } from '../../../comum/i18n'
import { useLoad } from '../../../ganchos/load'
import { Broto } from '../../../primitivas/Broto'
import { Button, Field, IconButton, when } from '../../../primitivas/base'
import { Icon } from '../../../primitivas/Icon'
import { Menu } from '../../../primitivas/Menu'
import { Modal } from '../../../primitivas/Modal'
import { noticesNotify } from '../../../primitivas/Notices'
import { Failure, Skeleton } from '../../../primitivas/States'
import { TelegramSecao } from './Telegram'

const copia = (texto: string, aviso: string) => {
  navigator.clipboard?.writeText(texto)
  noticesNotify(aviso)
}

export function Integracoes() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const conversas = useEstado((e) => e.painel?.conversas)
  const canais = (conversas ?? []).filter((c) => c.tipo === 'channel' && !c.arquivada)
  const [lista, setLista] = useState<Integration[] | null>(null)
  const [falhou, setFalhou] = useState(false)
  const [nova, setNova] = useState(false)
  const [editando, setEditando] = useState<Integration | null>(null)
  const [publico, setPublico] = useState(location.origin)
  const carrega = useCallback(() => {
    setFalhou(false)
    api
      .integracoes(ws)
      .then(setLista)
      .catch(() => setFalhou(true))
  }, [ws])
  useLoad(carrega, [carrega], { aviso: (a) => a.tipo === 'integracoes' })
  useLoad(
    () =>
      fetch('/api/health')
        .then((r) => r.json())
        .then((j: { publico?: string }) => j.publico && setPublico(j.publico.replace(/\/$/, '')))
        .catch(() => {}),
    [carrega],
  )
  const endereco = `${publico}/api/v1`
  const nomeDoCanal = (id: string) => canais.find((c) => c.id === id)?.nome

  return (
    <>
      <TelegramSecao />
      <section className="onde-chamam">
        <p className="campo-rotulo">{t('settings.apps.integrations.whereTheyCall')}</p>
        <div className="comando-copia">
          <code>{endereco}</code>
          <IconButton
            icone="copiar"
            rotulo={t('settings.apps.integrations.copyAddress')}
            onClick={() => copia(endereco, t('settings.apps.integrations.addressCopied'))}
          />
        </div>
      </section>

      {falhou ? (
        <Failure nivel="h3" titulo={t('settings.apps.integrations.loadFailed')} aoTentar={carrega} />
      ) : !lista ? (
        <Skeleton rotulo={t('settings.apps.integrations.loading')} linhas={2} alturaMinima={100} />
      ) : lista.length === 0 ? (
        <div className="vazio-integracoes">
          <Broto cor="bleu" tamanho={72} estado="idle" />
          <h3>{t('settings.apps.integrations.emptyTitle')}</h3>
          <p className="discreto">{t('settings.apps.integrations.emptyHint')}</p>
          <Button tipo="principal" icone="mais" onClick={() => setNova(true)}>
            {t('settings.apps.integrations.connectOne')}
          </Button>
        </div>
      ) : (
        <section className="grupo-apps">
          <div className="linha">
            <h3>{t('settings.apps.integrations.external')}</h3>
            <span className="espaco" />
            <Button pequeno icone="mais" onClick={() => setNova(true)}>
              {t('settings.apps.integrations.connectOne')}
            </Button>
          </div>
          <ul className="lista-apps">
            {lista.map((i) => (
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
                            .map((c) => nomeDoCanal(c))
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
                      faz: () => setEditando(i),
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
                        carrega()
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
        <pre className="mono">{`curl -X POST ${endereco}/messages \\
  -H "Authorization: Bearer brti_…" \\
  -H "Content-Type: application/json" \\
  -d '{"canal": "${t('settings.apps.integrations.sampleChannel')}", "texto": "${t('settings.apps.integrations.sampleMessage')}"}'`}</pre>
        <p className="discreto pequeno">
          <code>GET {endereco}/channels</code> {t('settings.apps.integrations.channelsEndpoint')}
        </p>
      </details>

      {(nova || editando) && (
        <JanelaIntegracao
          ws={ws}
          canais={canais.map((c) => ({ id: c.id, nome: c.nome }))}
          endereco={endereco}
          {...(editando ? { editando } : {})}
          fecha={() => {
            setNova(false)
            setEditando(null)
            carrega()
          }}
        />
      )}
    </>
  )
}

function JanelaIntegracao({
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
  const [nome, setNome] = useState(editando?.nome ?? '')
  const [escolhidos, setEscolhidos] = useState<string[]>(editando?.canais ?? [])
  const [token, setToken] = useState('')
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const salva = async () => {
    setErro('')
    setOcupado(true)
    try {
      if (editando) {
        await api.mudaIntegracao(ws, editando.id, { nome: nome.trim(), canais: escolhidos })
        fecha()
      } else {
        const r = await api.criaIntegracao(ws, { nome: nome.trim(), canais: escolhidos })
        setToken(r.token)
      }
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(false)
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
            <Button tipo="principal" disabled={!nome.trim() || ocupado} onClick={salva}>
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
              onClick={() => copia(token, t('settings.apps.integrations.modal.tokenCopied'))}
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
                onChange={(e) => setNome(e.target.value)}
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
                  const sel = escolhidos.includes(c.id)
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={sel}
                      className={`pilula ${sel ? 'sel' : ''}`}
                      onClick={() => setEscolhidos((x) => (sel ? x.filter((y) => y !== c.id) : [...x, c.id]))}
                    >
                      #{c.nome}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
          {erro && (
            <p className="erro-texto" role="alert">
              {erro}
            </p>
          )}
        </div>
      )}
    </Modal>
  )
}
