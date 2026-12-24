import type { Session } from '@broto/types'
import { useRef, useState } from 'react'
import { api } from '../../cliente/api'
import { go } from '../../cliente/route'
import { useEstado } from '../../cliente/store'
import { exitFromAccount } from '../../comum/exit'
import { useT } from '../../comum/i18n'
import { useCarrega } from '../../ganchos/carga'
import { useIntervalo } from '../../ganchos/tempo'
import { Botao, Etiqueta, Interruptor, quando } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'
import { Linha } from '../../primitivas/Linha'
import { atualizaPessoa } from './Conta'
import {
  avisoTokens,
  esperaDoErro,
  mensagemDeErro,
  pedeCodigo,
  relogio,
  rotuloApagar,
  senhaTrocada,
} from './contaSeguranca'

function CampoCodigo({
  valor,
  muda,
  ref,
}: {
  valor: string
  muda: (v: string) => void
  ref?: React.Ref<HTMLInputElement>
}) {
  const { t } = useT()
  return (
    <input
      ref={ref}
      inputMode="numeric"
      autoComplete="one-time-code"
      value={valor}
      onChange={(e) => muda(e.target.value.replace(/\D/g, '').slice(0, 6))}
      placeholder={t('settings.security.code.placeholder')}
      aria-label={t('settings.security.code.label')}
      className="campo-codigo"
    />
  )
}

function useEspera() {
  const [ate, setAte] = useState(0)
  const [resta, setResta] = useState(0)
  const [livre, setLivre] = useState(false)
  useIntervalo(
    () => {
      const s = Math.max(0, Math.ceil((ate - Date.now()) / 1000))
      setResta(s)
      if (s === 0) {
        setAte(0)
        setLivre(true)
      }
    },
    ate ? 1000 : null,
    true,
  )
  const comeca = (x: unknown) => {
    const s = esperaDoErro(x)
    if (!s) return
    setLivre(false)
    setAte(Date.now() + s * 1000)
  }
  return { resta, livre, comeca }
}

function FimDaEspera({ livre }: { livre: boolean }) {
  const { t } = useT()
  return (
    <span className="so-leitor" aria-live="polite">
      {livre ? t('settings.security.canRetry') : ''}
    </span>
  )
}

export function Senha({ aoTrocar, children }: { aoTrocar: () => void; children?: React.ReactNode }) {
  const { t } = useT()
  const doisFatores = useEstado((e) => Boolean(e.conta?.pessoa?.doisFatores))
  const [aberta, setAberta] = useState(false)
  const [atual, setAtual] = useState('')
  const [nova, setNova] = useState('')
  const [codigo, setCodigo] = useState('')
  const [tokens, setTokens] = useState(0)
  const [apagarTokens, setApagarTokens] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [msg, setMsg] = useState<{ papel: string; texto: string } | null>(null)
  const refCodigo = useRef<HTMLInputElement>(null)
  const espera = useEspera()
  useCarrega(() => {
    if (!aberta) return
    api
      .sessoes()
      .then((l) => setTokens(l.filter((s) => s.tipo === 'token').length))
      .catch(() => setTokens(0))
  }, [aberta])
  const fecha = () => {
    setAberta(false)
    setAtual('')
    setNova('')
    setCodigo('')
    setApagarTokens(false)
  }
  const pronto = atual && nova.length >= 8 && (!doisFatores || codigo.length === 6)
  return (
    <section className="grupo-ajustes">
      <h3>{t('settings.security.title')}</h3>
      <div className="lista-ajustes">
        <Linha titulo={t('settings.security.password.title')} texto={t('settings.security.password.hint')}>
          {!aberta && (
            <Botao
              pequeno
              tipo="secundario"
              onClick={() => {
                setMsg(null)
                setAberta(true)
              }}
            >
              {t('settings.security.change')}
            </Botao>
          )}
        </Linha>
        {aberta && (
          <form
            className="linha-ajuste form-senha"
            onSubmit={async (e) => {
              e.preventDefault()
              setMsg(null)
              setEnviando(true)
              try {
                const r = await api.mudaSenha(atual, nova, {
                  ...(doisFatores ? { codigo } : {}),
                  ...(apagarTokens ? { apagarTokens: true } : {}),
                })
                setMsg({ papel: 'pronto', texto: senhaTrocada(r) })
                fecha()
                aoTrocar()
              } catch (x) {
                setMsg({ papel: 'erro', texto: mensagemDeErro(x) })
                espera.comeca(x)
                if (pedeCodigo(x)) {
                  setCodigo('')
                  refCodigo.current?.focus()
                }
              } finally {
                setEnviando(false)
              }
            }}
          >
            <input
              type="password"
              autoComplete="current-password"
              value={atual}
              onChange={(e) => setAtual(e.target.value)}
              placeholder={t('settings.security.password.current')}
              aria-label={t('settings.security.password.current')}
            />
            <input
              type="password"
              autoComplete="new-password"
              value={nova}
              onChange={(e) => setNova(e.target.value)}
              placeholder={t('settings.security.password.new')}
              aria-label={t('settings.security.password.newLabel')}
              minLength={8}
            />
            {doisFatores && <CampoCodigo ref={refCodigo} valor={codigo} muda={setCodigo} />}
            {tokens > 0 && (
              <div className="aviso-tokens">
                <p className="aviso-tokens-texto">
                  <Icone nome="aviso" tamanho={14} />
                  {avisoTokens(tokens)}
                </p>
                <label className="aviso-tokens-opcao">
                  <Interruptor rotulo={rotuloApagar(tokens)} ligado={apagarTokens} muda={setApagarTokens} />
                  <span aria-hidden="true">{rotuloApagar(tokens)}</span>
                </label>
              </div>
            )}
            <Botao pequeno tipo="principal" type="submit" disabled={!pronto || enviando || espera.resta > 0}>
              {espera.resta > 0
                ? t('settings.security.tryIn', { tempo: relogio(espera.resta) })
                : t('settings.security.save')}
            </Botao>
            <Botao pequeno tipo="fantasma" onClick={fecha}>
              {t('settings.security.cancel')}
            </Botao>
            <FimDaEspera livre={espera.livre} />
          </form>
        )}
        {children}
      </div>
      {msg && (
        <p className={`papel-texto-${msg.papel} pequeno`} role={msg.papel === 'erro' ? 'alert' : 'status'}>
          {msg.texto}
        </p>
      )}
    </section>
  )
}

