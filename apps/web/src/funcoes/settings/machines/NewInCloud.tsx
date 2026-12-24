import { type FormEvent, useCallback, useState } from 'react'
import { api, type Clouds } from '../../../cliente/api'
import { go } from '../../../cliente/route'
import { currentLanguage, useT } from '../../../comum/i18n'
import { useLoad } from '../../../ganchos/load'
import { Button } from '../../../primitivas/base'
import { Choice } from '../../../primitivas/Choice'
import { Icon } from '../../../primitivas/Icon'

export function NewInCloud({ ws, pronto }: { ws: string; pronto: () => void }) {
  const { t } = useT()
  const [clouds, setClouds] = useState<Clouds | null>(null)
  const [provider, setProvider] = useState('')
  const [region, setRegion] = useState('')
  const [size, setSize] = useState('')
  const [name, setName] = useState('')
  const [key, setKey] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [prices, setPrices] = useState<Record<string, number>>({})
  const load = useCallback(
    () =>
      api
        .nuvens(ws)
        .then((n) => {
          setClouds(n)
          setProvider((p) => p || n.provedores[0]?.id || '')
        })
        .catch((e) => setError((e as Error).message)),
    [ws],
  )
  useLoad(() => {
    load()
  }, [load])
  const withKey = clouds?.provedores.find((x) => x.id === provider)?.temChave ?? false
  useLoad(() => {
    setPrices({})
    if (provider && withKey)
      api
        .precosNuvem(ws, provider)
        .then(setPrices)
        .catch(() => {})
  }, [ws, provider, withKey])
  if (!clouds) return error ? <p className="erro-texto">{error}</p> : null
  const p = clouds.provedores.find((x) => x.id === provider)
  if (!p) return null

  const saveKey = async () => {
    setError('')
    setBusy(true)
    try {
      await api.criaItemCofre(ws, {
        tipo: 'chave',
        nome: p.chave,
        valor: key.trim(),
        site: '',
        usuario: '',
        descricao: t('settings.machines.cloud.keyDescription', { nome: p.nome }),
        agentes: [],
      })
      setKey('')
      await load()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const create = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await api.criaMaquina(ws, {
        nome: name.trim() || t('settings.machines.cloud.defaultName', { nome: p.nome }),
        tipo: 'cloud',
        provedor: p.id,
        regiao: region || p.regioes[0]?.id || '',
        tamanho: size || p.tamanhos[0]?.id || '',
      })
      pronto()
    } catch (x) {
      setError((x as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="cartao nova-nuvem" onSubmit={create}>
      <div className="segmentado">
        {clouds.provedores.map((x) => (
          <button
            key={x.id}
            type="button"
            aria-pressed={x.id === provider}
            className={x.id === provider ? 'sel' : ''}
            onClick={() => {
              setProvider(x.id)
              setRegion('')
              setSize('')
            }}
          >
            {x.nome}
          </button>
        ))}
      </div>
      {!clouds.publico && (
        <p className="nova-nuvem-aviso pequeno">
          {t('settings.machines.cloud.localOnly')}{' '}
          {'brotoApp' in window ? (
            <>
              {t('settings.machines.cloud.inAppBefore')}{' '}
              <button type="button" className="link-botao" onClick={() => go(`/w/${ws}/ajustes/computador`)}>
                {t('settings.machines.cloud.inAppLink')}
              </button>{' '}
              {t('settings.machines.cloud.inAppAfter')}
            </>
          ) : (
            <>{t('settings.machines.cloud.needsPublic')}</>
          )}
        </p>
      )}
      {p.temChave ? (
        <p className="discreto pequeno">
          <Icon nome="cadeado" tamanho={12} />{' '}
          {t('settings.machines.cloud.keyInVault', { nome: p.nome, chave: p.chave })}
        </p>
      ) : (
        <div className="nova-nuvem-chave">
          <label className="pequeno" htmlFor="chave-nuvem">
            {t('settings.machines.cloud.keyLabel', { nome: p.nome })} <code>{p.chave}</code>
            {t('settings.machines.cloud.keyLabelAfter')}
          </label>
          <div className="linha">
            <input
              id="chave-nuvem"
              type="password"
              autoComplete="off"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder={p.id === 'digitalocean' ? 'dop_v1_…' : t('settings.machines.cloud.projectToken')}
            />
            <Button pequeno disabled={!key.trim() || busy} onClick={saveKey} icone="cadeado">
              {t('settings.machines.cloud.save')}
            </Button>
          </div>
        </div>
      )}
      <div className="nova-nuvem-campos">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('settings.machines.cloud.defaultName', { nome: p.nome })}
          aria-label={t('settings.machines.cloud.machineName')}
          maxLength={60}
        />
        <Choice
          rotulo={t('settings.machines.cloud.region')}
          valor={region || p.regioes[0]?.id || ''}
          opcoes={p.regioes.map((r) => ({ valor: r.id, rotulo: r.nome }))}
          muda={setRegion}
        />
        <Choice
          rotulo={t('settings.machines.cloud.size')}
          valor={size || p.tamanhos[0]?.id || ''}
          opcoes={p.tamanhos.map((tam) => ({
            valor: tam.id,
            rotulo: tam.nome,
            ...(prices[tam.id] !== undefined
              ? {
                  sub: t('settings.machines.cloud.perMonth', {
                    preco: (prices[tam.id] ?? 0).toLocaleString(currentLanguage(), {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    }),
                  }),
                }
              : {}),
          }))}
          muda={setSize}
        />
      </div>
      <div className="linha">
        <span className="discreto pequeno">
          {t(
            Object.keys(prices).length
              ? 'settings.machines.cloud.billedWithPrice'
              : 'settings.machines.cloud.billed',
            { nome: p.nome },
          )}
        </span>
        <span className="espaco" />
        <Button tipo="principal" type="submit" disabled={busy || !p.temChave || !clouds.publico}>
          {busy ? t('settings.machines.cloud.creating') : t('settings.machines.cloud.create')}
        </Button>
      </div>
      {error && <p className="erro-texto">{error}</p>}
    </form>
  )
}
