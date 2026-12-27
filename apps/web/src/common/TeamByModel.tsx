import { type ModelMember, TEAM_MODELS, type TeamModel } from '@broto/types'
import { type KeyboardEvent, useId, useRef, useState } from 'react'
import { ApiError, api } from '../client/api'
import { go } from '../client/route'
import { useAppState, useCan } from '../client/store'
import { useLoad } from '../hooks/load'
import { Broto } from '../primitives/Broto'
import { Button, Interruptor } from '../primitives/base'
import { Icon } from '../primitives/Icon'
import { Modal } from '../primitives/Modal'
import { noticesNotify } from '../primitives/Notices'
import { Failure, Skeleton } from '../primitives/States'
import { type Key, useT } from './i18n'
import { enter, hasName, type ModelTeamLine, modelLines, nameError, timeCompleto } from './modelTeam'
import { mergeNames } from './team'

type Id = TeamModel['id']

const TEXTS: Record<Id, { titulo: Key; frase: Key; setor: Key; curto: Key; papeis: Record<string, Key> }> = {
  desenvolvimento: {
    titulo: 'team.template.dev.title',
    frase: 'team.template.dev.text',
    setor: 'team.template.dev.department',
    curto: 'team.template.dev.title',
    papeis: {
      Paula: 'team.template.role.productManager',
      Teo: 'team.template.role.dev',
      Bia: 'team.template.role.qa',
    },
  },
  atendimento: {
    titulo: 'team.template.support.title',
    frase: 'team.template.support.text',
    setor: 'team.template.support.department',
    curto: 'team.template.support.title',
    papeis: { Lia: 'team.template.role.support', Ana: 'team.template.role.research' },
  },
  marketing: {
    titulo: 'team.template.marketing.title',
    frase: 'team.template.marketing.text',
    setor: 'team.template.marketing.department',
    curto: 'team.template.marketing.title',
    papeis: { Max: 'team.template.role.content', Rui: 'team.template.role.campaigns' },
  },
}

export function useCanBuildTeam() {
  const organize = useCan('equipe.organizar')
  const create = useCan('agentes.criar')
  return organize && create
}

export function TeamChips() {
  const { t } = useT()
  const can = useCanBuildTeam()
  const withoutDepartment = useAppState((e) => e.painel?.setores.length === 0)
  const [open, setOpen] = useState<Id | null>(null)
  return (
    <>
      {can && withoutDepartment && (
        <fieldset className="chips-time">
          <legend>{t('team.template.start')}</legend>
          {TEAM_MODELS.map((m) => (
            <Button key={m.id} pequeno onClick={() => setOpen(m.id)}>
              {t(TEXTS[m.id].curto)}
            </Button>
          ))}
        </fieldset>
      )}
      {open && <TeamByModel initial={open} onClose={() => setOpen(null)} />}
    </>
  )
}

