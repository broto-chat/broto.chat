import { useCallback, useId, useRef, useState } from 'react'
import { ApiError, api } from '../../client/api'
import type { LocalCapacity, LocalModel, LocalModelResult } from '../../client/responses'
import { useEstado } from '../../client/store'
import { type Key, useT } from '../../common/i18n'
import { useLoad } from '../../hooks/load'
import { Button } from '../../primitives/base'
import { Icon, type IconName } from '../../primitives/Icon'

export interface LocalModelSource {
  procura: () => Promise<LocalModelResult>
  testa: (base: string, model: string) => Promise<LocalCapacity>
}

type Search =
  | { estado: 'procurando' }
  | { estado: 'erro' }
  | { estado: 'indisponivel' }
  | { estado: 'ok'; dados: LocalModelResult }

export function shortAddress(base: string): string {
  return base.replace(/^https?:\/\//, '').replace(/\/.*$/, '')
}

const BADGE: Record<LocalCapacity, { papel: string; icone: IconName; texto: Key; dica: Key }> = {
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

export function CapacityBadge({ capacidade, testando }: { capacidade: LocalCapacity; testando?: boolean }) {
  const { t } = useT()
  if (testando)
    return (
      <span className="selo-modelo papel-neutro" role="status">
        <span className="girando pequeno" aria-hidden="true" />
        {t('settings.localModels.testing')}
      </span>
    )
  const s = BADGE[capacidade]
  return (
    <span className={`selo-modelo papel-${s.papel}`} title={t(s.dica)}>
      <Icon nome={s.icone} tamanho={12} />
      {t(s.texto)}
      <span className="so-leitor">. {t(s.dica)}</span>
    </span>
  )
}

function ModelLine({ modelo, aoTestar }: { modelo: LocalModel; aoTestar: () => Promise<LocalCapacity> }) {
  const { t } = useT()
  const [capacity, setCapacity] = useState<LocalCapacity>(modelo.capacidade ?? 'nao_testado')
  const [testing, setTesting] = useState(false)
  const [failed, setFailed] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const test = async () => {
    setTesting(true)
    setFailed(false)
    setAnnouncement('')
    try {
      const r = await aoTestar()
      setCapacity(r)
      if (r === 'nao_testado') setFailed(true)
      else setAnnouncement(t('settings.localModels.announce', { id: modelo.id, estado: t(BADGE[r].texto) }))
    } catch {
      setCapacity('nao_testado')
      setFailed(true)
    } finally {
      setTesting(false)
    }
  }
  return (
    <li className="modelo-local">
      <div className="modelo-local-linha">
        <span className="modelo-local-nome">{modelo.id}</span>
        <span className="modelo-local-acoes">
          <CapacityBadge capacidade={capacity} testando={testing} />
          {capacity === 'nao_testado' && (
            <Button
              pequeno
              disabled={testing}
              onClick={() => void test()}
              aria-label={t('settings.localModels.testLabel', { id: modelo.id })}
            >
              {t('settings.localModels.test')}
            </Button>
          )}
        </span>
      </div>
      <span className="so-leitor" role="status">
        {announcement}
      </span>
      {failed && (
        <p className="modelo-local-falha pequeno discreto" role="status">
          {t('settings.localModels.testFailed')}
        </p>
      )}
      {modelo.aviso && (
        <p className="modelo-local-aviso pequeno">
          <Icon nome="aviso" tamanho={14} />
          {modelo.aviso}
        </p>
      )}
    </li>
  )
}

export function LocalModelBody({
  busca,
  fonte,
  aoProcurar,
}: {
  busca: Search
  fonte: LocalModelSource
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
        <Icon nome="aviso" tamanho={18} />
        <div>
          <p>{t('settings.localModels.error.title')}</p>
          <p className="discreto pequeno">{t('settings.localModels.error.hint')}</p>
          <Button pequeno onClick={aoProcurar}>
            {t('settings.localModels.retry')}
          </Button>
        </div>
      </div>
    )
  const groups = busca.dados.runtimes.filter((r) => r.modelos.length > 0)
  if (groups.length === 0)
    return (
      <div className="modelos-locais-vazio">
        <p>{t('settings.localModels.none.title')}</p>
        <p className="discreto pequeno">{t('settings.localModels.none.hint')}</p>
        <Button tipo="principal" pequeno onClick={aoProcurar}>
          {t('settings.localModels.lookAgain')}
        </Button>
      </div>
    )
  return (
    <div className="modelos-locais-grupos">
      {groups.map((r) => (
        <div key={r.base} className="modelos-locais-grupo">
          <h4>
            {r.nome} <span className="discreto">· {shortAddress(r.base)}</span>
          </h4>
          <ul>
            {r.modelos.map((m) => (
              <ModelLine key={m.id} modelo={m} aoTestar={() => fonte.testa(r.base, m.id)} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

export function serverSource(ws: string): LocalModelSource {
  return {
    procura: () => api.modelosLocais(ws),
    testa: (base, model) => api.testaModeloLocal(ws, base, model),
  }
}

export function LocalModels({ fonte }: { fonte?: LocalModelSource }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const f = fonte ?? serverSource(ws)
  const fRef = useRef(f)
  fRef.current = f
  const title = useId()
  const [search, setSearch] = useState<Search>({ estado: 'procurando' })
  const lookup = useCallback(() => {
    setSearch({ estado: 'procurando' })
    fRef.current
      .procura()
      .then((data) => setSearch({ estado: 'ok', dados: data }))
      .catch((e) =>
        setSearch({ estado: e instanceof ApiError && e.status === 404 ? 'indisponivel' : 'erro' }),
      )
  }, [])
  useLoad(() => {
    lookup()
  }, [lookup])
  if (search.estado === 'indisponivel') return null
  const empty = search.estado === 'ok' && search.dados.runtimes.every((r) => r.modelos.length === 0)
  return (
    <section className="grupo-ajustes modelos-locais" aria-labelledby={title}>
      <header className="modelos-locais-topo">
        <div>
          <h3 id={title}>{t('settings.localModels.title')}</h3>
          <p className="discreto pequeno">{t('settings.localModels.hint')}</p>
        </div>
        {search.estado !== 'erro' && !empty && (
          <Button pequeno disabled={search.estado === 'procurando'} onClick={lookup}>
            {t('settings.localModels.lookAgain')}
          </Button>
        )}
      </header>
      <LocalModelBody busca={search} fonte={f} aoProcurar={lookup} />
    </section>
  )
}
