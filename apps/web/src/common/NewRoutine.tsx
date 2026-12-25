import { GITHUB_ROUTINE_EVENTS, validRepo } from '@broto/types'
import { explain, validate } from '@broto/types/cron'
import { type FormEvent, useState } from 'react'
import { api } from '../client/api'
import { useAppState } from '../client/store'
import { Button, Field, Label, Segmented } from '../primitives/base'
import { Choice, HourChoice, NumberChoice } from '../primitives/Choice'
import { agentOptions } from '../primitives/options'
import { type Key, useT } from './i18n'

const DAYS: [number, Key][] = [
  [1, 'common.routine.mon'],
  [2, 'common.routine.tue'],
  [3, 'common.routine.wed'],
  [4, 'common.routine.thu'],
  [5, 'common.routine.fri'],
  [6, 'common.routine.sat'],
  [0, 'common.routine.sun'],
]

function readCron(c: string): { hora: string; dias: number[] | null; cadaHora: boolean } | null {
  const [mi, h, dm, me, ds] = c.trim().split(/\s+/)
  if (!mi || !h || dm !== '*' || me !== '*' || !ds || !/^\d+$/.test(mi)) return null
  const minute = mi.padStart(2, '0')
  if (h === '*') return ds === '*' ? { hora: `00:${minute}`, dias: null, cadaHora: true } : null
  if (!/^\d+$/.test(h)) return null
  const hour = `${h.padStart(2, '0')}:${minute}`
  if (ds === '*') return { hora: hour, dias: null, cadaHora: false }
  const days = new Set<number>()
  for (const part of ds.split(',')) {
    const [a, b] = part.split('-').map(Number)
    if (a === undefined || Number.isNaN(a)) return null
    for (let d = a; d <= (b ?? a); d++) days.add(d % 7)
  }
  return { hora: hour, dias: [...days], cadaHora: false }
}

function writeCron(hour: string, days: number[] | null, everyHour: boolean) {
  const [h, m] = hour.split(':').map(Number)
  if (everyHour) return `${m ?? 0} * * * *`
  const d = days && days.length < 7 ? [...days].sort((x, y) => x - y).join(',') : '*'
  return `${m ?? 0} ${h ?? 9} * * ${d === '1,2,3,4,5' ? '1-5' : d}`
}

export function ScheduleEditor({ valor, muda }: { valor: string; muda: (c: string) => void }) {
  const { t } = useT()
  const read = readCron(valor)
  const [advanced, setAdvanced] = useState(!read)
  const current = read ?? { hora: '09:00', dias: [1, 2, 3, 4, 5], cadaHora: false }
  const days = current.dias ?? [0, 1, 2, 3, 4, 5, 6]
  let text = ''
  try {
    text = validate(valor) === null ? explain(valor) : ''
  } catch {}
  return (
    <div className="editor-horario">
      {!advanced ? (
        <>
          <div className="linha editor-horario-linha">
            <Segmented
              rotulo={t('common.routine.frequency')}
              valor={current.cadaHora ? 'hora' : 'dias'}
              opcoes={[
                { valor: 'dias', texto: t('common.routine.onDays') },
                { valor: 'hora', texto: t('common.routine.hourly') },
              ]}
              muda={(v) => muda(writeCron(current.hora, current.dias, v === 'hora'))}
            />
            {!current.cadaHora && (
              <HourChoice
                rotulo={t('common.routine.time')}
                valor={current.hora}
                muda={(v) => muda(writeCron(v, current.dias, false))}
              />
            )}
            {current.cadaHora && (
              <span className="linha pequeno">
                {t('common.routine.atMinute')}
                <NumberChoice
                  rotulo={t('common.routine.minute')}
                  min={0}
                  max={59}
                  passo={5}
                  valor={Number(current.hora.split(':')[1])}
                  muda={(n) => muda(writeCron(`00:${String(n).padStart(2, '0')}`, null, true))}
                />
              </span>
            )}
          </div>
          {!current.cadaHora && (
            <fieldset className="dias-semana" aria-label={t('common.routine.weekdays')}>
              {DAYS.map(([d, n]) => {
                const on = days.includes(d)
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    className={`pilula ${on ? 'sel' : ''}`}
                    onClick={() => {
                      const fresh = on ? days.filter((x) => x !== d) : [...days, d]
                      if (fresh.length)
                        muda(writeCron(current.hora, fresh.length === 7 ? null : fresh, false))
                    }}
                  >
                    {t(n)}
                  </button>
                )
              })}
            </fieldset>
          )}
        </>
      ) : (
        <Field rotulo={t('common.routine.cron')} dica={t('common.routine.cronHint')}>
          <input value={valor} onChange={(e) => muda(e.target.value)} required className="mono" />
        </Field>
      )}
      <p className="linha discreto pequeno">
        {text ? t('common.routine.runs', { when: text }) : t('common.routine.invalid')}
        <span className="espaco" />
        <button
          type="button"
          className="link-botao pequeno"
          onClick={() => {
            if (advanced && !readCron(valor)) muda('0 9 * * 1-5')
            setAdvanced((v) => !v)
          }}
        >
          {advanced ? t('common.routine.pickWeek') : t('common.routine.advanced')}
        </button>
      </p>
    </div>
  )
}

