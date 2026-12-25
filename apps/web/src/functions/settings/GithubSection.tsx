import { useCallback, useState } from 'react'
import { api, type GithubAppState } from '../../client/api'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { useAddressRollback } from '../../hooks/address'
import { useLoad } from '../../hooks/load'
import { AppIcon } from '../../primitives/AppIcon'
import { Button, Label } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'
import { Line } from '../../primitives/Line'
import { noticesNotify } from '../../primitives/Notices'
import { Failure, Skeleton } from '../../primitives/States'
import { ConnectApp } from './Apps'

function sendManifest(action: string, manifest: unknown) {
  const f = document.createElement('form')
  f.method = 'post'
  f.action = action
  const field = document.createElement('input')
  field.type = 'hidden'
  field.name = 'manifest'
  field.value = JSON.stringify(manifest)
  f.append(field)
  document.body.append(f)
  f.submit()
}

export function GithubAppDetail({ voltar }: { voltar: () => void }) {
  const { t, plural } = useT()
  const ws = useAppState((e) => e.ws) as string
  const owner = useAppState((e) => e.painel?.cargo) === 'owner'
  const [state, setState] = useState<GithubAppState | null>(null)
  const [failed, setFailed] = useState(false)
  const [org, setOrg] = useState('')
  const [repos, setRepos] = useState<string[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [token, setToken] = useState(false)

  const load = useCallback(() => {
    setFailed(false)
    api
      .githubApp(ws)
      .then(setState)
      .catch(() => setFailed(true))
  }, [ws])
  useLoad(load, [load], { aviso: (a) => a.tipo === 'conexao' })
  useAddressRollback(({ busca }) => {
    const msg = busca.get('mensagem')
    if (!busca.get('github') || !msg) return false
    noticesNotify(msg, busca.get('github') === 'erro' ? { erro: true } : {})
    return true
  })

  const does = async (f: () => Promise<void>) => {
    setBusy(true)
    try {
      await f()
    } catch (e) {
      noticesNotify((e as Error).message, { erro: true })
    } finally {
      setBusy(false)
    }
  }

  const create = () =>
    does(async () => {
      const { acao, manifest } = await api.githubManifest(ws, org.trim() || undefined)
      sendManifest(acao, manifest)
    })
  const install = () =>
    does(async () => {
      location.href = (await api.githubInstalar(ws)).acao
    })
  const test = () =>
    does(async () => {
      setRepos((await api.githubTestar(ws)).repositorios)
    })
  const disconnect = () =>
    does(async () => {
      await api.githubDesconecta(ws)
      setRepos(null)
      noticesNotify(t('settings.github.disconnected'))
      load()
    })

  const badge = !state ? null : state.estado === 'instalado' ? (
    <Label papel="pronto">{t('settings.github.badge.connected')}</Label>
  ) : state.estado === 'criado' ? (
    <Label papel="atencao">{t('settings.github.badge.install')}</Label>
  ) : state.estado === 'erro' ? (
    <Label papel="erro" icone="aviso">
      {t('settings.github.badge.problem')}
    </Label>
  ) : null

  return (
    <>
      <button type="button" className="link-voltar" onClick={voltar}>
        <Icon nome="esquerda" tamanho={14} /> {t('settings.github.back')}
      </button>
      <header className="detalhe-app-topo">
        <AppIcon app="github" nome="GitHub" tamanho={56} />
        <div className="item-textos">
          <h2>{t('settings.github.title')}</h2>
          {state && <span className="item-sub">{badge ?? t('settings.github.badge.notCreated')}</span>}
        </div>
      </header>
      <p className="discreto">{t('settings.github.hint')}</p>
      <section className="grupo-ajustes">
        <h3>{t('settings.github.section')}</h3>
        {failed ? (
          <Failure nivel="h3" titulo={t('settings.github.failed')} aoTentar={load} />
        ) : !state ? (
          <Skeleton rotulo={t('settings.github.loading')} linhas={2} alturaMinima={100} />
        ) : (
          <div className="lista-ajustes">
            {!state.podeConectar && <p className="aviso-claude">{state.motivo}</p>}
            {state.erro && (
              <p className="erro-texto pequeno" role="alert">
                {state.erro}
              </p>
            )}
            {state.estado === 'nao_criado' && (
              <Line titulo={t('settings.github.create.title')} texto={t('settings.github.create.hint')}>
                <span className="linha">
                  <input
                    aria-label={t('settings.github.org.label')}
                    placeholder={t('settings.github.org.placeholder')}
                    value={org}
                    maxLength={39}
                    onChange={(e) => setOrg(e.target.value)}
                    disabled={!owner || !state.podeConectar}
                  />
                  <Button
                    tipo="principal"
                    pequeno
                    onClick={create}
                    disabled={!owner || !state.podeConectar || busy}
                  >
                    {t('settings.github.create.button')}
                  </Button>
                </span>
              </Line>
            )}
            {state.app && (
              <Line
                titulo={
                  state.instalacao
                    ? t('settings.github.installedOn', {
                        conta: state.instalacao.conta || t('settings.github.anAccount'),
                      })
                    : t('settings.github.install.title')
                }
                texto={
                  state.instalacao
                    ? t('settings.github.installed.hint', { slug: state.app.slug })
                    : t('settings.github.install.hint')
                }
              >
                <span className="linha">
                  {state.instalacao && (
                    <Button pequeno onClick={test} disabled={!owner || busy}>
                      {t('settings.github.test')}
                    </Button>
                  )}
                  <Button
                    pequeno
                    tipo={state.instalacao ? 'secundario' : 'principal'}
                    icone="externo"
                    onClick={install}
                    disabled={!owner || !state.podeConectar || busy}
                  >
                    {state.instalacao
                      ? t('settings.github.repositories')
                      : t('settings.github.install.button')}
                  </Button>
                </span>
              </Line>
            )}
            {repos && (
              <div className="linha-ajuste coluna">
                <span className="item-nome">{plural('settings.github.reach', repos.length)}</span>
                <span className="item-sub">{repos.slice(0, 20).join(', ') || t('settings.github.none')}</span>
              </div>
            )}
            {state.app && (
              <Line
                titulo={t('settings.github.disconnect.title')}
                texto={t('settings.github.disconnect.hint')}
              >
                <Button pequeno tipo="perigo" onClick={disconnect} disabled={!owner || busy}>
                  {t('settings.github.disconnect.title')}
                </Button>
              </Line>
            )}
            {!owner && <p className="discreto pequeno">{t('settings.github.ownerOnly')}</p>}
          </div>
        )}
      </section>
      <section className="grupo-ajustes">
        <h3>{t('settings.github.token.section')}</h3>
        <div className="lista-ajustes">
          <Line titulo={t('settings.github.token.title')} texto={t('settings.github.token.hint')}>
            <Button pequeno onClick={() => setToken(true)}>
              {t('settings.github.token.button')}
            </Button>
          </Line>
        </div>
      </section>
      {token && <ConnectApp app="github" fecha={() => setToken(false)} />}
    </>
  )
}
