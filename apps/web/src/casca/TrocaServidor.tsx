import type { PonteApp, ServidoresDoApp } from '@broto/tipos'
import { type FormEvent, useState } from 'react'
import { t, useT } from '../comum/i18n'
import { useCarrega } from '../ganchos/carga'
import { Botao } from '../primitivas/base'
import { Icone } from '../primitivas/Icone'

export const ponteServidor = () => (window as unknown as { brotoApp?: PonteApp }).brotoApp?.servidor ?? null

export interface OpcaoServidor {
  valor: string
  nome: string
  detalhe: string
}

export const semProtocolo = (e: string) => e.replace(/^https?:\/\//, '')

export function opcoesDeServidor(d: ServidoresDoApp): OpcaoServidor[] {
  return [
    { valor: 'local', nome: t('shell.switch.thisComputer'), detalhe: t('shell.switch.dataHere') },
    ...d.lista.map((e) => ({ valor: e, nome: semProtocolo(e), detalhe: t('shell.switch.server') })),
  ]
}

export function nomeDoAtual(atual: string | null) {
  if (atual === 'local') return t('shell.switch.thisComputer')
  return atual ? semProtocolo(atual) : t('shell.switch.elsewhere')
}

export function TrocaServidorVista({
  dados,
  aberto,
  indo,
  erro,
  endereco,
  aoAbrir,
  aoEscolher,
  aoDigitar,
  aoConectar,
}: {
  dados: ServidoresDoApp
  aberto: boolean
  indo: string | null
  erro: string
  endereco: string
  aoAbrir: () => void
  aoEscolher: (valor: string) => void
  aoDigitar: (t: string) => void
  aoConectar: (e: FormEvent) => void
}) {
  const { t } = useT()
  return (
    <div className={`troca-servidor${aberto ? ' aberto' : ''}`}>
      <button type="button" className="troca-servidor-atual" aria-expanded={aberto} onClick={aoAbrir}>
        <Icone nome={dados.atual === 'local' ? 'computador' : 'globo'} tamanho={14} />
        <span className="troca-servidor-nome">{nomeDoAtual(dados.atual)}</span>
        <span className="troca-servidor-trocar">{aberto ? t('shell.close') : t('shell.switch.change')}</span>
      </button>
      {aberto && (
        <div className="troca-servidor-painel">
          <ul className="troca-servidor-lista">
            {opcoesDeServidor(dados).map((o) => {
              const atual = o.valor === dados.atual
              return (
                <li key={o.valor}>
                  <button
                    type="button"
                    className={`troca-servidor-opcao${atual ? ' atual' : ''}`}
                    aria-current={atual || undefined}
                    disabled={indo !== null}
                    onClick={() => aoEscolher(o.valor)}
                  >
                    <Icone nome={o.valor === 'local' ? 'computador' : 'globo'} tamanho={16} />
                    <span className="troca-servidor-texto">
                      <strong>{o.nome}</strong>
                      <span>
                        {indo === o.valor
                          ? t('shell.switch.connecting')
                          : atual
                            ? t('shell.switch.hereNow')
                            : o.detalhe}
                      </span>
                    </span>
                    {atual && <Icone nome="ok" tamanho={14} />}
                  </button>
                </li>
              )
            })}
          </ul>
          <form className="troca-servidor-novo" onSubmit={aoConectar}>
            <input
              value={endereco}
              onChange={(e) => aoDigitar(e.target.value)}
              placeholder={t('shell.switch.placeholder')}
              aria-label={t('shell.switch.addressLabel')}
              inputMode="url"
              autoCapitalize="off"
              spellCheck={false}
              disabled={indo !== null}
            />
            <Botao type="submit" pequeno disabled={indo !== null || !endereco.trim()}>
              {indo !== null && !opcoesDeServidor(dados).some((o) => o.valor === indo)
                ? t('shell.switch.connecting')
                : t('shell.switch.go')}
            </Botao>
          </form>
          {erro && (
            <p className="erro-texto" role="alert">
              {erro}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

export function TrocaServidor() {
  const { t } = useT()
  const [dados, setDados] = useState<ServidoresDoApp | null>(null)
  const [aberto, setAberto] = useState(false)
  const [indo, setIndo] = useState<string | null>(null)
  const [erro, setErro] = useState('')
  const [endereco, setEndereco] = useState('')

  useCarrega(
    (vivo) =>
      ponteServidor()
        ?.lista()
        .then((d) => vivo() && setDados(d))
        .catch(() => {}),
    [],
  )

  if (!dados) return null
  const vai = async (valor: string) => {
    const p = ponteServidor()
    if (!p || valor === dados.atual) return
    setErro('')
    setIndo(valor)
    try {
      const r = await p.troca(valor)
      if (!r.ok) setErro(r.erro ?? t('shell.switch.failed'))
    } catch (x) {
      setErro((x as Error).message || t('shell.switch.failed'))
    } finally {
      setIndo(null)
    }
  }
  return (
    <TrocaServidorVista
      dados={dados}
      aberto={aberto}
      indo={indo}
      erro={erro}
      endereco={endereco}
      aoAbrir={() => setAberto(!aberto)}
      aoEscolher={vai}
      aoDigitar={setEndereco}
      aoConectar={(e) => {
        e.preventDefault()
        void vai(endereco.trim())
      }}
    />
  )
}