export function NewRoutine({
  agenteId,
  inicial,
  fecha,
}: {
  agenteId?: string
  inicial?: { nome?: string; quando?: string; instrucao?: string } | undefined
  fecha: () => void
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  const [agent, setAgent] = useState(agenteId ?? agents[0]?.id ?? '')
  const [nome, setName] = useState(inicial?.nome ?? '')
  const [when, setWhen] = useState(inicial?.quando ?? '0 9 * * 1-5')
  const [trigger, setTrigger] = useState<'schedule' | 'webhook' | 'github'>('schedule')
  const [event, setEvent] = useState<string>(GITHUB_ROUTINE_EVENTS[0].id)
  const [repo, setRepo] = useState('')
  const [instruction, setInstruction] = useState(inicial?.instrucao ?? '')
  const [error, setError] = useState('')
  const [repoError, setRepoError] = useState('')
  const [url, setUrl] = useState<string | null>(null)
  const create = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (trigger === 'github') {
      const r = repo.trim()
      if (!r) return setRepoError(t('common.routine.repoMissing'))
      if (!validRepo(r.replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '')))
        return setRepoError(t('common.routine.repoFormat'))
    }
    try {
      const created = await api.criaRotina(ws, {
        agenteId: agent,
        nome,
        gatilho: trigger,
        instrucao: instruction,
        ...(trigger === 'schedule' ? { quando: when } : {}),
        ...(trigger === 'github' ? { evento: event, repo } : {}),
      })
      if (created.url) setUrl(created.url)
      else fecha()
    } catch (x) {
      setError((x as Error).message)
    }
  }
  if (url) return <OneTimeUrl url={url} fecha={fecha} />
  return (
    <form className="nova-rotina" onSubmit={create}>
      <div className="grade-2">
        <Field rotulo={t('common.routine.name')}>
          <input
            value={nome}
            onChange={(e) => setName(e.target.value)}
            required
            placeholder={t('common.routine.namePlaceholder')}
          />
        </Field>
        {!agenteId && (
          <Field rotulo={t('common.routine.agent')}>
            <Choice
              rotulo={t('common.routine.agent')}
              cheia
              valor={agent}
              opcoes={agentOptions(agents)}
              muda={setAgent}
            />
          </Field>
        )}
      </div>
      <div>
        <p className="campo-rotulo">{t('common.routine.whenRuns')}</p>
        <Segmented
          rotulo={t('common.routine.whenRuns')}
          valor={trigger}
          opcoes={[
            { valor: 'schedule', texto: t('common.routine.atTime') },
            { valor: 'webhook', texto: t('common.routine.onCall') },
            { valor: 'github', texto: t('common.routine.onGithub') },
          ]}
          muda={setTrigger}
        />
      </div>
      {trigger === 'schedule' ? (
        <ScheduleEditor valor={when} muda={setWhen} />
      ) : trigger === 'github' ? (
        <>
          <div className="grade-2">
            <Field rotulo={t('common.routine.whatHappens')}>
              <Choice
                rotulo={t('common.routine.whatHappens')}
                cheia
                valor={event}
                opcoes={GITHUB_ROUTINE_EVENTS.map((e) => ({ valor: e.id as string, rotulo: e.nome }))}
                muda={setEvent}
              />
            </Field>
            <Field rotulo={t('common.routine.repo')}>
              <input
                value={repo}
                onChange={(e) => {
                  setRepo(e.target.value)
                  setRepoError('')
                }}
                aria-invalid={repoError ? true : undefined}
                aria-describedby={repoError ? 'erro-repo-rotina' : undefined}
                placeholder={t('common.routine.repoPlaceholder')}
              />
              {repoError && (
                <span id="erro-repo-rotina" role="alert" className="erro-texto">
                  {repoError}
                </span>
              )}
            </Field>
          </div>
          <p className="discreto pequeno">{t('common.routine.githubNote')}</p>
        </>
      ) : (
        <p className="discreto pequeno">{t('common.routine.webhookNote')}</p>
      )}
      {trigger !== 'schedule' && <p className="discreto pequeno">{t('common.routine.outsideNote')}</p>}
      <Field rotulo={t('common.routine.whatToDo')}>
        <textarea
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          required
          rows={3}
          placeholder={t('common.routine.instructionPlaceholder')}
        />
      </Field>
      {error && <p className="erro-texto">{error}</p>}
      <div className="linha">
        <span className="espaco" />
        <Button tipo="fantasma" onClick={fecha}>
          {t('shell.pair.cancel')}
        </Button>
        <Button tipo="principal" type="submit" icone="ok">
          {t('common.routine.create')}
        </Button>
      </div>
    </form>
  )
}