export function TeamByModel({ initial, onClose }: { initial?: Id; onClose: () => void }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const [names, setNames] = useState<string[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [chosen, setChosen] = useState<Id | null>(initial ?? null)
  const [revisando, setRevisando] = useState(Boolean(initial))
  const [swap, setSwap] = useState(0)
  const [lines, setLines] = useState<ModelTeamLine[]>(() => {
    const m = TEAM_MODELS.find((x) => x.id === initial)
    return m ? modelLines(m) : []
  })
  const [department, setDepartment] = useState(() => (initial ? t(TEXTS[initial].setor) : ''))
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')
  const departments = useAppState((e) => e.painel?.setores)
  const idNotice = useId()

  useLoad(
    (alive) =>
      api
        .modelosDeTime(ws)
        .then((r) => {
          if (!alive()) return
          setNames(r.names)
          setFailed(false)
        })
        .catch(() => alive() && setFailed(true)),
    [ws, attempt],
  )

  const model = TEAM_MODELS.find((m) => m.id === chosen)
  const texts = model && TEXTS[model.id]
  const step2 = revisando && Boolean(model)
  const marked = names ? lines.filter((l) => enter(l, names)) : []
  const withError = names ? lines.some((_, i) => nameError(lines, i, names)) : true
  const departamento = department.trim()
  const departmentExist = departments?.find((s) => s.nome.toLowerCase() === departamento.toLowerCase())
  const ready = step2 && marked.length > 0 && !withError && departamento.length > 0

  const review = () => {
    if (!model) return
    setLines(modelLines(model))
    setDepartment(t(TEXTS[model.id].setor))
    setRevisando(true)
    setSwap((n) => n + 1)
  }

  const rollback = () => {
    setError('')
    setRevisando(false)
    setSwap((n) => n + 1)
  }

  const create = async () => {
    if (!model || !texts || !ready) return
    setCreating(true)
    setError('')
    try {
      const r = await api.criaTime(ws, model.id, {
        department: departamento,
        members: marked.map((l) => {
          const role = texts.papeis[l.modelo]
          return { template: l.modelo, name: l.nome.trim(), ...(role ? { role: t(role) } : {}) }
        }),
      })
      onClose()
      go(`/w/${ws}/team/departments`)
      noticesNotify(t('team.template.created', { names: mergeNames(r.names) }))
    } catch (e) {
      const reason = e instanceof ApiError ? ` ${e.message}` : ''
      setError(`${t('team.template.createFailed')}${reason}`)
      setCreating(false)
      setAttempt((n) => n + 1)
    }
  }

  return (
    <Modal
      title={step2 ? t('team.template.review.title') : t('team.template.pick.title')}
      text={step2 ? t('team.template.review.text') : t('team.template.pick.text')}
      width="medio"
      preso={creating}
      focusTitle={swap}
      onClose={onClose}
      footer={
        <>
          {error && (
            <p className="time-erro" role="alert">
              {error}
            </p>
          )}
          <span className="espaco" />
          {step2 ? (
            <>
              <Button tipo="fantasma" disabled={creating} onClick={rollback}>
                {t('team.template.back')}
              </Button>
              <Button tipo="principal" disabled={!ready || creating} onClick={create}>
                {creating ? t('team.template.creating') : t('team.template.create', { n: marked.length })}
              </Button>
            </>
          ) : (
            <>
              <Button tipo="fantasma" onClick={onClose}>
                {t('team.template.cancel')}
              </Button>
              <Button tipo="principal" disabled={!model || !names} onClick={review}>
                {t('team.template.continue')}
              </Button>
            </>
          )}
        </>
      }
    >
      {!names && failed ? (
        <Failure
          level="h3"
          title={t('team.template.loadFailed')}
          text=""
          onTry={() => {
            setFailed(false)
            setAttempt((n) => n + 1)
          }}
        />
      ) : !names ? (
        <div aria-busy="true" className="time-modelos">
          {TEAM_MODELS.map((m) => (
            <Skeleton key={m.id} label={t('team.template.loading')} lines={3} />
          ))}
        </div>
      ) : step2 && model && texts ? (
        <>
          <label className="campo">
            <span className="campo-rotulo">{t('team.template.department')}</span>
            <input
              value={department}
              maxLength={40}
              disabled={creating}
              aria-describedby={departmentExist ? idNotice : undefined}
              onChange={(e) => setDepartment(e.target.value)}
            />
          </label>
          {departmentExist && !creating && (
            <p id={idNotice} className="campo-dica">
              {t('team.template.departmentExists', { name: departmentExist.nome })}
            </p>
          )}
          <ul className="time-pessoas">
            {model.membros.map((x, i) => {
              const line = lines[i]
              if (!line) return null
              return (
                <Person
                  key={x.nome}
                  member={x}
                  kind={texts.papeis[x.nome]}
                  line={line}
                  alreadyHas={hasName(names, x.nome)}
                  error={nameError(lines, i, names)}
                  locked={creating}
                  onChange={(fresh) => setLines((ls) => ls.map((l, j) => (j === i ? fresh : l)))}
                />
              )
            })}
          </ul>
        </>
      ) : (
        <Models names={names} chosen={chosen} onChoose={setChosen} />
      )}
    </Modal>
  )
}

function Models({
  names,
  chosen,
  onChoose,
}: {
  names: string[]
  chosen: Id | null
  onChoose: (id: Id) => void
}) {
  const { t } = useT()
  const group = useRef<HTMLDivElement>(null)
  const free = TEAM_MODELS.filter((m) => !timeCompleto(m, names))
  const inOrder = free.some((m) => m.id === chosen) ? chosen : free[0]?.id

  const arrows = (e: KeyboardEvent, id: Id) => {
    const step = ['ArrowDown', 'ArrowRight'].includes(e.key)
      ? 1
      : ['ArrowUp', 'ArrowLeft'].includes(e.key)
        ? -1
        : 0
    if (!step) return
    e.preventDefault()
    const i = free.findIndex((m) => m.id === id)
    const next = free[(i + step + free.length) % free.length]
    if (!next) return
    onChoose(next.id)
    group.current?.querySelector<HTMLElement>(`[data-modelo="${next.id}"]`)?.focus()
  }

  return (
    <div className="time-modelos" role="radiogroup" aria-label={t('team.template.pick.title')} ref={group}>
      {TEAM_MODELS.map((m) => {
        const completo = timeCompleto(m, names)
        const marked = chosen === m.id && !completo
        return (
          <Button
            key={m.id}
            role="radio"
            className="time-modelo"
            data-modelo={m.id}
            aria-checked={marked}
            disabled={completo}
            tabIndex={inOrder === m.id ? 0 : -1}
            onClick={() => onChoose(m.id)}
            onKeyDown={(e) => arrows(e, m.id)}
          >
            <span className="time-modelo-topo">
              <strong>{t(TEXTS[m.id].titulo)}</strong>
              {marked && <Icon name="ok" size={16} />}
            </span>
            <span className="time-modelo-frase">{t(TEXTS[m.id].frase)}</span>
            <span className="time-modelo-gente">
              {m.membros.map((x) => {
                const role = TEXTS[m.id].papeis[x.nome]
                return (
                  <span key={x.nome}>
                    <Broto color={x.cor} size={20} />
                    {x.nome}
                    {role ? ` · ${t(role)}` : ''}
                  </span>
                )
              })}
            </span>
            {completo && <span className="time-modelo-frase">{t('team.template.complete')}</span>}
          </Button>
        )
      })}
    </div>
  )
}

function Person({
  member: x,
  kind,
  line,
  alreadyHas,
  error,
  locked,
  onChange,
}: {
  member: ModelMember
  kind: Key | undefined
  line: ModelTeamLine
  alreadyHas: boolean
  error: ReturnType<typeof nameError>
  locked: boolean
  onChange: (l: ModelTeamLine) => void
}) {
  const { t } = useT()
  const id = useId()
  const enabled = line.ligado && !alreadyHas
  const roleName = kind ? t(kind) : x.funcao
  const access =
    x.acessos?.commands === 'write'
      ? x.acessos.files === 'write'
        ? t('team.template.access.commandsFiles')
        : t('team.template.access.commands')
      : null
  return (
    <li className={`time-pessoa ${enabled ? '' : 'fora'}`}>
      <Broto color={x.cor} size={28} />
      <input
        value={line.nome}
        maxLength={40}
        disabled={!enabled || locked}
        aria-label={t('team.template.nameOf', { role: roleName })}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? id : undefined}
        onChange={(e) => onChange({ ...line, nome: e.target.value })}
      />
      <span className="time-papel">{roleName}</span>
      {access && <span className="etiqueta papel-neutro">{access}</span>}
      <Interruptor
        enabled={enabled}
        disabled={alreadyHas || locked}
        label={t('team.template.include', { name: line.nome || x.nome })}
        onChange={(v) => onChange({ ...line, ligado: v })}
      />
      {alreadyHas && <p className="time-nota campo-dica">{t('team.template.alreadyHere')}</p>}
      {error && (
        <p id={id} className="time-nota erro-texto">
          {t(`team.template.error.${error}`)}
        </p>
      )}
    </li>
  )
}
