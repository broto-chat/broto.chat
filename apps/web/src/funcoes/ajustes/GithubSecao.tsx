import { useCallback, useState } from 'react'
import { api, type GithubAppState } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { useAddressRollback } from '../../ganchos/address'
import { useLoad } from '../../ganchos/load'
import { AppIcon } from '../../primitivas/AppIcon'
import { Button, Label } from '../../primitivas/base'
import { Icon } from '../../primitivas/Icon'
import { Line } from '../../primitivas/Line'
import { noticesNotify } from '../../primitivas/Notices'
import { Failure, Skeleton } from '../../primitivas/States'
import { ConectarApp } from './Apps'

function enviaManifest(acao: string, manifest: unknown) {
  const f = document.createElement('form')
  f.method = 'post'
  f.action = acao
  const campo = document.createElement('input')
  campo.type = 'hidden'
  campo.name = 'manifest'
  campo.value = JSON.stringify(manifest)
  f.append(campo)
  document.body.append(f)
  f.submit()
}

export function GithubAppDetalhe({ voltar }: { voltar: () => void }) {
  const { t, plural } = useT()
  const ws = useEstado((e) => e.ws) as string
  const dono = useEstado((e) => e.painel?.cargo) === 'owner'
  const [estado, setEstado] = useState<GithubAppState | null>(null)
  const [falhou, setFalhou] = useState(false)
  const [org, setOrg] = useState('')
  const [repos, setRepos] = useState<string[] | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [token, setToken] = useState(false)

  const carrega = useCallback(() => {
    setFalhou(false)
    api
      .githubApp(ws)
      .then(setEstado)
      .catch(() => setFalhou(true))
  }, [ws])
  useLoad(carrega, [carrega], { aviso: (a) => a.tipo === 'conexao' })
  useAddressRollback(({ busca }) => {
    const msg = busca.get('mensagem')
    if (!busca.get('github') || !msg) return false
    noticesNotify(msg, busca.get('github') === 'erro' ? { erro: true } : {})
    return true
  })

  const faz = async (f: () => Promise<void>) => {
    setOcupado(true)
    try {
      await f()
    } catch (e) {
      noticesNotify((e as Error).message, { erro: true })
    } finally {
      setOcupado(false)
    }
  }

  const cria = () =>
    faz(async () => {
      const { acao, manifest } = await api.githubManifest(ws, org.trim() || undefined)
      enviaManifest(acao, manifest)
    })
  const instala = () =>
    faz(async () => {
      location.href = (await api.githubInstalar(ws)).acao
    })
  const testa = () =>
    faz(async () => {
      setRepos((await api.githubTestar(ws)).repositorios)
    })
  const desconecta = () =>
    faz(async () => {
      await api.githubDesconecta(ws)
      setRepos(null)
      noticesNotify(t('settings.github.disconnected'))
      carrega()
    })

  const selo = !estado ? null : estado.estado === 'instalado' ? (
    <Label papel="pronto">{t('settings.github.badge.connected')}</Label>
  ) : estado.estado === 'criado' ? (
    <Label papel="atencao">{t('settings.github.badge.install')}</Label>
  ) : estado.estado === 'erro' ? (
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
          <span className="item-sub">{selo ?? t('settings.github.badge.notCreated')}</span>
        </div>
      </header>
      <p className="discreto">{t('settings.github.hint')}</p>
      <section className="grupo-ajustes">
        <h3>{t('settings.github.section')}</h3>
        {falhou ? (
          <Failure nivel="h3" titulo={t('settings.github.failed')} aoTentar={carrega} />
        ) : !estado ? (
          <Skeleton rotulo={t('settings.github.loading')} linhas={2} alturaMinima={100} />
        ) : (
          <div className="lista-ajustes">
            {!estado.podeConectar && <p className="aviso-claude">{estado.motivo}</p>}
            {estado.erro && (
              <p className="erro-texto pequeno" role="alert">
                {estado.erro}
              </p>
            )}
            {estado.estado === 'nao_criado' && (
              <Line titulo={t('settings.github.create.title')} texto={t('settings.github.create.hint')}>
                <span className="linha">
                  <input
                    aria-label={t('settings.github.org.label')}
                    placeholder={t('settings.github.org.placeholder')}
                    value={org}
                    maxLength={39}
                    onChange={(e) => setOrg(e.target.value)}
                    disabled={!dono || !estado.podeConectar}
                  />
                  <Button
                    tipo="principal"
                    pequeno
                    onClick={cria}
                    disabled={!dono || !estado.podeConectar || ocupado}
                  >
                    {t('settings.github.create.button')}
                  </Button>
                </span>
              </Line>
            )}
            {estado.app && (
              <Line
                titulo={
                  estado.instalacao
                    ? t('settings.github.installedOn', {
                        conta: estado.instalacao.conta || t('settings.github.anAccount'),
                      })
                    : t('settings.github.install.title')
                }
                texto={
                  estado.instalacao
                    ? t('settings.github.installed.hint', { slug: estado.app.slug })
                    : t('settings.github.install.hint')
                }
              >
                <span className="linha">
                  {estado.instalacao && (
                    <Button pequeno onClick={testa} disabled={!dono || ocupado}>
                      {t('settings.github.test')}
                    </Button>
                  )}
                  <Button
                    pequeno
                    tipo={estado.instalacao ? 'secundario' : 'principal'}
                    icone="externo"
                    onClick={instala}
                    disabled={!dono || !estado.podeConectar || ocupado}
                  >
                    {estado.instalacao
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
            {estado.app && (
              <Line
                titulo={t('settings.github.disconnect.title')}
                texto={t('settings.github.disconnect.hint')}
              >
                <Button pequeno tipo="perigo" onClick={desconecta} disabled={!dono || ocupado}>
                  {t('settings.github.disconnect.title')}
                </Button>
              </Line>
            )}
            {!dono && <p className="discreto pequeno">{t('settings.github.ownerOnly')}</p>}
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
      {token && <ConectarApp app="github" fecha={() => setToken(false)} />}
    </>
  )
}