export function DoisFatores() {
  const { t } = useT()
  const pessoa = useEstado((e) => e.conta?.pessoa)
  const [novo, setNovo] = useState<{ segredo: string; link: string } | null>(null)
  const [codigo, setCodigo] = useState('')
  const [senha, setSenha] = useState('')
  const [desligando, setDesligando] = useState(false)
  const [codigoOff, setCodigoOff] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const refCodigo = useRef<HTMLInputElement>(null)
  const espera = useEspera()
  if (!pessoa) return null
  const ligado = Boolean(pessoa.doisFatores)
  const fechaDesligar = () => {
    setDesligando(false)
    setSenha('')
    setCodigoOff('')
    setErro('')
  }
  return (
    <>
      <Linha
        titulo={t('settings.security.twoStep.title')}
        texto={ligado ? t('settings.security.twoStep.on') : t('settings.security.twoStep.off')}
      >
        {ligado
          ? !desligando && (
              <Botao pequeno tipo="fantasma" onClick={() => setDesligando(true)}>
                {t('settings.security.turnOff')}
              </Botao>
            )
          : !novo && (
              <Botao
                pequeno
                tipo="secundario"
                icone="escudo"
                onClick={async () => {
                  setErro('')
                  setNovo(await api.iniciaDoisFatores())
                }}
              >
                {t('settings.security.turnOn')}
              </Botao>
            )}
      </Linha>
      {novo && !ligado && (
        <form
          className="linha-ajuste dois-fatores"
          onSubmit={async (e) => {
            e.preventDefault()
            setErro('')
            try {
              atualizaPessoa(await api.ligaDoisFatores(novo.segredo, codigo))
              setNovo(null)
              setCodigo('')
            } catch (x) {
              setErro(mensagemDeErro(x))
            }
          }}
        >
          <ol>
            <li>
              {t('settings.security.twoStep.add')}{' '}
              <code className="segredo-totp">{novo.segredo.replace(/(.{4})/g, '$1 ').trim()}</code>{' '}
              <a href={novo.link} className="link-botao pequeno">
                {t('settings.security.twoStep.open')}
              </a>
            </li>
            <li>{t('settings.security.twoStep.type')}</li>
          </ol>
          <span className="linha">
            <CampoCodigo valor={codigo} muda={setCodigo} />
            <Botao pequeno tipo="principal" type="submit" disabled={codigo.length !== 6}>
              {t('settings.security.confirm')}
            </Botao>
            <Botao pequeno tipo="fantasma" onClick={() => setNovo(null)}>
              {t('settings.security.cancel')}
            </Botao>
          </span>
        </form>
      )}
      {desligando && ligado && (
        <form
          className="linha-ajuste form-senha"
          onSubmit={async (e) => {
            e.preventDefault()
            setErro('')
            setEnviando(true)
            try {
              atualizaPessoa(await api.desligaDoisFatores(senha, codigoOff))
              fechaDesligar()
            } catch (x) {
              setErro(mensagemDeErro(x))
              espera.comeca(x)
              if (pedeCodigo(x)) {
                setCodigoOff('')
                refCodigo.current?.focus()
              }
            } finally {
              setEnviando(false)
            }
          }}
        >
          <input
            type="password"
            autoComplete="current-password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            placeholder={t('settings.security.password.confirm')}
            aria-label={t('settings.security.password.yours')}
          />
          <CampoCodigo ref={refCodigo} valor={codigoOff} muda={setCodigoOff} />
          <Botao
            pequeno
            tipo="perigo"
            type="submit"
            disabled={!senha || codigoOff.length !== 6 || enviando || espera.resta > 0}
          >
            {espera.resta > 0
              ? t('settings.security.tryIn', { tempo: relogio(espera.resta) })
              : t('settings.security.turnOff')}
          </Botao>
          <Botao pequeno tipo="fantasma" onClick={fechaDesligar}>
            {t('settings.security.cancel')}
          </Botao>
          <FimDaEspera livre={espera.livre} />
        </form>
      )}
      {erro && (
        <p className="erro-texto pequeno" role="alert">
          {erro}
        </p>
      )}
    </>
  )
}

