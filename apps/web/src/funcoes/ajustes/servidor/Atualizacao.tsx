import type { EstadoAtualizacao, EstadoComputador } from '@broto/tipos'
import { useCallback, useState, useSyncExternalStore } from 'react'
import { api, ErroApi } from '../../../cliente/api'
import { vai } from '../../../cliente/rota'
import { useEstado } from '../../../cliente/store'
import { useT } from '../../../comum/i18n'
import { useMudancasDoComputador } from '../../../ganchos/ponte'
import { useIntervalo } from '../../../ganchos/tempo'
import { Botao, Interruptor, quando } from '../../../primitivas/base'
import { Icone } from '../../../primitivas/Icone'
import { Linha } from '../../../primitivas/Linha'
import { ponteDoApp } from '../Computador'
import { TopoAjustes } from '../TopoAjustes'
import { faixaDe, notasCurtas, situacao } from './atualizacaoTexto'
import { InstalacaoGuiada } from './InstalacaoGuiada'
import { SaudeDoServidor } from './SaudeDoServidor'

let cache: EstadoAtualizacao | null = null
let carregou = false
let versao = 0
const ouvintes = new Set<() => void>()
const publica = (e: EstadoAtualizacao | null) => {
  cache = e
  carregou = true
  versao++
  if (e?.atualizandoDesde) esperaVersaoNova(e.atual)
  for (const f of ouvintes) f()
}
const carrega = () =>
  api
    .atualizacao()
    .then(publica)
    .catch((e) => {
      if (e instanceof ErroApi && (e.status === 401 || e.status === 403)) publica(null)
    })

let esperando = false
function esperaVersaoNova(atual: string) {
  if (esperando) return
  esperando = true
  const fim = Date.now() + 15 * 60_000
  const confere = () => {
    if (Date.now() > fim) {
      esperando = false
      void carrega()
      return
    }
    api
      .infoServidor()
      .then((i) => {
        if (i?.versao && i.versao !== atual) location.reload()
        else setTimeout(confere, 3000)
      })
      .catch(() => setTimeout(confere, 3000))
  }
  setTimeout(confere, 3000)
}

function assinaAtualizacao(f: () => void) {
  ouvintes.add(f)
  if (!carregou) void carrega()
  return () => {
    ouvintes.delete(f)
  }
}

export function useAtualizacaoServidor() {
  useSyncExternalStore(
    assinaAtualizacao,
    () => versao,
    () => versao,
  )
  useIntervalo(carrega, 30 * 60_000)
  return {
    estado: cache,
    carregou,
    procura: () => api.procuraAtualizacao().then(publica),
    aplica: () => api.aplicaAtualizacao().then(publica),
    mudaAutomatica: (v: boolean) => api.mudaAtualizacao(v).then(publica),
  }
}

export function ServidorSecao() {
  const { t } = useT()
  const { estado: e, carregou, procura, aplica, mudaAutomatica } = useAtualizacaoServidor()
  const [ocupado, setOcupado] = useState<'' | 'procura' | 'aplica'>('')
  const [erro, setErro] = useState('')
  const [copiado, setCopiado] = useState(false)
  const faz = (qual: 'procura' | 'aplica', f: () => Promise<unknown>) => async () => {
    setOcupado(qual)
    setErro('')
    try {
      await f()
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setOcupado('')
    }
  }
  const topo = <TopoAjustes titulo={t('settings.server.title')} texto={t('settings.server.intro')} />
  if (!carregou) return topo
  if (!e)
    return (
      <>
        {topo}
        <p className="discreto">{t('settings.server.ownerOnly')}</p>
      </>
    )
  const notas = e.nova ? notasCurtas(e.nova.notas) : []
  return (
    <>
      {topo}
      <SaudeDoServidor />
      <section className="grupo-ajustes" id="versao-do-servidor">
        <h3>{t('settings.server.version.title')}</h3>
        <div className="lista-ajustes">
          <Linha
            titulo={`broto.chat ${e.atual}`}
            texto={
              e.procurouEm
                ? t('settings.server.version.checked', {
                    situacao: situacao(e),
                    quando: quando(e.procurouEm),
                  })
                : situacao(e)
            }
          >
            <span className="linha">
              {e.nova && e.podeAplicar && !e.atualizandoDesde && (
                <Botao pequeno tipo="principal" onClick={faz('aplica', aplica)} disabled={!!ocupado}>
                  {ocupado === 'aplica'
                    ? t('settings.server.version.asking')
                    : e.resultado && !e.resultado.ok
                      ? t('settings.server.version.retry')
                      : t('settings.server.version.updateNow')}
                </Botao>
              )}
              {!e.atualizandoDesde && e.modo !== 'nenhum' && (
                <Botao pequeno onClick={faz('procura', procura)} disabled={!!ocupado}>
                  {ocupado === 'procura'
                    ? t('settings.server.version.checking')
                    : t('settings.server.version.checkNow')}
                </Botao>
              )}
            </span>
          </Linha>
          {erro && <p className="erro-texto">{erro}</p>}
          {e.modo === 'nenhum' && <p className="discreto">{t('settings.server.version.unknownInstall')}</p>}
          {e.nova && notas.length > 0 && (
            <details className="notas-versao">
              <summary>{t('settings.server.version.whatChanges', { versao: e.nova.versao })}</summary>
              <ul>
                {notas.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
              <a href={e.nova.endereco} target="_blank" rel="noreferrer noopener">
                {t('settings.server.version.seeAll')}
              </a>
            </details>
          )}
          {e.comando && (
            <Linha
              titulo={t('settings.server.howTo.title')}
              texto={e.modo === 'docker' ? t('settings.server.howTo.docker') : t('settings.server.howTo.vps')}
            >
              <div className="comando-maquina">
                <code>{e.comando}</code>
                <button
                  type="button"
                  className="link-botao"
                  onClick={() =>
                    navigator.clipboard?.writeText(e.comando ?? '').then(() => {
                      setCopiado(true)
                      setTimeout(() => setCopiado(false), 1400)
                    })
                  }
                >
                  {copiado ? t('settings.server.copied') : t('settings.server.copy')}
                </button>
              </div>
            </Linha>
          )}
          {e.podeAplicar && (
            <Linha titulo={t('settings.server.auto.title')} texto={t('settings.server.auto.hint')}>
              <Interruptor
                rotulo={t('settings.server.auto.label')}
                ligado={e.automatica}
                muda={(v) => void mudaAutomatica(v)}
              />
            </Linha>
          )}
        </div>
      </section>
      <InstalacaoGuiada />
    </>
  )
}
