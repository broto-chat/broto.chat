import { type FormEvent, useCallback, useState } from 'react'
import { api, type Clouds } from '../../../cliente/api'
import { go } from '../../../cliente/route'
import { currentLanguage, useT } from '../../../comum/i18n'
import { useCarrega } from '../../../ganchos/carga'
import { Botao } from '../../../primitivas/base'
import { Escolha } from '../../../primitivas/Escolha'
import { Icone } from '../../../primitivas/Icone'

export function NovaNaNuvem({ ws, pronto }: { ws: string; pronto: () => void }) {
  const { t } = useT()
  const [nuvens, setNuvens] = useState<Clouds | null>(null)
  const [prov, setProv] = useState('')
  const [regiao, setRegiao] = useState('')
  const [tamanho, setTamanho] = useState('')
  const [nome, setNome] = useState('')
  const [chave, setChave] = useState('')
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [precos, setPrecos] = useState<Record<string, number>>({})
  const carrega = useCallback(
    () =>
      api
        .nuvens(ws)
        .then((n) => {
          setNuvens(n)
          setProv((p) => p || n.provedores[0]?.id || '')
        })
        .catch((e) => setErro((e as Error).message)),
    [ws],
  )
  useCarrega(() => {
    carrega()
  }, [carrega])
  const comChave = nuvens?.provedores.find((x) => x.id === prov)?.temChave ?? false
  useCarrega(() => {
    setPrecos({})
    if (prov && comChave)
      api
        .precosNuvem(ws, prov)
        .then(setPrecos)
        .catch(() => {})
  }, [ws, prov, comChave])
  if (!nuvens) return erro ? <p className="erro-texto">{erro}</p> : null
  const p = nuvens.provedores.find((x) => x.id === prov)
  if (!p) return null

  const guardaChave = async () => {
    setErro('')
    setOcupado(true)
    try {
      await api.criaItemCofre(ws, {
        tipo: 'chave',
        nome: p.chave,
        valor: chave.trim(),
        site: '',
        usuario: '',
        descricao: t('settings.machines.cloud.keyDescription', { nome: p.nome }),
        agentes: [],
      })
      setChave('')
      await carrega()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }
  const cria = async (e: FormEvent) => {
    e.preventDefault()
    setErro('')
    setOcupado(true)
    try {
      await api.criaMaquina(ws, {
        nome: nome.trim() || t('settings.machines.cloud.defaultName', { nome: p.nome }),
        tipo: 'cloud',
        provedor: p.id,
        regiao: regiao || p.regioes[0]?.id || '',
        tamanho: tamanho || p.tamanhos[0]?.id || '',
      })
      pronto()
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setOcupado(false)
    }
  }
  return (
    <form className="cartao nova-nuvem" onSubmit={cria}>
      <div className="segmentado">
        {nuvens.provedores.map((x) => (
          <button
            key={x.id}
            type="button"
            aria-pressed={x.id === prov}
            className={x.id === prov ? 'sel' : ''}
            onClick={() => {
              setProv(x.id)
              setRegiao('')
              setTamanho('')
            }}
          >
            {x.nome}
          </button>
        ))}
      </div>
      {!nuvens.publico && (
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
          <Icone nome="cadeado" tamanho={12} />{' '}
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
              value={chave}
              onChange={(e) => setChave(e.target.value)}
              placeholder={p.id === 'digitalocean' ? 'dop_v1_…' : t('settings.machines.cloud.projectToken')}
            />
            <Botao pequeno disabled={!chave.trim() || ocupado} onClick={guardaChave} icone="cadeado">
              {t('settings.machines.cloud.save')}
            </Botao>
          </div>
        </div>
      )}
      <div className="nova-nuvem-campos">
        <input
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          placeholder={t('settings.machines.cloud.defaultName', { nome: p.nome })}
          aria-label={t('settings.machines.cloud.machineName')}
          maxLength={60}
        />
        <Escolha
          rotulo={t('settings.machines.cloud.region')}
          valor={regiao || p.regioes[0]?.id || ''}
          opcoes={p.regioes.map((r) => ({ valor: r.id, rotulo: r.nome }))}
          muda={setRegiao}
        />
        <Escolha
          rotulo={t('settings.machines.cloud.size')}
          valor={tamanho || p.tamanhos[0]?.id || ''}
          opcoes={p.tamanhos.map((tam) => ({
            valor: tam.id,
            rotulo: tam.nome,
            ...(precos[tam.id] !== undefined
              ? {
                  sub: t('settings.machines.cloud.perMonth', {
                    preco: (precos[tam.id] ?? 0).toLocaleString(currentLanguage(), {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    }),
                  }),
                }
              : {}),
          }))}
          muda={setTamanho}
        />
      </div>
      <div className="linha">
        <span className="discreto pequeno">
          {t(
            Object.keys(precos).length
              ? 'settings.machines.cloud.billedWithPrice'
              : 'settings.machines.cloud.billed',
            { nome: p.nome },
          )}
        </span>
        <span className="espaco" />
        <Botao tipo="principal" type="submit" disabled={ocupado || !p.temChave || !nuvens.publico}>
          {ocupado ? t('settings.machines.cloud.creating') : t('settings.machines.cloud.create')}
        </Botao>
      </div>
      {erro && <p className="erro-texto">{erro}</p>}
    </form>
  )
}