export function Sessoes() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws)
  const pessoaId = useEstado((e) => e.conta?.pessoa?.id)
  const [lista, setLista] = useState<Session[] | null>(null)
  const [nomeToken, setNomeToken] = useState('')
  const [token, setToken] = useState<string | null>(null)
  const [urlInsegura, setUrlInsegura] = useState(false)
  const [copiado, setCopiado] = useState(false)
  const carrega = () =>
    api
      .sessoes()
      .then(setLista)
      .catch(() => setLista([]))
  useCarrega(carrega, [])
  const navegadores = lista?.filter((s) => s.tipo === 'browser') ?? []
  const tokens = lista?.filter((s) => s.tipo === 'token') ?? []
  const linha = (s: Session) => (
    <div key={s.id} className="linha-ajuste">
      <Icone nome={s.tipo === 'token' ? 'terminal' : 'computador'} tamanho={18} />
      <div className="item-textos">
        <span className="item-nome">
          {s.nome ||
            (s.tipo === 'token'
              ? t('settings.security.session.token')
              : t('settings.security.session.browser'))}
          {s.atual && (
            <Etiqueta papel="pronto" icone="ok">
              {t('settings.security.session.this')}
            </Etiqueta>
          )}
        </span>
        <span className="item-sub">
          {s.usadoEm
            ? t('settings.security.session.used', { quando: quando(s.usadoEm), criado: quando(s.criadoEm) })
            : t('settings.security.session.never', { criado: quando(s.criadoEm) })}
        </span>
      </div>
      {!s.atual && (
        <Botao
          pequeno
          tipo="fantasma"
          onClick={async () => {
            await api.fechaSessao(s.id)
            carrega()
          }}
        >
          {s.tipo === 'token' ? t('settings.security.session.delete') : t('settings.security.session.leave')}
        </Botao>
      )}
    </div>
  )
  return (
    <>
      <section className="grupo-ajustes">
        <h3>{t('settings.security.open')}</h3>
        <div className="lista-ajustes">
          {navegadores.map(linha)}
          <div className="linha-ajuste">
            <Icone nome="grade" tamanho={18} />
            <div className="item-textos">
              <span className="item-nome">{t('settings.pairPhone.title')}</span>
              <span className="item-sub">{t('settings.account.pairHint')}</span>
            </div>
            <Botao pequeno onClick={() => go(`/w/${ws}/ajustes/onde`)}>
              {t('settings.pairPhone.show')}
            </Botao>
          </div>
          <button
            type="button"
            className="linha-ajuste linha-acao sair-navegador"
            onClick={() => exitFromAccount(pessoaId)}
          >
            {t('settings.account.signOutHere')}
          </button>
        </div>
      </section>
      <section className="grupo-ajustes">
        <h3>{t('settings.security.tokens.title')}</h3>
        <p className="discreto pequeno">
          {t('settings.security.tokens.use')}
          <code>broto</code>
          {t('settings.security.tokens.or')}
          <code>Authorization: Bearer brt_…</code>
          {t('settings.security.tokens.valid')}
        </p>
        <div className="lista-ajustes">
          {tokens.map(linha)}
          <form
            className="linha-ajuste"
            onSubmit={async (e) => {
              e.preventDefault()
              if (!nomeToken.trim()) return
              const r = await api.criaToken(nomeToken.trim())
              setToken(r.token)
              setUrlInsegura(Boolean(r.urlInsegura))
              setNomeToken('')
              carrega()
            }}
          >
            <input
              value={nomeToken}
              onChange={(e) => setNomeToken(e.target.value)}
              placeholder={t('settings.security.tokens.placeholder')}
              aria-label={t('settings.security.tokens.label')}
              maxLength={80}
            />
            <Botao pequeno tipo="secundario" icone="mais" type="submit" disabled={!nomeToken.trim()}>
              {t('settings.security.tokens.create')}
            </Botao>
          </form>
        </div>
        {token && (
          <output className="token-novo">
            <p>{t('settings.security.tokens.copyNow')}</p>
            {urlInsegura && (
              <div className="aviso-url">
                <strong>{t('settings.security.tokens.insecure')}</strong>
                <span>{t('settings.security.tokens.insecureHint')}</span>
              </div>
            )}
            <code>{token}</code>
            <Botao
              pequeno
              tipo="secundario"
              icone={copiado ? 'ok' : 'copiar'}
              onClick={() => {
                navigator.clipboard?.writeText(token).then(() => {
                  setCopiado(true)
                  setTimeout(() => setCopiado(false), 1400)
                })
              }}
            >
              {copiado ? t('settings.security.copied') : t('settings.security.copy')}
            </Botao>
          </output>
        )}
      </section>
    </>
  )
}
