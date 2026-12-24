import type { AiAccount } from '@broto/types'
import { type FormEvent, useRef, useState } from 'react'
import { api } from '../../cliente/api'
import { type Chave, useT } from '../../comum/i18n'
import { useCancelaEntradaAoSair } from '../../ganchos/contas'
import { Botao, Campo, Segmentado } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'
import { Logo } from '../../primitivas/Logo'
import { Modal } from '../../primitivas/Modal'
import { AdicionaContaCodex } from './AdicionaContaCodex'

type Tipo = 'claude' | 'codex' | 'anthropic' | 'openai' | 'compativel' | 'local'

const VERDE_OPENAI = '#10a37f'

const TIPOS: { id: Tipo; nome: Chave; texto: Chave; logo: string; letra: string; cor: string }[] = [
  {
    id: 'claude',
    nome: 'settings.addAccount.claude.name',
    texto: 'settings.addAccount.claude.hint',
    logo: 'claude',
    letra: 'C',
    cor: '#d97757',
  },
  {
    id: 'codex',
    nome: 'settings.addAccount.codex.name',
    texto: 'settings.addAccount.codex.hint',
    logo: 'openai',
    letra: 'X',
    cor: VERDE_OPENAI,
  },
  {
    id: 'anthropic',
    nome: 'settings.addAccount.anthropic.name',
    texto: 'settings.addAccount.anthropic.hint',
    logo: 'anthropic',
    letra: 'A',
    cor: '#d97757',
  },
  {
    id: 'openai',
    nome: 'settings.addAccount.openai.name',
    texto: 'settings.addAccount.openai.hint',
    logo: 'openai',
    letra: 'O',
    cor: VERDE_OPENAI,
  },
  {
    id: 'compativel',
    nome: 'settings.addAccount.compatible.name',
    texto: 'settings.addAccount.compatible.hint',
    logo: 'openrouter',
    letra: 'R',
    cor: '#6467f2',
  },
  {
    id: 'local',
    nome: 'settings.addAccount.local.name',
    texto: 'settings.addAccount.local.hint',
    logo: 'ollama',
    letra: 'L',
    cor: '#a3a3a3',
  },
]

