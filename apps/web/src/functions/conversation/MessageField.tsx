import { createTyping, sendWithGesture } from '@broto/mascot/comportamento'
import { type Agent, readableSize } from '@broto/types'
import { Fragment, type KeyboardEvent, useRef, useState } from 'react'
import { useAppState } from '../../client/store'
import { listen, useFieldDictation } from '../../common/DictateButton'
import { t, useT } from '../../common/i18n'
import { withoutSound } from '../../common/liveDictation'
import { useTextHeight } from '../../hooks/dom'
import { useEvent } from '../../hooks/event'
import { useTyping, useTypingNotice } from '../../hooks/typing'
import { useWhenChange } from '../../hooks/whenChange'
import { Broto, react, wake } from '../../primitives/Broto'
import { Choice, DateChoice, isoDay } from '../../primitives/Choice'
import { Icon } from '../../primitives/Icon'
import { clock, useRecorder } from '../../primitives/recorder'
import { ATTACHMENT_LIMIT } from './Chat'

interface PendingEntry {
  chave: string
  nome: string
  tamanho: number
  estado: 'subindo' | 'pronto' | 'erro'
  id?: string
  erro?: string
}

const HOURS = Array.from(
  { length: 48 },
  (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`,
)

export function readyTimes(now = new Date()) {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9, 0)
  const second = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + ((8 - now.getDay()) % 7 || 7),
    9,
    0,
  )
  const list = [
    { rotulo: t('chat.compose.in1Hour'), quando: now.getTime() + 3_600_000 },
    { rotulo: t('chat.compose.tomorrow'), quando: tomorrow.getTime() },
  ]
  if (second.getTime() !== tomorrow.getTime())
    list.push({ rotulo: t('chat.compose.monday'), quando: second.getTime() })
  return list
}

function ChooseTime({ escolhe, fecha }: { escolhe: (when: number) => void; fecha: () => void }) {
  const { t } = useT()
  useEvent('documento', 'keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('.fundo-modal, .balao')) return
    e.preventDefault()
    e.stopPropagation()
    fecha()
  })
  const [day, setDay] = useState(isoDay(new Date(Date.now() + 86_400_000)))
  const [hour, setHour] = useState('09:00')
  const [h, m] = hour.split(':').map(Number)
  const [a, month, d] = day.split('-').map(Number)
  const chosen = a && month && d ? new Date(a, month - 1, d, h ?? 9, m ?? 0).getTime() : 0
  return (
    <fieldset className="agenda-envio">
      <legend className="discreto pequeno">{t('chat.compose.sendLaterAs')}</legend>
      {readyTimes().map((x) => (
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
        <DateChoice rotulo={t('chat.compose.day')} valor={day} muda={setDay} limpar={false} tamanho="p" />
        <Choice
          rotulo={t('chat.compose.hour')}
          valor={hour}
          opcoes={HOURS.map((x) => ({ valor: x, rotulo: x }))}
          muda={setHour}
        />
        <button
          type="button"
          className="botao botao-principal botao-p"
          disabled={chosen < Date.now() + 60_000}
          onClick={() => escolhe(chosen)}
        >
          {t('chat.compose.schedule')}
        </button>
      </span>
      <button type="button" className="botao-icone" aria-label={t('chat.compose.close')} onClick={fecha}>
        <Icon nome="x" tamanho={14} />
      </button>
    </fieldset>
  )
}

export function MessageField({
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
    attachments?: string[],
    voice?: { anexo: string; duracaoMs: number; transcricao?: string },
  ) => Promise<void>
  agenda?: ((t: string, when: number) => Promise<void>) | undefined
  anexa?: ((f: File) => Promise<{ id: string }>) | undefined
  agente?: Agent | null | undefined
  placeholder?: string | undefined
  onDigitando?: ((yes: boolean) => void) | undefined
  trabalhando?: boolean | undefined
  parar?: (() => void) | undefined
}) {
  const { t } = useT()
  const agents = useAppState((e) => e.painel?.agentes)
  const habilidades = useAppState((e) => e.painel?.habilidades)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [more, setMore] = useState(false)
  const [scheduling, setScheduling] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)
  const selector = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<PendingEntry[]>([])
  const boot = (fs: File[]) => {
    if (!anexa) return
    for (const f of fs.slice(0, 10)) {
      const chave = `${f.name}-${f.size}-${Math.random()}`
      if (f.size > ATTACHMENT_LIMIT) {
        setPending((p) => [
          ...p,
          { chave, nome: f.name, tamanho: f.size, estado: 'erro', erro: t('chat.compose.tooBig') },
        ])
        continue
      }
      setPending((p) => [...p, { chave, nome: f.name, tamanho: f.size, estado: 'subindo' }])
      anexa(f).then(
        (a) =>
          setPending((p) => p.map((x) => (x.chave === chave ? { ...x, estado: 'pronto', id: a.id } : x))),
        (e) =>
          setPending((p) =>
            p.map((x) => (x.chave === chave ? { ...x, estado: 'erro', erro: (e as Error).message } : x)),
          ),
      )
    }
  }
  const ready = pending.filter((p) => p.estado === 'pronto' && p.id).map((p) => p.id as string)
  const ws = useAppState((e) => e.ws)
  const recorder = useRecorder()
  const dictation = useFieldDictation({ campo: ref, texto: text, muda: setText, aoErro: setError })
  const dita = () => {
    setError('')
    if (ws) void dictation.comeca(ws)
  }
  const recordVoice = async () => {
    setError('')
    if (!ws) return
    await recorder.comeca().catch((e) => setError((e as Error).message))
  }
  const sendVoice = async () => {
    if (!anexa) return
    setError('')
    const g = await recorder.para()
    if (!g) {
      setError(withoutSound())
      return
    }
    if (g.duracaoMs < 700) {
      setError(t('chat.compose.tooShort'))
      return
    }
    setSending(true)
    try {
      const ext = g.audio.type.includes('mp4') ? 'm4a' : g.audio.type.includes('ogg') ? 'ogg' : 'webm'
      const [a, spoken] = await Promise.all([
        anexa(new File([g.audio], `voz.${ext}`, { type: g.audio.type.split(';')[0] })),
        ws ? listen(ws, g.audio, g.duracaoMs).catch(() => '') : '',
      ])
      await envia('', [a.id], {
        anexo: a.id,
        duracaoMs: g.duracaoMs,
        ...(spoken.trim() ? { transcricao: spoken.trim() } : {}),
      })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSending(false)
    }
  }
  const rising = pending.some((p) => p.estado === 'subindo')
  const agentId = agente?.id
  const expression = agente?.expressao
  const sleeping = useRef(false)
  sleeping.current = agente?.estado === 'sleeping'
  const typing = useTyping(
    () =>
      createTyping({
        reage: (r) => {
          if (!agentId) return
          if (sleeping.current) wake(agentId)
          react(agentId, r)
        },
        acorda: () => (agentId !== undefined && sleeping.current ? wake(agentId) : false),
      }),
    [agentId],
  )
  const [dismissed, setDismissed] = useState<string | null>(null)
  const openItem = text !== dismissed
  const mention = text.match(/@([\p{L}\d_-]*)$/u)?.[1]
  const suggestions =
    openItem && mention !== undefined
      ? (agents ?? []).filter((a) => a.nome.toLowerCase().startsWith(mention.toLowerCase())).slice(0, 6)
      : []
  const bar = text.match(/^\/([a-z0-9-]*)$/)?.[1]
  const skills =
    openItem && bar !== undefined
      ? (habilidades ?? [])
          .filter((h) => (!h.agenteId || h.agenteId === agente?.id) && h.nome.startsWith(bar))
          .slice(0, 6)
      : []
  const [sel, setSel] = useState(0)
  const options = suggestions.length ? suggestions.length : skills.length
  useWhenChange([mention, bar], () => setSel(0))

  useTypingNotice(text, onDigitando)

  useTextHeight(ref, text, 240)

  const send = async () => {
    const t = text.trim()
    if ((!t && !ready.length) || sending || rising) return
    setSending(true)
    setError('')
    typing.para()
    try {
      await sendWithGesture(
        t,
        (x) => envia(x, ready),
        (r) => {
          if (agentId) react(agentId, r, { daPessoa: true })
        },
        expression,
      )
      setText('')
      setPending([])
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSending(false)
      ref.current?.focus()
    }
  }
  const choose = (i: number) => {
    const a = suggestions[i]
    const h = skills[i]
    if (a) setText(text.replace(/@[\p{L}\d_-]*$/u, `@${a.nome} `))
    else if (h) setText(`/${h.nome} `)
    ref.current?.focus()
  }
  const key = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (options && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault()
      setSel((s) => (s + (e.key === 'ArrowDown' ? 1 : options - 1)) % options)
      return
    }
    if (e.key === 'Escape' && options) {
      e.preventDefault()
      setDismissed(text)
      return
    }
    if ((e.key === 'Enter' || e.key === 'Tab') && options && !e.shiftKey) {
      e.preventDefault()
      choose(sel)
      return
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      send()
    }
  }
  return (
    <div className="campo-mensagem">
      {(suggestions.length > 0 || skills.length > 0) && (
        <div
          className="sugestoes-campo"
          id="sugestoes-campo"
          role="listbox"
          aria-label={t('chat.compose.suggestions')}
        >
          {suggestions.map((a, i) => (
            <Fragment key={a.id}>
              <button
                type="button"
                id={`sugestao-${i}`}
                role="option"
                aria-selected={sel === i}
                className={sel === i ? 'sel' : ''}
                onClick={() => choose(i)}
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
                id={`sugestao-${suggestions.length + i}`}
                role="option"
                aria-selected={sel === i}
                className={sel === i ? 'sel' : ''}
                onClick={() => choose(i)}
              >
                <span className="habilidade-icone pequeno">
                  <Icon nome="raio" tamanho={13} />
                </span>
                <code>/{h.nome}</code>
                <span className="discreto">{h.titulo}</span>
              </button>
            </Fragment>
          ))}
          <p className="sugestoes-dica" aria-hidden="true">
            <span>↑↓ {t('chat.compose.pick')}</span>
            <span>↵ {suggestions.length ? t('chat.compose.call') : t('chat.compose.use')}</span>
            <span>esc {t('chat.compose.dismiss')}</span>
          </p>
        </div>
      )}
      {pending.length > 0 && (
        <ul className="anexos-pendentes" aria-label={t('chat.compose.attached')}>
          {pending.map((p) => (
            <li key={p.chave} className={`anexo-pendente ${p.estado}`} title={p.erro ?? p.nome}>
              <Icon nome={p.estado === 'erro' ? 'aviso' : 'arquivo'} tamanho={14} />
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
                onClick={() => setPending((x) => x.filter((y) => y.chave !== p.chave))}
              >
                <Icon nome="x" tamanho={12} />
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
          boot([...e.dataTransfer.files])
        }}
      >
        {anexa && (
          <input
            ref={selector}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              boot([...(e.currentTarget.files ?? [])])
              e.currentTarget.value = ''
            }}
          />
        )}
        <div className="menu-ancora">
          <button
            type="button"
            className="campo-mais"
            aria-label={t('chat.compose.add')}
            aria-expanded={more}
            onClick={() => setMore((v) => !v)}
          >
            <Icon nome="mais" tamanho={16} />
          </button>
          {more && (
            <div className="menu menu-cima">
              <button
                type="button"
                onClick={() => {
                  setMore(false)
                  setText((t) => `${t}${t && !t.endsWith(' ') ? ' ' : ''}@`)
                  ref.current?.focus()
                }}
              >
                <Icon nome="bot" tamanho={15} /> {t('chat.compose.callAgent')}{' '}
                <kbd className="menu-kbd">@</kbd>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMore(false)
                  setText('/')
                  ref.current?.focus()
                }}
              >
                <Icon nome="raio" tamanho={15} /> {t('chat.compose.useSkill')}{' '}
                <kbd className="menu-kbd">/</kbd>
              </button>
              {anexa && (
                <button
                  type="button"
                  onClick={() => {
                    setMore(false)
                    selector.current?.click()
                  }}
                >
                  <Icon nome="arquivo" tamanho={15} /> {t('chat.compose.attach')}
                </button>
              )}
              {anexa && !text.trim() && !pending.length && (
                <button
                  type="button"
                  onClick={() => {
                    setMore(false)
                    void recordVoice()
                  }}
                >
                  <Icon nome="mic" tamanho={15} /> {t('chat.compose.voiceMessage')}
                </button>
              )}
            </div>
          )}
        </div>
        {recorder.gravando && (
          <div className="gravando" role="status" aria-live="polite">
            <span className="ponto-gravando" aria-hidden="true" />
            <span>{t('chat.compose.recording', { tempo: clock(recorder.decorrido) })}</span>
            <span className="espaco" />
            <button type="button" className="gravando-cancelar" onClick={recorder.cancela}>
              {t('chat.compose.cancel')}
            </button>
          </div>
        )}
        <textarea
          hidden={recorder.gravando}
          ref={ref}
          rows={1}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            if (e.target.value.trim()) typing.tecla()
            else typing.para()
          }}
          onFocus={() => {
            if (agentId) react(agentId, 'olha-baixo')
          }}
          onKeyDown={key}
          onPaste={(e) => {
            const fs = [...e.clipboardData.files]
            if (anexa && fs.length) {
              e.preventDefault()
              boot(fs)
            }
          }}
          placeholder={
            dictation.ativo
              ? t('chat.compose.speakNow')
              : (placeholder ?? t('chat.compose.messageTo', { para }))
          }
          aria-label={t('chat.compose.messageTo', { para })}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={suggestions.length > 0 || skills.length > 0}
          aria-controls={suggestions.length > 0 || skills.length > 0 ? 'sugestoes-campo' : undefined}
          aria-activedescendant={suggestions.length > 0 || skills.length > 0 ? `sugestao-${sel}` : undefined}
        />
        {!recorder.gravando && !dictation.ativo && ws && (
          <button
            type="button"
            className="campo-enviar microfone"
            aria-label={t('chat.compose.dictate')}
            title={t('chat.compose.dictateHint')}
            disabled={sending}
            onClick={dita}
          >
            <Icon nome="mic" tamanho={16} />
          </button>
        )}
        {recorder.gravando ? (
          <button
            type="button"
            className="campo-enviar"
            aria-label={t('chat.compose.sendAudio')}
            onClick={sendVoice}
          >
            <Icon nome="enviar" tamanho={16} />
          </button>
        ) : dictation.ativo ? (
          <>
            <span className="ditando" role="status" aria-live="polite">
              {dictation.estado === 'terminando' ? (
                <>
                  <span className="girando pequeno" aria-hidden="true" />
                  <span className="so-leitor">{t('chat.compose.finishing')}</span>
                </>
              ) : (
                <>
                  <span className="ponto-gravando" aria-hidden="true" />
                  <span className="so-leitor">{t('chat.compose.listening')}</span>
                  {clock(dictation.decorrido)}
                </>
              )}
            </span>
            <button
              type="button"
              className="campo-enviar microfone"
              aria-label={t('chat.compose.cancelDictation')}
              title={t('chat.compose.cancelDictationHint')}
              onClick={dictation.cancela}
            >
              <Icon nome="x" tamanho={16} />
            </button>
            <button
              type="button"
              className="campo-enviar"
              aria-label={t('chat.compose.finishDictation')}
              title={t('chat.compose.finishDictationHint')}
              disabled={dictation.estado === 'terminando'}
              onClick={dictation.termina}
            >
              <Icon nome="ok" tamanho={16} />
            </button>
          </>
        ) : trabalhando && !text.trim() && !pending.length && parar ? (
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
            {agenda && text.trim() && !pending.length && (
              <button
                type="button"
                className="campo-enviar campo-agendar"
                aria-label={t('chat.compose.sendLater')}
                title={t('chat.compose.sendLater')}
                aria-expanded={scheduling}
                disabled={sending}
                onClick={() => setScheduling((v) => !v)}
              >
                <Icon nome="relogio" tamanho={16} />
              </button>
            )}
            <button
              type="button"
              className="campo-enviar"
              aria-label={t('chat.compose.send')}
              disabled={(!text.trim() && !ready.length) || sending || rising}
              onClick={send}
            >
              <Icon nome="enviar" tamanho={16} />
            </button>
          </>
        )}
      </div>
      {agenda && scheduling && text.trim() && (
        <ChooseTime
          fecha={() => {
            setScheduling(false)
            ref.current?.focus()
          }}
          escolhe={async (when) => {
            setError('')
            setSending(true)
            try {
              await agenda(text.trim(), when)
              setText('')
              setScheduling(false)
            } catch (e) {
              setError((e as Error).message)
            } finally {
              setSending(false)
            }
          }}
        />
      )}
      {error && <p className="erro-texto pequeno campo-erro">{error}</p>}
    </div>
  )
}
