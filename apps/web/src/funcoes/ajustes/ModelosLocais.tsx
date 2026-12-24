import { useCallback, useId, useRef, useState } from 'react'
import { api, ErroApi } from '../../cliente/api'
import type { CapacidadeLocal, ModeloLocal, ResultadoModelosLocais } from '../../cliente/respostas'
import { useEstado } from '../../cliente/store'
import { type Chave, useT } from '../../comum/i18n'
import { useCarrega } from '../../ganchos/carga'
import { Botao } from '../../primitivas/base'
import { Icone, type NomeIcone } from '../../primitivas/Icone'

export interface FonteModelosLocais {
  procura: () => Promise<ResultadoModelosLocais>
  testa: (base: string, modelo: string) => Promise<CapacidadeLocal>
}

type Busca =
  | { estado: 'procurando' }
  | { estado: 'erro' }
  | { estado: 'indisponivel' }
  | { estado: 'ok'; dados: ResultadoModelosLocais }

export function enderecoCurto(base: string): string {
  return base.replace(/^https?:\/\//, '').replace(/\/.*$/, '')
}

const SELO: Record<CapacidadeLocal, { papel: string; icone: NomeIcone; texto: Chave; dica: Chave }> = {
  bom_com_ferramentas: {
    papel: 'pronto',
    icone: 'ok',
    texto: 'settings.localModels.badge.good.label',
    dica: 'settings.localModels.badge.good.hint',
  },
  so_conversa: {
    papel: 'agendado',
    icone: 'conversa',
    texto: 'settings.localModels.badge.chat.label',
    dica: 'settings.localModels.badge.chat.hint',
  },
  nao_testado: {
    papel: 'neutro',
    icone: 'ajuda',
    texto: 'settings.localModels.badge.untested.label',
    dica: 'settings.localModels.badge.untested.hint',
  },
}

export function SeloCapacidade({
  capacidade,
  testando,
}: {
  capacidade: CapacidadeLocal
  testando?: boolean
}) {
  const { t } = useT()
  if (testando)
    return (
      <span className="selo-modelo papel-neutro" role="status">
        <span className="girando pequeno" aria-hidden="true" />
        {t('settings.localModels.testing')}
      </span>
    )
  const s = SELO[capacidade]
  return (
    <span className={`selo-modelo papel-${s.papel}`} title={t(s.dica)}>
      <Icone nome={s.icone} tamanho={12} />
      {t(s.texto)}
      <span className="so-leitor">. {t(s.dica)}</span>
    </span>
  )
}

function LinhaModelo({
  modelo,
  aoTestar,
}: {
  modelo: ModeloLocal
  aoTestar: () => Promise<CapacidadeLocal>
}) {
  const { t } = useT()
  const [capacidade, setCapacidade] = useState<CapacidadeLocal>(modelo.capacidade ?? 'nao_testado')
  const [testando, setTestando] = useState(false)
  const [falhou, setFalhou] = useState(false)
  const [anuncio, setAnuncio] = useState('')
  const testa = async () => {
    setTestando(true)
    setFalhou(false)
    setAnuncio('')
    try {
      const r = await aoTestar()
      setCapacidade(r)
      if (r === 'nao_testado') setFalhou(true)
      else setAnuncio(t('settings.localModels.announce', { id: modelo.id, estado: t(SELO[r].texto) }))
    } catch {
      setCapacidade('nao_testado')
      setFalhou(true)
    } finally {
      setTestando(false)
    }
  }
  return (
    <li className="modelo-local">
      <div className="modelo-local-linha">
        <span className="modelo-local-nome">{modelo.id}</span>
        <span className="modelo-local-acoes">
          <SeloCapacidade capacidade={capacidade} testando={testando} />
          {capacidade === 'nao_testado' && (
            <Botao
              pequeno
              disabled={testando}
              onClick={() => void testa()}
              aria-label={t('settings.localModels.testLabel', { id: modelo.id })}
            >
              {t('settings.localModels.test')}
            </Botao>
          )}
        </span>
      </div>
      <span className="so-leitor" role="status">
        {anuncio}
      </span>
      {falhou && (
        <p className="modelo-local-falha pequeno discreto" role="status">
          {t('settings.localModels.testFailed')}
        </p>
      )}
      {modelo.aviso && (
        <p className="modelo-local-aviso pequeno">
          <Icone nome="aviso" tamanho={14} />
          {modelo.aviso}
        </p>
      )}
    </li>
  )
}

export function CorpoModelosLocais({
  busca,
  fonte,
  aoProcurar,
}: {
  busca: Busca
  fonte: FonteModelosLocais
  aoProcurar: () => void
}) {
  const { t } = useT()
  if (busca.estado === 'indisponivel') return null
  if (busca.estado === 'procurando')
    return (
      <p className="modelos-locais-estado" role="status" aria-live="polite">
        <span className="girando" aria-hidden="true" />
        {t('settings.localModels.searching')}
      </p>
    )
  if (busca.estado === 'erro')
    return (
      <div className="modelos-locais-erro" role="alert">
        <Icone nome="aviso" tamanho={18} />
        <div>
          <p>{t('settings.localModels.error.title')}</p>
          <p className="discreto pequeno">{t('settings.localModels.error.hint')}</p>
          <Botao pequeno onClick={aoProcurar}>
            {t('settings.localModels.retry')}
          </Botao>
        </div>
      </div>
    )
  const grupos = busca.dados.runtimes.filter((r) => r.modelos.length > 0)
  if (grupos.length === 0)
    return (
      <div className="modelos-locais-vazio">
        <p>{t('settings.localModels.none.title')}</p>
        <p className="discreto pequeno">{t('settings.localModels.none.hint')}</p>
        <Botao tipo="principal" pequeno onClick={aoProcurar}>
          {t('settings.localModels.lookAgain')}
        </Botao>
      </div>
    )
  return (
    <div className="modelos-locais-grupos">
      {grupos.map((r) => (
        <div key={r.base} className="modelos-locais-grupo">
          <h4>
            {r.nome} <span className="discreto">· {enderecoCurto(r.base)}</span>
          </h4>
          <ul>
            {r.modelos.map((m) => (
              <LinhaModelo key={m.id} modelo={m} aoTestar={() => fonte.testa(r.base, m.id)} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

export function fonteDoServidor(ws: string): FonteModelosLocais {
  return {
    procura: () => api.modelosLocais(ws),
    testa: (base, modelo) => api.testaModeloLocal(ws, base, modelo),
  }
}

export function ModelosLocais({ fonte }: { fonte?: FonteModelosLocais }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const f = fonte ?? fonteDoServidor(ws)
  const fRef = useRef(f)
  fRef.current = f
  const titulo = useId()
  const [busca, setBusca] = useState<Busca>({ estado: 'procurando' })
  const procura = useCallback(() => {
    setBusca({ estado: 'procurando' })
    fRef.current
      .procura()
      .then((dados) => setBusca({ estado: 'ok', dados }))
      .catch((e) => setBusca({ estado: e instanceof ErroApi && e.status === 404 ? 'indisponivel' : 'erro' }))
  }, [])
  useCarrega(() => {
    procura()
  }, [procura])
  if (busca.estado === 'indisponivel') return null
  const vazio = busca.estado === 'ok' && busca.dados.runtimes.every((r) => r.modelos.length === 0)
  return (
    <section className="grupo-ajustes modelos-locais" aria-labelledby={titulo}>
      <header className="modelos-locais-topo">
        <div>
          <h3 id={titulo}>{t('settings.localModels.title')}</h3>
          <p className="discreto pequeno">{t('settings.localModels.hint')}</p>
        </div>
        {busca.estado !== 'erro' && !vazio && (
          <Botao pequeno disabled={busca.estado === 'procurando'} onClick={procura}>
            {t('settings.localModels.lookAgain')}
          </Botao>
        )}
      </header>
      <CorpoModelosLocais busca={busca} fonte={f} aoProcurar={procura} />
    </section>
  )
}