const enderecoCurto = (u: string, padrao: string) =>
  u.replace(/^https?:\/\//, '').replace(/\/.*$/, '') || padrao

export function AdicionaConta({
  ws,
  fecha,
  pronta,
  reentra,
}: {
  ws: string
  fecha: () => void
  pronta: (c: AiAccount) => void
  reentra?: AiAccount
}) {
  const { t } = useT()
  const [tipo, setTipo] = useState<Tipo | null>(
    reentra ? (reentra.provedor === 'codex' ? 'codex' : 'claude') : null,
  )
  const [endereco, setEndereco] = useState('')
  const [runtime, setRuntime] = useState<'ollama' | 'lmstudio'>('ollama')
  const [modelo, setModelo] = useState('')
  const [apelido, setApelido] = useState('')
  const [chave, setChave] = useState('')
  const [codigo, setCodigo] = useState('')
  const [entrada, setEntrada] = useState<{ id: string; url: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const aberta = useRef<string | null>(null)
  useCancelaEntradaAoSair(ws, (w) => {
    if (aberta.current) void api.cancelaEntradaClaude(w, aberta.current).catch(() => {})
  })

  const abre = async () => {
    setErro('')
    setOcupado(true)
    try {
      const e = await api.entraClaude(ws, reentra?.id)
      aberta.current = e.id
      setEntrada(e)
      window.open(e.url, '_blank', 'noopener,noreferrer')
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  const envia = async (ev: FormEvent) => {
    ev.preventDefault()
    setErro('')
    setOcupado(true)
    try {
      let conta: AiAccount
      if (tipo === 'claude') {
        if (!entrada) return
        conta = await api.codigoClaude(ws, entrada.id, codigo.trim(), apelido.trim() || undefined)
        aberta.current = null
      } else if (tipo === 'local') {
        conta = await api.criaContaIa(ws, {
          provedor: 'ollama',
          apelido: apelido.trim() || (runtime === 'lmstudio' ? 'LM Studio' : 'Ollama'),
          runtime,
          enderecoBase:
            endereco.trim() ||
            (runtime === 'lmstudio' ? 'http://localhost:1234/v1' : 'http://localhost:11434/v1'),
          ...(modelo.trim() ? { modelo: modelo.trim() } : {}),
          ...(chave.trim() ? { credencial: chave.trim() } : {}),
        })
      } else if (tipo) {
        conta = await api.criaContaIa(ws, {
          provedor: tipo === 'anthropic' ? 'anthropic' : 'openai',
          apelido:
            apelido.trim() ||
            (tipo === 'anthropic'
              ? 'Anthropic'
              : tipo === 'openai'
                ? 'OpenAI'
                : enderecoCurto(endereco, t('settings.addAccount.compatible.name'))),
          credencial: chave.trim(),
          ...(tipo === 'compativel' ? { enderecoBase: endereco.trim() } : {}),
        })
      } else return
      pronta(conta)
      fecha()
    } catch (x) {
      setErro((x as Error).message)
      if (tipo === 'claude') {
        aberta.current = null
        setEntrada(null)
        setCodigo('')
      }
    } finally {
      setOcupado(false)
    }
  }

  if (tipo === 'codex')
    return (
      <AdicionaContaCodex
        ws={ws}
        fecha={fecha}
        pronta={pronta}
        reentra={reentra}
        volta={reentra ? undefined : () => setTipo(null)}
      />
    )
  const claude = tipo === 'claude'
  const podeEnviar = claude
    ? Boolean(entrada && codigo.trim())
    : tipo === 'local'
      ? true
      : tipo === 'compativel'
        ? Boolean(chave.trim() && endereco.trim())
        : Boolean(chave.trim())
  const escolhido = TIPOS.find((x) => x.id === tipo)
  return (
    <Modal
      titulo={
        reentra
          ? t('settings.addAccount.signInAgain', { apelido: reentra.apelido })
          : t('settings.addAccount.title')
      }
      texto={reentra ? undefined : t('settings.addAccount.hint')}
      fecha={fecha}
      largura="medio"
      rodape={
        <>
          {tipo && !reentra ? (
            <Botao
              tipo="fantasma"
              onClick={() => {
                setTipo(null)
                setErro('')
              }}
            >
              {t('settings.addAccount.back')}
            </Botao>
          ) : (
            <Botao tipo="fantasma" onClick={fecha}>
              {t('settings.addAccount.cancel')}
            </Botao>
          )}
          {tipo && (
            <Botao tipo="principal" type="submit" form="adiciona-conta" disabled={!podeEnviar || ocupado}>
              {ocupado ? t('settings.addAccount.checking') : t('settings.addAccount.connect')}
            </Botao>
          )}
        </>
      }
    >
      {!tipo ? (
        <ul className="tipos-conta">
          {TIPOS.map((tp) => (
            <li key={tp.id}>
              <button type="button" className="linha-app" onClick={() => setTipo(tp.id)}>
                <span
                  className="icone-app"
                  style={{ width: 38, height: 38, '--cor-app': tp.cor } as never}
                  aria-hidden="true"
                >
                  {Logo({ id: tp.logo, tamanho: 20 }) ?? tp.letra}
                </span>
                <span className="item-textos">
                  <span className="item-nome">{t(tp.nome)}</span>
                  <span className="item-sub">{t(tp.texto)}</span>
                </span>
                <Icone nome="direita" tamanho={16} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <form id="adiciona-conta" className="pilha" onSubmit={envia}>
          {escolhido && !reentra && (
            <p className="tipo-escolhido">
              <span
                className="icone-app"
                style={{ width: 28, height: 28, '--cor-app': escolhido.cor } as never}
                aria-hidden="true"
              >
                {Logo({ id: escolhido.logo, tamanho: 15 }) ?? escolhido.letra}
              </span>
              <strong>{t(escolhido.nome)}</strong>
            </p>
          )}
          {!reentra && (
            <Campo rotulo={t('settings.addAccount.name')} dica={t('settings.addAccount.name.hint')}>
              <input
                value={apelido}
                maxLength={80}
                onChange={(e) => setApelido(e.target.value)}
                placeholder={
                  claude
                    ? t('settings.addAccount.name.placeholderClaude')
                    : t('settings.addAccount.name.placeholderKey')
                }
              />
            </Campo>
          )}
          {claude ? (
            <>
              <ol className="passos-entrada">
                <li>
                  <span>{t('settings.addAccount.claude.step1')}</span>
                  <Botao pequeno icone="externo" onClick={abre} disabled={ocupado}>
                    {entrada ? t('settings.addAccount.openAgain') : t('settings.addAccount.openPage')}
                  </Botao>
                  {entrada && (
                    <a
                      className="pequeno discreto quebra"
                      href={entrada.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {t('settings.addAccount.noOpen')}
                    </a>
                  )}
                </li>
                <li>
                  <span>{t('settings.addAccount.claude.step2')}</span>
                  <input
                    aria-label={t('settings.addAccount.codeLabel')}
                    value={codigo}
                    onChange={(e) => setCodigo(e.target.value)}
                    disabled={!entrada}
                    autoComplete="off"
                    spellCheck={false}
                    className="mono"
                    maxLength={2000}
                  />
                </li>
              </ol>
              <p className="discreto pequeno">
                <Icone nome="cadeado" tamanho={12} className="inline" /> {t('settings.addAccount.privacy')}
              </p>
            </>
          ) : (
            <>
              {tipo === 'local' && (
                <div>
                  <p className="campo-rotulo">{t('settings.addAccount.runsOn')}</p>
                  <Segmentado
                    rotulo={t('settings.addAccount.runsOn')}
                    valor={runtime}
                    opcoes={[
                      { valor: 'ollama', texto: 'Ollama' },
                      { valor: 'lmstudio', texto: 'LM Studio' },
                    ]}
                    muda={setRuntime}
                  />
                </div>
              )}
              {(tipo === 'compativel' || tipo === 'local') && (
                <Campo
                  rotulo={t('settings.addAccount.address')}
                  dica={
                    tipo === 'local'
                      ? t('settings.addAccount.address.local')
                      : t('settings.addAccount.address.remote')
                  }
                >
                  <input
                    value={endereco}
                    onChange={(e) => setEndereco(e.target.value)}
                    className="mono"
                    placeholder={
                      tipo === 'local'
                        ? runtime === 'lmstudio'
                          ? 'http://localhost:1234/v1'
                          : 'http://localhost:11434/v1'
                        : 'https://'
                    }
                    required={tipo === 'compativel'}
                  />
                </Campo>
              )}
              {tipo === 'local' && (
                <Campo rotulo={t('settings.addAccount.model')} dica={t('settings.addAccount.model.hint')}>
                  <input
                    value={modelo}
                    onChange={(e) => setModelo(e.target.value)}
                    className="mono"
                    placeholder={t('settings.example.localModel')}
                  />
                </Campo>
              )}
              <Campo
                rotulo={
                  tipo === 'local' ? t('settings.addAccount.keyOptional') : t('settings.addAccount.key')
                }
                dica={
                  tipo === 'anthropic'
                    ? t('settings.addAccount.key.anthropic')
                    : tipo === 'openai'
                      ? t('settings.addAccount.key.openai')
                      : tipo === 'compativel'
                        ? t('settings.addAccount.key.compatible')
                        : t('settings.addAccount.key.local')
                }
              >
                <input
                  value={chave}
                  onChange={(e) => setChave(e.target.value)}
                  type="password"
                  autoComplete="off"
                  className="mono"
                  required={tipo !== 'local'}
                />
              </Campo>
            </>
          )}
          {erro && (
            <p className="erro-texto" role="alert">
              {erro}
            </p>
          )}
        </form>
      )}
    </Modal>
  )
}
