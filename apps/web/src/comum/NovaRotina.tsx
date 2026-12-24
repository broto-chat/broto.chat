import { GITHUB_ROUTINE_EVENTS, validRepo } from '@broto/types'
import { explain, validate } from '@broto/types/cron'
import { type FormEvent, useState } from 'react'
import { api } from '../cliente/api'
import { useEstado } from '../cliente/store'
import { Botao, Campo, Etiqueta, Segmentado } from '../primitivas/base'
import { Escolha, HoraEscolha, Numero } from '../primitivas/Escolha'
import { opcoesAgentes } from '../primitivas/opcoes'
import { type Chave, useT } from './i18n'

const DIAS: [number, Chave][] = [
  [1, 'common.routine.mon'],
  [2, 'common.routine.tue'],
  [3, 'common.routine.wed'],
  [4, 'common.routine.thu'],
  [5, 'common.routine.fri'],
  [6, 'common.routine.sat'],
  [0, 'common.routine.sun'],
]

function leCron(c: string): { hora: string; dias: number[] | null; cadaHora: boolean } | null {
  const [mi, h, dm, me, ds] = c.trim().split(/\s+/)
  if (!mi || !h || dm !== '*' || me !== '*' || !ds || !/^\d+$/.test(mi)) return null
  const minuto = mi.padStart(2, '0')
  if (h === '*') return ds === '*' ? { hora: `00:${minuto}`, dias: null, cadaHora: true } : null
  if (!/^\d+$/.test(h)) return null
  const hora = `${h.padStart(2, '0')}:${minuto}`
  if (ds === '*') return { hora, dias: null, cadaHora: false }
  const dias = new Set<number>()
  for (const parte of ds.split(',')) {
    const [a, b] = parte.split('-').map(Number)
    if (a === undefined || Number.isNaN(a)) return null
    for (let d = a; d <= (b ?? a); d++) dias.add(d % 7)
  }
  return { hora, dias: [...dias], cadaHora: false }
}

function escreveCron(hora: string, dias: number[] | null, cadaHora: boolean) {
  const [h, m] = hora.split(':').map(Number)
  if (cadaHora) return `${m ?? 0} * * * *`
  const d = dias && dias.length < 7 ? [...dias].sort((x, y) => x - y).join(',') : '*'
  return `${m ?? 0} ${h ?? 9} * * ${d === '1,2,3,4,5' ? '1-5' : d}`
}

