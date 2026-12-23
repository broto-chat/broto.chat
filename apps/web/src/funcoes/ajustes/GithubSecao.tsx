import { useCallback, useState } from 'react'
import { api, type EstadoGithubApp } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { useCarrega } from '../../ganchos/carga'
import { useVoltaNoEndereco } from '../../ganchos/endereco'
import { avisa } from '../../primitivas/Avisos'
import { Botao, Etiqueta } from '../../primitivas/base'
import { Esqueleto, Falha } from '../../primitivas/Estados'
import { Icone } from '../../primitivas/Icone'
import { IconeApp } from '../../primitivas/IconeApp'
import { Linha } from '../../primitivas/Linha'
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
  const [estado, setEstado] = useState<EstadoGithubApp | null>(null)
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
  useCarrega(carrega, [carrega], { aviso: (a) => a.tipo === 'conexao' })
  useVoltaNoEndereco(({ busca }) => {
    const msg = busca.get('mensagem')
    if (!busca.get('github') || !msg) return false
    avisa(msg, busca.get('github') === 'erro' ? { erro: true } : {})
    return true
  })

  const faz = async (f: () => Promise<void>) => {
    setOcupado(true)
    try {
      await f()
    } catch (e) {
      avisa((e as Error).message, { erro: true })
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
      avisa(t('settings.github.disconnected'))
      carrega()
    })

  const selo = !estado ? null : estado.estado === 'instalado' ? (
    <Etiqueta papel="pronto">{t('settings.github.badge.connected')}</Etiqueta>
  ) : estado.estado === 'criado' ? (
    <Etiqueta papel="atencao">{t('settings.github.badge.install')}</Etiqueta>
  ) : estado.estado === 'erro' ? (
    <Etiqueta papel="erro" icone="aviso">
      {t('settings.github.badge.problem')}
    </Etiqueta>
  ) : null

  return (
    <>
      <button type="button" className="link-voltar" onClick={voltar}>
        <Icone nome="esquerda" tamanho={14} /> {t('settings.github.back')}
      </button>
      <header className="detalhe-app-topo">
        <IconeApp app="github" nome="GitHub" tamanho={56} />
        <div className="item-textos">
          <h2>{t('settings.github.title')}</h2>
          <span className="item-sub">{selo ?? t('settings.github.badge.notCreated')}</span>
        </div>
      </header>
      <p className="discreto">{t('settings.github.hint')}</p>
      <section className="grupo-ajustes">
        <h3>{t('settings.github.section')}</h3>
        {falhou ? (
          <Falha nivel="h3" titulo={t('settings.github.failed')} aoTentar={carrega} />
        ) : !estado ? (
          <Esqueleto rotulo={t('settings.github.loading')} linhas={2} alturaMinima={100} />
        ) : (
          <div className="lista-ajustes">
            {!estado.podeConectar && <p className="aviso-claude">{estado.motivo}</p>}
            {estado.erro && (
              <p className="erro-texto pequeno" role="alert">
                {estado.erro}
              </p>
            )}
            {estado.estado === 'nao_criado' && (
              <Linha titulo={t('settings.github.create.title')} texto={t('settings.github.create.hint')}>
                <span className="linha">
                  <input
                    aria-label={t('settings.github.org.label')}
                    placeholder={t('settings.github.org.placeholder')}
                    value={org}
                    maxLength={39}
                    onChange={(e) => setOrg(e.target.value)}
                    disabled={!dono || !estado.podeConectar}
                  />
                  <Botao
                    tipo="principal"
                    pequeno
                    onClick={cria}
                    disabled={!dono || !estado.podeConectar || ocupado}
                  >
                    {t('settings.github.create.button')}
                  </Botao>
                </span>
              </Linha>
            )}
            {estado.app && (
              <Linha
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
                    <Botao pequeno onClick={testa} disabled={!dono || ocupado}>
                      {t('settings.github.test')}
                    </Botao>
                  )}
                  <Botao
                    pequeno
                    tipo={estado.instalacao ? 'secundario' : 'principal'}
                    icone="externo"
                    onClick={instala}
                    disabled={!dono || !estado.podeConectar || ocupado}
                  >
                    {estado.instalacao
                      ? t('settings.github.repositories')
                      : t('settings.github.install.button')}
                  </Botao>
                </span>
              </Linha>
            )}
            {repos && (
              <div className="linha-ajuste coluna">
                <span className="item-nome">{plural('settings.github.reach', repos.length)}</span>
                <span className="item-sub">{repos.slice(0, 20).join(', ') || t('settings.github.none')}</span>
              </div>
            )}
            {estado.app && (
              <Linha
                titulo={t('settings.github.disconnect.title')}
                texto={t('settings.github.disconnect.hint')}
              >
                <Botao pequeno tipo="perigo" onClick={desconecta} disabled={!dono || ocupado}>
                  {t('settings.github.disconnect.title')}
                </Botao>
              </Linha>
            )}
            {!dono && <p className="discreto pequeno">{t('settings.github.ownerOnly')}</p>}
          </div>
        )}
      </section>
      <section className="grupo-ajustes">
        <h3>{t('settings.github.token.section')}</h3>
        <div className="lista-ajustes">
          <Linha titulo={t('settings.github.token.title')} texto={t('settings.github.token.hint')}>
            <Botao pequeno onClick={() => setToken(true)}>
              {t('settings.github.token.button')}
            </Botao>
          </Linha>
        </div>
      </section>
      {token && <ConectarApp app="github" fecha={() => setToken(false)} />}
    </>
  )
}
