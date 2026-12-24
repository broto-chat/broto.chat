import type { AiAccount } from '@broto/tipos'
import { type FormEvent, useRef, useState } from 'react'
import { codex, type EntradaCodex } from '../../cliente/codex'
import { useT } from '../../comum/i18n'
import { useCancelaEntradaAoSair } from '../../ganchos/contas'
import { useIntervalo } from '../../ganchos/tempo'
import { Botao, Campo, Segmentado } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'
import { Modal } from '../../primitivas/Modal'

type Modo = 'chatgpt' | 'chave'

export function AdicionaContaCodex({
  ws,
  fecha,
  pronta,
  reentra,
  volta,
}: {
  ws: string
  fecha: () => void
  pronta: (c: AiAccount) => void
  reentra?: AiAccount | undefined
  volta?: (() => void) | undefined
}) {
  const { t } = useT()
  const [modo, setModo] = useState<Modo>('chatgpt')
  const [apelido, setApelido] = useState('')
  const [chave, setChave] = useState('')
  const [entrada, setEntrada] = useState<EntradaCodex | null>(null)
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [copiado, setCopiado] = useState(false)
  const aberta = useRef<string | null>(null)
  useCancelaEntradaAoSair(ws, (w) => {
    if (aberta.current) void codex.cancela(w, aberta.current).catch(() => {})
  })
  useIntervalo(
    () =>
      entrada &&
      codex
        .entrada(ws, entrada.id)
        .then((e) => {
          setEntrada(e)
          if (e.estado === 'falhou' || e.estado === 'expirou') {
            aberta.current = null
            setErro(e.erro ?? t('settings.codex.failed'))
          }
        })
        .catch(() => {}),
    entrada?.estado === 'esperando' ? 2000 : null,
  )

  const pegaCodigo = async () => {
    setErro('')
    setOcupado(true)
    try {
      const e = await codex.entra(ws, reentra?.id)
      aberta.current = e.id
      setEntrada(e)
      window.open(e.url, '_blank', 'noopener')
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }
  const copia = async () => {
    if (!entrada) return
    await navigator.clipboard.writeText(entrada.codigo).catch(() => {})
    setCopiado(true)
  }
  const envia = async (ev: FormEvent) => {
    ev.preventDefault()
    setErro('')
    setOcupado(true)
    try {
      let conta: AiAccount
      if (modo === 'chave') conta = await codex.criaPorChave(ws, apelido.trim() || 'Codex', chave.trim())
      else {
        if (!entrada) return
        conta = await codex.conclui(ws, entrada.id, apelido.trim() || undefined)
        aberta.current = null
      }
      pronta(conta)
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }
  const entrou = entrada?.estado === 'pronta'
  const podeEnviar = modo === 'chave' ? Boolean(chave.trim()) : entrou
  return (
    <Modal
      titulo={
        reentra ? t('settings.codex.signInAgain', { apelido: reentra.apelido }) : t('settings.codex.title')
      }
      texto={reentra ? undefined : t('settings.codex.hint')}
      fecha={fecha}
      largura="medio"
      rodape={
        <>
          <Botao tipo="fantasma" onClick={volta ?? fecha}>
            {volta ? t('settings.codex.back') : t('settings.codex.cancel')}
          </Botao>
          <Botao tipo="principal" type="submit" form="adiciona-codex" disabled={!podeEnviar || ocupado}>
            {ocupado ? t('settings.codex.checking') : t('settings.codex.connect')}
          </Botao>
        </>
      }
    >
      <form id="adiciona-codex" className="pilha" onSubmit={envia}>
        {!reentra && (
          <Segmentado
            rotulo={t('settings.codex.how')}
            valor={modo}
            opcoes={[
              { valor: 'chatgpt', texto: t('settings.codex.mode.chatgpt') },
              { valor: 'chave', texto: t('settings.codex.mode.key') },
            ]}
            muda={(v) => {
              setModo(v)
              setErro('')
            }}
          />
        )}
        {!reentra && (
          <Campo rotulo={t('settings.codex.name')} dica={t('settings.codex.name.hint')}>
            <input
              value={apelido}
              maxLength={80}
              onChange={(e) => setApelido(e.target.value)}
              placeholder={t('settings.codex.name.placeholder')}
            />
          </Campo>
        )}
        {modo === 'chave' ? (
          <Campo rotulo={t('settings.codex.mode.key')} dica={t('settings.codex.key.hint')}>
            <input
              type="password"
              value={chave}
              autoComplete="off"
              onChange={(e) => setChave(e.target.value)}
              placeholder={t('settings.codex.key.placeholder')}
            />
          </Campo>
        ) : (
          <ol className="passos-entrada">
            <li>
              <span>{t('settings.codex.step1')}</span>
              <Botao pequeno onClick={pegaCodigo} disabled={ocupado || entrou}>
                {entrada ? t('settings.codex.getAnother') : t('settings.codex.getCode')}
              </Botao>
            </li>
            {entrada && (
              <li>
                <span>{t('settings.codex.step2')}</span>
                <span className="codigo-entrada">
                  <strong>{entrada.codigo}</strong>
                  <Botao pequeno tipo="fantasma" onClick={copia}>
                    {copiado ? t('settings.codex.copied') : t('settings.codex.copy')}
                  </Botao>
                  <a href={entrada.url} target="_blank" rel="noopener noreferrer" className="link-botao">
                    {t('settings.codex.openPage')}
                  </a>
                </span>
              </li>
            )}
            {entrada && (
              <li role="status">
                {entrou ? (
                  <span>
                    <Icone nome="ok" tamanho={14} /> {t('settings.codex.signedIn')}
                  </span>
                ) : (
                  <span className="discreto">
                    <span className="girando pequeno" aria-hidden="true" /> {t('settings.codex.waiting')}
                  </span>
                )}
              </li>
            )}
          </ol>
        )}
        <p className="discreto pequeno">
          <Icone nome="cadeado" tamanho={12} /> {t('settings.codex.privacy')}
        </p>
        {erro && (
          <p className="erro-texto pequeno" role="alert">
            {erro}
          </p>
        )}
      </form>
    </Modal>
  )
}
