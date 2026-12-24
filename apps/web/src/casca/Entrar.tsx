import { type FormEvent, useState } from 'react'
import { ApiError, api } from '../cliente/api'
import type { OpenInvite } from '../cliente/responses'
import { go } from '../cliente/route'
import { change } from '../cliente/store'
import { useT } from '../comum/i18n'
import { useCarrega } from '../ganchos/carga'
import { reage } from '../primitivas/Broto'
import { Botao, Campo } from '../primitivas/base'
import { CartaoEntrada, TrioEntrada } from '../primitivas/CartaoEntrada'
import { Icone } from '../primitivas/Icone'
import { EntrarNesteComputador } from './EntrarNesteComputador'
import { EsqueciSenha } from './EsqueciSenha'
import { PainelServidor } from './PainelServidor'
import { TrocaServidor } from './TrocaServidor'

export function Entrar({
  primeiroAcesso,
  convite,
}: {
  primeiroAcesso: boolean
  convite?: OpenInvite | undefined
}) {
  const { t } = useT()
  const [modo, setModo] = useState<'entrar' | 'cadastro' | 'esqueci'>(
    primeiroAcesso || convite ? 'cadastro' : 'entrar',
  )
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState(convite?.email ?? '')
  const [codigo, setCodigo] = useState('')
  const [pedeCodigo, setPedeCodigo] = useState(false)
  const [senha, setSenha] = useState('')
  const [mostraSenha, setMostraSenha] = useState(false)
  const [workspace, setWorkspace] = useState('')
  const [erro, setErro] = useState(() => {
    try {
      return new URLSearchParams(location.search).get('erro') ?? ''
    } catch {
      return ''
    }
  })
  const [ocupado, setOcupado] = useState(false)
  const [sso, setSso] = useState<{ id: string; nome: string; exigir: boolean }[]>([])

  const procuraSso = modo === 'entrar' && /@[^@\s]+\.[a-z]{2,}$/i.test(email)
  useCarrega(
    () => {
      if (!procuraSso) return setSso([])
      api
        .ssoDescobre(email)
        .then(setSso)
        .catch(() => setSso([]))
    },
    [email, modo],
    { espera: procuraSso ? 350 : 0 },
  )
  const soSso = sso.some((x) => x.exigir)
  const entraSso = (id: string) => {
    location.href = `/api/sso/${id}/start?email=${encodeURIComponent(email)}`
  }
  const [foco, setFoco] = useState<'texto' | 'senha' | null>(null)
  const largo = typeof matchMedia === 'function' && matchMedia('(min-width: 64rem)').matches
  const olhar =
    foco === 'senha'
      ? largo
        ? 'esquerda'
        : 'cima'
      : foco === 'texto'
        ? largo
          ? 'direita'
          : 'baixo'
        : undefined
  const ondeFoco = (f: 'texto' | 'senha') => ({ onFocus: () => setFoco(f), onBlur: () => setFoco(null) })

  const envia = async (e: FormEvent) => {
    e.preventDefault()
    setErro('')
    setOcupado(true)
    try {
      let conta =
        modo === 'entrar'
          ? await api.entrar({ email, senha, ...(pedeCodigo ? { codigo } : {}) })
          : await api.cadastro({
              nome,
              email,
              senha,
              ...(convite ? { convite: convite.token } : workspace.trim() ? { workspace } : {}),
            })
      if (convite && modo === 'entrar') {
        const r = await api.aceitaConvite(convite.token).catch(() => null)
        if (r) conta = { ...conta, workspaces: r.workspaces }
      }
      if (convite) {
        const novo = conta.workspaces?.find((w) => w.nome === convite.workspace)
        if (novo) go(`/w/${novo.id}`, true)
      }
      reage('entrar', 'respondeu')
      await new Promise((r) => setTimeout(r, 450))
      change(() => ({ conta }))
    } catch (x) {
      if (x instanceof ApiError && x.dados?.precisaCodigo) {
        setPedeCodigo(true)
        setErro(pedeCodigo ? x.message : '')
        reage('entrar', pedeCodigo ? 'triste' : 'attentif')
        return
      }
      setErro((x as Error).message)
      reage('entrar', 'triste')
    } finally {
      setOcupado(false)
    }
  }

  if (modo === 'esqueci') return <EsqueciSenha emailInicial={email} voltar={() => setModo('entrar')} />

  const titulo = convite
    ? t('shell.signIn.joinTeam', { team: convite.workspace })
    : modo === 'entrar'
      ? t('shell.signIn.title')
      : primeiroAcesso
        ? t('shell.signIn.start')
        : t('shell.signIn.createAccount')
  const expressao = foco === 'senha' ? 'timide' : foco ? 'attentif' : 'heureux'
  const reduzido = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

  return (
    <CartaoEntrada
      simples
      passo={modo}
      cabecalho={
        <TrioEntrada
          grande
          expressao={expressao}
          olhar={olhar}
          ocupado={ocupado}
          seguir={!foco && !reduzido}
        />
      }
      fora={
        <>
          <PainelServidor />
          {!convite && <TrocaServidor />}
        </>
      }
    >
      <form className="entrada-form" onSubmit={envia}>
        {convite && <p className="entrada-sobretitulo">{t('shell.signIn.invite')}</p>}
        <h1>{titulo}</h1>
        {convite ? (
          <p className="entrada-suave">
            {t('shell.signIn.invited', { team: convite.workspace })}{' '}
            {modo === 'cadastro' ? t('shell.signIn.inviteCreate') : t('shell.signIn.inviteAccept')}
          </p>
        ) : modo === 'entrar' ? (
          <p className="entrada-suave">{t('shell.signIn.subtitle')}</p>
        ) : null}
        {modo === 'cadastro' && (
          <Campo rotulo={t('shell.signIn.yourName')}>
            <input
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              required
              autoComplete="name"
              {...ondeFoco('texto')}
            />
          </Campo>
        )}
        <Campo rotulo={t('shell.signIn.email')}>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
            {...ondeFoco('texto')}
          />
        </Campo>
        {!soSso && (
          <div className="campo">
            <span className="entrada-rotulos">
              <label className="campo-rotulo" htmlFor="entrada-senha">
                {t('shell.signIn.password')}
              </label>
              {modo === 'entrar' && (
                <button type="button" className="link-botao" onClick={() => setModo('esqueci')}>
                  {t('shell.signIn.forgot')}
                </button>
              )}
            </span>
            <span className="entrada-senha">
              <input
                id="entrada-senha"
                type={mostraSenha ? 'text' : 'password'}
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                required
                minLength={modo === 'cadastro' ? 8 : 1}
                autoComplete={modo === 'entrar' ? 'current-password' : 'new-password'}
                {...ondeFoco('senha')}
              />
              <button
                type="button"
                className="botao-icone"
                aria-label={t('shell.signIn.showPassword')}
                aria-pressed={mostraSenha}
                onClick={() => setMostraSenha((v) => !v)}
              >
                <Icone nome="olho" tamanho={17} />
              </button>
            </span>
            {modo === 'cadastro' && <span className="campo-dica">{t('shell.signIn.passwordHint')}</span>}
          </div>
        )}
        {pedeCodigo && modo === 'entrar' && (
          <Campo rotulo={t('shell.signIn.code')} dica={t('shell.signIn.codeHint')}>
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              value={codigo}
              onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))}
              required
              className="campo-codigo"
              {...ondeFoco('texto')}
            />
          </Campo>
        )}
        {modo === 'cadastro' && !convite && (
          <Campo rotulo={t('shell.signIn.teamName')} dica={t('shell.signIn.teamNameHint')}>
            <input
              value={workspace}
              onChange={(e) => setWorkspace(e.target.value)}
              placeholder={t('shell.signIn.teamPlaceholder')}
              {...ondeFoco('texto')}
            />
          </Campo>
        )}
        {erro && (
          <p className="erro-texto" role="alert">
            {erro}
          </p>
        )}
        {!soSso && (
          <Botao tipo="principal" type="submit" disabled={ocupado} className="entrada-botao">
            {modo === 'entrar' ? t('shell.signIn.submit') : t('shell.signIn.createAndEnter')}
          </Botao>
        )}
        {modo === 'entrar' &&
          sso.map((w) => (
            <Botao
              key={w.id}
              tipo={soSso ? 'principal' : 'secundario'}
              icone="cadeado"
              onClick={() => entraSso(w.id)}
            >
              {t('shell.signIn.sso', { name: w.nome })}
            </Botao>
          ))}
        {modo === 'entrar' && sso.length > 0 && (
          <p className="entrada-dica-sso">{t('shell.signIn.ssoHint')}</p>
        )}
        {modo === 'entrar' && !convite && (
          <EntrarNesteComputador
            aoEntrar={(conta) => {
              reage('entrar', 'respondeu')
              change(() => ({ conta }))
            }}
          />
        )}
        <p className="entrada-rodape">
          {modo === 'entrar' ? t('shell.signIn.noAccount') : t('shell.signIn.haveAccount')}{' '}
          <button
            type="button"
            className="link-botao"
            onClick={() => setModo(modo === 'entrar' ? 'cadastro' : 'entrar')}
          >
            {modo === 'entrar' ? t('shell.signIn.createOne') : t('shell.signIn.submit')}
          </button>
        </p>
      </form>
    </CartaoEntrada>
  )
}
