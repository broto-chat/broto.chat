import { useCallback, useId, useRef, useState } from 'react'
import { ApiError, api } from '../../client/api'
import type { LocalCapacity, LocalModel, LocalModelResult } from '../../client/responses'
import { useAppState } from '../../client/store'
import { type Key, useT } from '../../common/i18n'
import { useLoad } from '../../hooks/load'
import { Button } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'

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

const BADGE: Record<LocalCapacity, { papel: string; icone: string; texto: Key; dica: Key }> = {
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

export function CapacityBadge({ capacity, testing }: { capacity: LocalCapacity; testing?: boolean }) {
  const { t } = useT()
  if (testing)
    return (
      <span className="selo-modelo papel-neutro" role="status">
        <span className="girando pequeno" aria-hidden="true" />
        {t('settings.localModels.testing')}
      </span>
    )
  const s = BADGE[capacity]
  return (
    <span className={`selo-modelo papel-${s.papel}`} title={t(s.dica)}>
      <Icon name={s.icone} size={12} />
      {t(s.texto)}
      <span className="so-leitor">. {t(s.dica)}</span>
    </span>
  )
}

function ModelLine({ model, onTest }: { model: LocalModel; onTest: () => Promise<LocalCapacity> }) {
  const { t } = useT()
  const [capacity, setCapacity] = useState<LocalCapacity>(model.capacidade ?? 'nao_testado')
  const [testing, setTesting] = useState(false)
  const [failed, setFailed] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const test = async () => {
    setTesting(true)
    setFailed(false)
    setAnnouncement('')
    try {
      const r = await onTest()
      setCapacity(r)
      if (r === 'nao_testado') setFailed(true)
      else setAnnouncement(t('settings.localModels.announce', { id: model.id, estado: t(BADGE[r].texto) }))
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
        <span className="modelo-local-nome">{model.id}</span>
        <span className="modelo-local-acoes">
          <CapacityBadge capacity={capacity} testing={testing} />
          {capacity === 'nao_testado' && (
            <Button
              pequeno
              disabled={testing}
              onClick={() => void test()}
              aria-label={t('settings.localModels.testLabel', { id: model.id })}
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
      {model.aviso && (
        <p className="modelo-local-aviso pequeno">
          <Icon name="aviso" size={14} />
          {model.aviso}
        </p>
      )}
    </li>
  )
}

export function LocalModelBody({
  search: busca,
  source,
  onSearch,
}: {
  search: Search
  source: LocalModelSource
  onSearch: () => void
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
        <Icon name="aviso" size={18} />
        <div>
          <p>{t('settings.localModels.error.title')}</p>
          <p className="discreto pequeno">{t('settings.localModels.error.hint')}</p>
          <Button pequeno onClick={onSearch}>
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
        <Button tipo="principal" pequeno onClick={onSearch}>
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
              <ModelLine key={m.id} model={m} onTest={() => source.testa(r.base, m.id)} />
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

export function LocalModels({ source }: { source?: LocalModelSource }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const f = source ?? serverSource(ws)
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
      <LocalModelBody search={search} source={f} onSearch={lookup} />
    </section>
  )
}
