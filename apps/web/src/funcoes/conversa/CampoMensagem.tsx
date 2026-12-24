import { createTyping, sendWithGesture } from '@broto/mascot/comportamento'
import { type Agent, readableSize } from '@broto/types'
import { Fragment, type KeyboardEvent, useRef, useState } from 'react'
import { useEstado } from '../../cliente/store'
import { listen, useFieldDictation } from '../../comum/DictateButton'
import { t, useT } from '../../comum/i18n'
import { withoutSound } from '../../comum/liveDictation'
import { useAvisoDeDigitacao, useDigitacao } from '../../ganchos/digitacao'
import { useAlturaDoTexto } from '../../ganchos/dom'
import { useQuandoMuda } from '../../ganchos/quandoMuda'
import { acorda, Broto, reage } from '../../primitivas/Broto'
import { DataEscolha, diaIso, Escolha } from '../../primitivas/Escolha'
import { relogio, useGravador } from '../../primitivas/gravador'
import { Icone } from '../../primitivas/Icone'
import { LIMITE_ANEXO } from './Chat'

interface Pendente {
  chave: string
  nome: string
  tamanho: number
  estado: 'subindo' | 'pronto' | 'erro'
  id?: string
  erro?: string
}

const HORAS = Array.from(
  { length: 48 },
  (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`,
)

export function horariosProntos(agora = new Date()) {
  const amanha = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1, 9, 0)
  const segunda = new Date(
    agora.getFullYear(),
    agora.getMonth(),
    agora.getDate() + ((8 - agora.getDay()) % 7 || 7),
    9,
    0,
  )
  const lista = [
    { rotulo: t('chat.compose.in1Hour'), quando: agora.getTime() + 3_600_000 },
    { rotulo: t('chat.compose.tomorrow'), quando: amanha.getTime() },
  ]
  if (segunda.getTime() !== amanha.getTime())
    lista.push({ rotulo: t('chat.compose.monday'), quando: segunda.getTime() })
  return lista
}

function EscolheHorario({ escolhe, fecha }: { escolhe: (quando: number) => void; fecha: () => void }) {
  const { t } = useT()
  const [dia, setDia] = useState(diaIso(new Date(Date.now() + 86_400_000)))
  const [hora, setHora] = useState('09:00')
  const [h, m] = hora.split(':').map(Number)
  const [a, mes, d] = dia.split('-').map(Number)
  const escolhido = a && mes && d ? new Date(a, mes - 1, d, h ?? 9, m ?? 0).getTime() : 0
  return (
    <fieldset className="agenda-envio">
      <legend className="discreto pequeno">{t('chat.compose.sendLaterAs')}</legend>
      {horariosProntos().map((x) => (
        <button
          key={x.rotulo}
          type="button"
          className="botao botao-secundario botao-p"
          onClick={() => escolhe(x.quando)}
        >
          {x.rotulo}
        </button>
      ))}
      <span className="agenda-outro">
        <DataEscolha rotulo={t('chat.compose.day')} valor={dia} muda={setDia} limpar={false} tamanho="p" />
        <Escolha
          rotulo={t('chat.compose.hour')}
          valor={hora}
          opcoes={HORAS.map((x) => ({ valor: x, rotulo: x }))}
          muda={setHora}
        />
        <button
          type="button"
          className="botao botao-principal botao-p"
          disabled={escolhido < Date.now() + 60_000}
          onClick={() => escolhe(escolhido)}
        >
          {t('chat.compose.schedule')}
        </button>
      </span>
      <button type="button" className="botao-icone" aria-label={t('chat.compose.close')} onClick={fecha}>
        <Icone nome="x" tamanho={14} />
      </button>
    </fieldset>
  )
}

export function CampoMensagem({
  para,
  envia,
  anexa,
  agente,
  placeholder,
  onDigitando,
  trabalhando,
  parar,
  agenda,
}: {
  para: string
  envia: (
    t: string,
    anexos?: string[],
    voz?: { anexo: string; duracaoMs: number; transcricao?: string },
  ) => Promise<void>
  agenda?: ((t: string, quando: number) => Promise<void>) | undefined
  anexa?: ((f: File) => Promise<{ id: string }>) | undefined
  agente?: Agent | null | undefined
  placeholder?: string | undefined
  onDigitando?: ((sim: boolean) => void) | undefined
  trabalhando?: boolean | undefined
  parar?: (() => void) | undefined
}) {
  const { t } = useT()
  const agentes = useEstado((e) => e.painel?.agentes)
  const habilidades = useEstado((e) => e.painel?.habilidades)
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const [mais, setMais] = useState(false)
  const [agendando, setAgendando] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)
  const seletor = useRef<HTMLInputElement>(null)
  const [pendentes, setPendentes] = useState<Pendente[]>([])
  const sobe = (fs: File[]) => {
    if (!anexa) return
    for (const f of fs.slice(0, 10)) {
      const chave = `${f.name}-${f.size}-${Math.random()}`
      if (f.size > LIMITE_ANEXO) {
        setPendentes((p) => [
          ...p,
          { chave, nome: f.name, tamanho: f.size, estado: 'erro', erro: t('chat.compose.tooBig') },
        ])
        continue
      }
      setPendentes((p) => [...p, { chave, nome: f.name, tamanho: f.size, estado: 'subindo' }])
      anexa(f).then(
        (a) =>
          setPendentes((p) => p.map((x) => (x.chave === chave ? { ...x, estado: 'pronto', id: a.id } : x))),
        (e) =>
          setPendentes((p) =>
            p.map((x) => (x.chave === chave ? { ...x, estado: 'erro', erro: (e as Error).message } : x)),
          ),
      )
    }
  }
  const prontos = pendentes.filter((p) => p.estado === 'pronto' && p.id).map((p) => p.id as string)
  const ws = useEstado((e) => e.ws)
  const gravador = useGravador()
  const ditado = useFieldDictation({ campo: ref, texto, muda: setTexto, aoErro: setErro })
  const dita = () => {
    setErro('')
    if (ws) void ditado.comeca(ws)
  }
  const gravaVoz = async () => {
    setErro('')
    if (!ws) return
    await gravador.comeca().catch((e) => setErro((e as Error).message))
  }
  const mandaVoz = async () => {
    if (!anexa) return
    setErro('')
    const g = await gravador.para()
    if (!g) {
      setErro(withoutSound())
      return
    }
    if (g.duracaoMs < 700) {
      setErro(t('chat.compose.tooShort'))
      return
    }
    setEnviando(true)
    try {
      const ext = g.audio.type.includes('mp4') ? 'm4a' : g.audio.type.includes('ogg') ? 'ogg' : 'webm'
      const [a, dito] = await Promise.all([
        anexa(new File([g.audio], `voz.${ext}`, { type: g.audio.type.split(';')[0] })),
        ws ? listen(ws, g.audio, g.duracaoMs).catch(() => '') : '',
      ])
      await envia('', [a.id], {
        anexo: a.id,
        duracaoMs: g.duracaoMs,
        ...(dito.trim() ? { transcricao: dito.trim() } : {}),
      })
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setEnviando(false)
    }
  }
  const subindo = pendentes.some((p) => p.estado === 'subindo')
  const agenteId = agente?.id
  const expressao = agente?.expressao
  const dormindo = useRef(false)
  dormindo.current = agente?.estado === 'sleeping'
  const digitacao = useDigitacao(
    () =>
      createTyping({
        reage: (r) => {
          if (!agenteId) return
          if (dormindo.current) acorda(agenteId)
          reage(agenteId, r)
        },
        acorda: () => (agenteId !== undefined && dormindo.current ? acorda(agenteId) : false),
      }),
    [agenteId],
  )
  const [dispensado, setDispensado] = useState<string | null>(null)
  const aberta = texto !== dispensado
  const mencao = texto.match(/@([\p{L}\d_-]*)$/u)?.[1]
  const sugestoes =
    aberta && mencao !== undefined
      ? (agentes ?? []).filter((a) => a.nome.toLowerCase().startsWith(mencao.toLowerCase())).slice(0, 6)
      : []
  const barra = texto.match(/^\/([a-z0-9-]*)$/)?.[1]
  const skills =
    aberta && barra !== undefined
      ? (habilidades ?? [])
          .filter((h) => (!h.agenteId || h.agenteId === agente?.id) && h.nome.startsWith(barra))
          .slice(0, 6)
      : []
  const [sel, setSel] = useState(0)
  const opcoes = sugestoes.length ? sugestoes.length : skills.length
  useQuandoMuda([mencao, barra], () => setSel(0))

  useAvisoDeDigitacao(texto, onDigitando)

  useAlturaDoTexto(ref, texto, 240)

  const manda = async () => {
    const t = texto.trim()
    if ((!t && !prontos.length) || enviando || subindo) return
    setEnviando(true)
    setErro('')
    digitacao.para()
    try {
      await sendWithGesture(
        t,
        (x) => envia(x, prontos),
        (r) => {
          if (agenteId) reage(agenteId, r, { daPessoa: true })
        },
        expressao,
      )
      setTexto('')
      setPendentes([])
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setEnviando(false)
      ref.current?.focus()
    }
  }
  const escolhe = (i: number) => {
    const a = sugestoes[i]
    const h = skills[i]
    if (a) setTexto(texto.replace(/@[\p{L}\d_-]*$/u, `@${a.nome} `))
    else if (h) setTexto(`/${h.nome} `)
    ref.current?.focus()
  }
  const tecla = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (opcoes && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault()
      setSel((s) => (s + (e.key === 'ArrowDown' ? 1 : opcoes - 1)) % opcoes)
      return
    }
    if (e.key === 'Escape' && opcoes) {
      e.preventDefault()
      setDispensado(texto)
      return
    }
    if ((e.key === 'Enter' || e.key === 'Tab') && opcoes && !e.shiftKey) {
      e.preventDefault()
      escolhe(sel)
      return
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      manda()
    }
  }
  return (
    <div className="campo-mensagem">
      {(sugestoes.length > 0 || skills.length > 0) && (
        <div
          className="sugestoes-campo"
          id="sugestoes-campo"
          role="listbox"
          aria-label={t('chat.compose.suggestions')}
        >
          {sugestoes.map((a, i) => (
            <Fragment key={a.id}>
              <button
                type="button"
                id={`sugestao-${i}`}
                role="option"
                aria-selected={sel === i}
                className={sel === i ? 'sel' : ''}
                onClick={() => escolhe(i)}
              >
                <Broto cor={a.cor} agenteId={a.id} estado={a.estado} expressao={a.expressao} tamanho={22} />
                <strong>{a.nome}</strong>
                <span className="sugestao-funcao">{a.funcao}</span>
                {sel === i && (
                  <span className="sugestao-enter" aria-hidden="true">
                    ↵
                  </span>
                )}
              </button>
            </Fragment>
          ))}
          {skills.map((h, i) => (
            <Fragment key={h.id}>
              <button
                type="button"
                id={`sugestao-${sugestoes.length + i}`}
                role="option"
                aria-selected={sel === i}
                className={sel === i ? 'sel' : ''}
                onClick={() => escolhe(i)}
              >
                <span className="habilidade-icone pequeno">
                  <Icone nome="raio" tamanho={13} />
                </span>
                <code>/{h.nome}</code>
                <span className="discreto">{h.titulo}</span>
              </button>
            </Fragment>
          ))}
          <p className="sugestoes-dica" aria-hidden="true">
            <span>↑↓ {t('chat.compose.pick')}</span>
            <span>↵ {sugestoes.length ? t('chat.compose.call') : t('chat.compose.use')}</span>
            <span>esc {t('chat.compose.dismiss')}</span>
          </p>
        </div>
      )}
      {pendentes.length > 0 && (
        <ul className="anexos-pendentes" aria-label={t('chat.compose.attached')}>
          {pendentes.map((p) => (
            <li key={p.chave} className={`anexo-pendente ${p.estado}`} title={p.erro ?? p.nome}>
              <Icone nome={p.estado === 'erro' ? 'aviso' : 'arquivo'} tamanho={14} />
              <span className="anexo-nome">{p.nome}</span>
              <span className="discreto">
                {p.estado === 'subindo'
                  ? t('chat.compose.uploading')
                  : p.estado === 'erro'
                    ? p.erro
                    : readableSize(p.tamanho)}
              </span>
              <button
                type="button"
                aria-label={t('chat.compose.removeFile', { nome: p.nome })}
                onClick={() => setPendentes((x) => x.filter((y) => y.chave !== p.chave))}
              >
                <Icone nome="x" tamanho={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: dropping files is a shortcut; + › Attach does the same */}
      <div
        className="campo-pilula"
        onDragOver={(e) => {
          if (anexa && e.dataTransfer.types.includes('Files')) e.preventDefault()
        }}
        onDrop={(e) => {
          if (!anexa || !e.dataTransfer.files.length) return
          e.preventDefault()
          sobe([...e.dataTransfer.files])
        }}
      >
        {anexa && (
          <input
            ref={seletor}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              sobe([...(e.currentTarget.files ?? [])])
              e.currentTarget.value = ''
            }}
          />
        )}
        <div className="menu-ancora">
          <button
            type="button"
            className="campo-mais"
            aria-label={t('chat.compose.add')}
            aria-expanded={mais}
            onClick={() => setMais((v) => !v)}
          >
            <Icone nome="mais" tamanho={16} />
          </button>
          {mais && (
            <div className="menu menu-cima">
              <button
                type="button"
                onClick={() => {
                  setMais(false)
                  setTexto((t) => `${t}${t && !t.endsWith(' ') ? ' ' : ''}@`)
                  ref.current?.focus()
                }}
              >
                <Icone nome="bot" tamanho={15} /> {t('chat.compose.callAgent')}{' '}
                <kbd className="menu-kbd">@</kbd>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMais(false)
                  setTexto('/')
                  ref.current?.focus()
                }}
              >
                <Icone nome="raio" tamanho={15} /> {t('chat.compose.useSkill')}{' '}
                <kbd className="menu-kbd">/</kbd>
              </button>
              {anexa && (
                <button
                  type="button"
                  onClick={() => {
                    setMais(false)
                    seletor.current?.click()
                  }}
                >
                  <Icone nome="arquivo" tamanho={15} /> {t('chat.compose.attach')}
                </button>
              )}
              {anexa && !texto.trim() && !pendentes.length && (
                <button
                  type="button"
                  onClick={() => {
                    setMais(false)
                    void gravaVoz()
                  }}
                >
                  <Icone nome="mic" tamanho={15} /> {t('chat.compose.voiceMessage')}
                </button>
              )}
            </div>
          )}
        </div>
        {gravador.gravando && (
          <div className="gravando" role="status" aria-live="polite">
            <span className="ponto-gravando" aria-hidden="true" />
            <span>{t('chat.compose.recording', { tempo: relogio(gravador.decorrido) })}</span>
            <span className="espaco" />
            <button type="button" className="gravando-cancelar" onClick={gravador.cancela}>
              {t('chat.compose.cancel')}
            </button>
          </div>
        )}
        <textarea
          hidden={gravador.gravando}
          ref={ref}
          rows={1}
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value)
            if (e.target.value.trim()) digitacao.tecla()
            else digitacao.para()
          }}
          onFocus={() => {
            if (agenteId) reage(agenteId, 'olha-baixo')
          }}
          onKeyDown={tecla}
          onPaste={(e) => {
            const fs = [...e.clipboardData.files]
            if (anexa && fs.length) {
              e.preventDefault()
              sobe(fs)
            }
          }}
          placeholder={
            ditado.ativo ? t('chat.compose.speakNow') : (placeholder ?? t('chat.compose.messageTo', { para }))
          }
          aria-label={t('chat.compose.messageTo', { para })}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={sugestoes.length > 0 || skills.length > 0}
          aria-controls={sugestoes.length > 0 || skills.length > 0 ? 'sugestoes-campo' : undefined}
          aria-activedescendant={sugestoes.length > 0 || skills.length > 0 ? `sugestao-${sel}` : undefined}
        />
        {!gravador.gravando && !ditado.ativo && ws && (
          <button
            type="button"
            className="campo-enviar microfone"
            aria-label={t('chat.compose.dictate')}
            title={t('chat.compose.dictateHint')}
            disabled={enviando}
            onClick={dita}
          >
            <Icone nome="mic" tamanho={16} />
          </button>
        )}
        {gravador.gravando ? (
          <button
            type="button"
            className="campo-enviar"
            aria-label={t('chat.compose.sendAudio')}
            onClick={mandaVoz}
          >
            <Icone nome="enviar" tamanho={16} />
          </button>
        ) : ditado.ativo ? (
          <>
            <span className="ditando" role="status" aria-live="polite">
              {ditado.estado === 'terminando' ? (
                <>
                  <span className="girando pequeno" aria-hidden="true" />
                  <span className="so-leitor">{t('chat.compose.finishing')}</span>
                </>
              ) : (
                <>
                  <span className="ponto-gravando" aria-hidden="true" />
                  <span className="so-leitor">{t('chat.compose.listening')}</span>
                  {relogio(ditado.decorrido)}
                </>
              )}
            </span>
            <button
              type="button"
              className="campo-enviar microfone"
              aria-label={t('chat.compose.cancelDictation')}
              title={t('chat.compose.cancelDictationHint')}
              onClick={ditado.cancela}
            >
              <Icone nome="x" tamanho={16} />
            </button>
            <button
              type="button"
              className="campo-enviar"
              aria-label={t('chat.compose.finishDictation')}
              title={t('chat.compose.finishDictationHint')}
              disabled={ditado.estado === 'terminando'}
              onClick={ditado.termina}
            >
              <Icone nome="ok" tamanho={16} />
            </button>
          </>
        ) : trabalhando && !texto.trim() && !pendentes.length && parar ? (
          <button
            type="button"
            className="campo-enviar parar"
            aria-label={t('chat.compose.stop')}
            title={t('chat.compose.stopWork')}
            onClick={parar}
          >
            <span className="quadrado" />
          </button>
        ) : (
          <>
            {agenda && texto.trim() && !pendentes.length && (
              <button
                type="button"
                className="campo-enviar campo-agendar"
                aria-label={t('chat.compose.sendLater')}
                title={t('chat.compose.sendLater')}
                aria-expanded={agendando}
                disabled={enviando}
                onClick={() => setAgendando((v) => !v)}
              >
                <Icone nome="relogio" tamanho={16} />
              </button>
            )}
            <button
              type="button"
              className="campo-enviar"
              aria-label={t('chat.compose.send')}
              disabled={(!texto.trim() && !prontos.length) || enviando || subindo}
              onClick={manda}
            >
              <Icone nome="enviar" tamanho={16} />
            </button>
          </>
        )}
      </div>
      {agenda && agendando && texto.trim() && (
        <EscolheHorario
          fecha={() => setAgendando(false)}
          escolhe={async (quando) => {
            setErro('')
            setEnviando(true)
            try {
              await agenda(texto.trim(), quando)
              setTexto('')
              setAgendando(false)
            } catch (e) {
              setErro((e as Error).message)
            } finally {
              setEnviando(false)
            }
          }}
        />
      )}
      {erro && <p className="erro-texto pequeno campo-erro">{erro}</p>}
    </div>
  )
}