function CopyUrl({ url, aoCopiar }: { url: string; aoCopiar?: () => void }) {
  const { t } = useT()
  const [copied, setCopied] = useState(false)
  return (
    <Button
      pequeno
      icone={copied ? 'ok' : 'copiar'}
      onClick={() =>
        navigator.clipboard
          ?.writeText(url)
          .then(() => {
            setCopied(true)
            aoCopiar?.()
            setTimeout(() => setCopied(false), 1500)
          })
          .catch(() => {})
      }
    >
      {copied ? t('common.routine.copied') : t('common.routine.copyUrl')}
    </Button>
  )
}

export function OneTimeUrl({ url, fecha, aviso }: { url: string; fecha: () => void; aviso?: string }) {
  const { t } = useT()
  const [copied, setCopied] = useState(false)
  const [question, setQuestion] = useState(false)
  return (
    <div className="url-uma-vez" role="status">
      <div className="linha">
        <p className="campo-rotulo">{t('common.routine.copyNow')}</p>
        <Label papel="atencao" icone="aviso">
          {t('common.routine.onlyNow')}
        </Label>
      </div>
      <code className="url-completa">{url}</code>
      {aviso && <p className="discreto pequeno">{aviso}</p>}
      <p className="discreto pequeno">{t('common.routine.notAgain')}</p>
      {question && !copied && <p className="discreto pequeno">{t('common.routine.notCopied')}</p>}
      <div className="linha">
        <CopyUrl url={url} aoCopiar={() => setCopied(true)} />
        <span className="espaco" />
        <Button
          tipo="principal"
          icone="ok"
          onClick={() => {
            if (!copied && !question) setQuestion(true)
            else fecha()
          }}
        >
          {t('common.routine.copiedIt')}
        </Button>
      </div>
    </div>
  )
}