export function EditorHorario({ valor, muda }: { valor: string; muda: (c: string) => void }) {
  const { t } = useT()
  const lido = leCron(valor)
  const [avancado, setAvancado] = useState(!lido)
  const atual = lido ?? { hora: '09:00', dias: [1, 2, 3, 4, 5], cadaHora: false }
  const dias = atual.dias ?? [0, 1, 2, 3, 4, 5, 6]
  let texto = ''
  try {
    texto = validate(valor) === null ? explain(valor) : ''
  } catch {}
  return (
    <div className="editor-horario">
      {!avancado ? (
        <>
          <div className="linha editor-horario-linha">
            <Segmentado
              rotulo={t('common.routine.frequency')}
              valor={atual.cadaHora ? 'hora' : 'dias'}
              opcoes={[
                { valor: 'dias', texto: t('common.routine.onDays') },
                { valor: 'hora', texto: t('common.routine.hourly') },
              ]}
              muda={(v) => muda(escreveCron(atual.hora, atual.dias, v === 'hora'))}
            />
            {!atual.cadaHora && (
              <HoraEscolha
                rotulo={t('common.routine.time')}
                valor={atual.hora}
                muda={(v) => muda(escreveCron(v, atual.dias, false))}
              />
            )}
            {atual.cadaHora && (
              <span className="linha pequeno">
                {t('common.routine.atMinute')}
                <Numero
                  rotulo={t('common.routine.minute')}
                  min={0}
                  max={59}
                  passo={5}
                  valor={Number(atual.hora.split(':')[1])}
                  muda={(n) => muda(escreveCron(`00:${String(n).padStart(2, '0')}`, null, true))}
                />
              </span>
            )}
          </div>
          {!atual.cadaHora && (
            <fieldset className="dias-semana" aria-label={t('common.routine.weekdays')}>
              {DIAS.map(([d, n]) => {
                const on = dias.includes(d)
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    className={`pilula ${on ? 'sel' : ''}`}
                    onClick={() => {
                      const novo = on ? dias.filter((x) => x !== d) : [...dias, d]
                      if (novo.length) muda(escreveCron(atual.hora, novo.length === 7 ? null : novo, false))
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
        <Campo rotulo={t('common.routine.cron')} dica={t('common.routine.cronHint')}>
          <input value={valor} onChange={(e) => muda(e.target.value)} required className="mono" />
        </Campo>
      )}
      <p className="linha discreto pequeno">
        {texto ? t('common.routine.runs', { when: texto }) : t('common.routine.invalid')}
        <span className="espaco" />
        <button
          type="button"
          className="link-botao pequeno"
          onClick={() => {
            if (avancado && !leCron(valor)) muda('0 9 * * 1-5')
            setAvancado((v) => !v)
          }}
        >
          {avancado ? t('common.routine.pickWeek') : t('common.routine.advanced')}
        </button>
      </p>
    </div>
  )
}

export function NovaRotina({
  agenteId,
  inicial,
  fecha,
}: {
  agenteId?: string
  inicial?: { nome?: string; quando?: string; instrucao?: string } | undefined
  fecha: () => void
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const [agente, setAgente] = useState(agenteId ?? agentes[0]?.id ?? '')
  const [nome, setNome] = useState(inicial?.nome ?? '')
  const [quando, setQuando] = useState(inicial?.quando ?? '0 9 * * 1-5')
  const [gatilho, setGatilho] = useState<'schedule' | 'webhook' | 'github'>('schedule')
  const [evento, setEvento] = useState<string>(GITHUB_ROUTINE_EVENTS[0].id)
  const [repo, setRepo] = useState('')
  const [instrucao, setInstrucao] = useState(inicial?.instrucao ?? '')
  const [erro, setErro] = useState('')
  const [erroRepo, setErroRepo] = useState('')
  const [url, setUrl] = useState<string | null>(null)
  const cria = async (e: FormEvent) => {
    e.preventDefault()
    setErro('')
    if (gatilho === 'github') {
      const r = repo.trim()
      if (!r) return setErroRepo(t('common.routine.repoMissing'))
      if (!validRepo(r.replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '')))
        return setErroRepo(t('common.routine.repoFormat'))
    }
    try {
      const criada = await api.criaRotina(ws, {
        agenteId: agente,
        nome,
        gatilho,
        instrucao,
        ...(gatilho === 'schedule' ? { quando } : {}),
        ...(gatilho === 'github' ? { evento, repo } : {}),
      })
      if (criada.url) setUrl(criada.url)
      else fecha()
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  if (url) return <UrlUmaVez url={url} fecha={fecha} />
  return (
    <form className="nova-rotina" onSubmit={cria}>
      <div className="grade-2">
        <Campo rotulo={t('common.routine.name')}>
          <input
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            required
            placeholder={t('common.routine.namePlaceholder')}
          />
        </Campo>
        {!agenteId && (
          <Campo rotulo={t('common.routine.agent')}>
            <Escolha
              rotulo={t('common.routine.agent')}
              cheia
              valor={agente}
              opcoes={opcoesAgentes(agentes)}
              muda={setAgente}
            />
          </Campo>
        )}
      </div>
      <div>
        <p className="campo-rotulo">{t('common.routine.whenRuns')}</p>
        <Segmentado
          rotulo={t('common.routine.whenRuns')}
          valor={gatilho}
          opcoes={[
            { valor: 'schedule', texto: t('common.routine.atTime') },
            { valor: 'webhook', texto: t('common.routine.onCall') },
            { valor: 'github', texto: t('common.routine.onGithub') },
          ]}
          muda={setGatilho}
        />
      </div>
      {gatilho === 'schedule' ? (
        <EditorHorario valor={quando} muda={setQuando} />
      ) : gatilho === 'github' ? (
        <>
          <div className="grade-2">
            <Campo rotulo={t('common.routine.whatHappens')}>
              <Escolha
                rotulo={t('common.routine.whatHappens')}
                cheia
                valor={evento}
                opcoes={GITHUB_ROUTINE_EVENTS.map((e) => ({ valor: e.id as string, rotulo: e.nome }))}
                muda={setEvento}
              />
            </Campo>
            <Campo rotulo={t('common.routine.repo')}>
              <input
                value={repo}
                onChange={(e) => {
                  setRepo(e.target.value)
                  setErroRepo('')
                }}
                aria-invalid={erroRepo ? true : undefined}
                aria-describedby={erroRepo ? 'erro-repo-rotina' : undefined}
                placeholder={t('common.routine.repoPlaceholder')}
              />
              {erroRepo && (
                <span id="erro-repo-rotina" role="alert" className="erro-texto">
                  {erroRepo}
                </span>
              )}
            </Campo>
          </div>
          <p className="discreto pequeno">{t('common.routine.githubNote')}</p>
        </>
      ) : (
        <p className="discreto pequeno">{t('common.routine.webhookNote')}</p>
      )}
      <Campo rotulo={t('common.routine.whatToDo')}>
        <textarea
          value={instrucao}
          onChange={(e) => setInstrucao(e.target.value)}
          required
          rows={3}
          placeholder={t('common.routine.instructionPlaceholder')}
        />
      </Campo>
      {erro && <p className="erro-texto">{erro}</p>}
      <div className="linha">
        <span className="espaco" />
        <Botao tipo="fantasma" onClick={fecha}>
          {t('shell.pair.cancel')}
        </Botao>
        <Botao tipo="principal" type="submit" icone="ok">
          {t('common.routine.create')}
        </Botao>
      </div>
    </form>
  )
}

function CopiaUrl({ url, aoCopiar }: { url: string; aoCopiar?: () => void }) {
  const { t } = useT()
  const [copiado, setCopiado] = useState(false)
  return (
    <Botao
      pequeno
      icone={copiado ? 'ok' : 'copiar'}
      onClick={() =>
        navigator.clipboard
          ?.writeText(url)
          .then(() => {
            setCopiado(true)
            aoCopiar?.()
            setTimeout(() => setCopiado(false), 1500)
          })
          .catch(() => {})
      }
    >
      {copiado ? t('common.routine.copied') : t('common.routine.copyUrl')}
    </Botao>
  )
}

export function UrlUmaVez({ url, fecha, aviso }: { url: string; fecha: () => void; aviso?: string }) {
  const { t } = useT()
  const [copiou, setCopiou] = useState(false)
  const [duvida, setDuvida] = useState(false)
  return (
    <div className="url-uma-vez" role="status">
      <div className="linha">
        <p className="campo-rotulo">{t('common.routine.copyNow')}</p>
        <Etiqueta papel="atencao" icone="aviso">
          {t('common.routine.onlyNow')}
        </Etiqueta>
      </div>
      <code className="url-completa">{url}</code>
      {aviso && <p className="discreto pequeno">{aviso}</p>}
      <p className="discreto pequeno">{t('common.routine.notAgain')}</p>
      {duvida && !copiou && <p className="discreto pequeno">{t('common.routine.notCopied')}</p>}
      <div className="linha">
        <CopiaUrl url={url} aoCopiar={() => setCopiou(true)} />
        <span className="espaco" />
        <Botao
          tipo="principal"
          icone="ok"
          onClick={() => {
            if (!copiou && !duvida) setDuvida(true)
            else fecha()
          }}
        >
          {t('common.routine.copiedIt')}
        </Botao>
      </div>
    </div>
  )
}
