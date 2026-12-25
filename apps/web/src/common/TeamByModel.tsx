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
      {open && <TeamByModel inicial={open} fecha={() => setOpen(null)} />}
    </>
  )
}

export function TeamByModel({ inicial, fecha }: { inicial?: Id; fecha: () => void }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const [names, setNames] = useState<string[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [chosen, setChosen] = useState<Id | null>(inicial ?? null)
  const [revisando, setRevisando] = useState(Boolean(inicial))
  const [swap, setSwap] = useState(0)
  const [lines, setLines] = useState<ModelTeamLine[]>(() => {
    const m = TEAM_MODELS.find((x) => x.id === inicial)
    return m ? modelLines(m) : []
  })
  const [department, setDepartment] = useState(() => (inicial ? t(TEXTS[inicial].setor) : ''))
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
      fecha()
      go(`/w/${ws}/equipe/setores`)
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
      titulo={step2 ? t('team.template.review.title') : t('team.template.pick.title')}
      texto={step2 ? t('team.template.review.text') : t('team.template.pick.text')}
      largura="medio"
      preso={creating}
      focaTitulo={swap}
      fecha={fecha}
      rodape={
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
              <Button tipo="fantasma" onClick={fecha}>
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
          nivel="h3"
          titulo={t('team.template.loadFailed')}
          texto=""
          aoTentar={() => {
            setFailed(false)
            setAttempt((n) => n + 1)
          }}
        />
      ) : !names ? (
        <div aria-busy="true" className="time-modelos">
          {TEAM_MODELS.map((m) => (
            <Skeleton key={m.id} rotulo={t('team.template.loading')} linhas={3} />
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
                  membro={x}
                  papel={texts.papeis[x.nome]}
                  linha={line}
                  jaTem={hasName(names, x.nome)}
                  erro={nameError(lines, i, names)}
                  travado={creating}
                  muda={(fresh) => setLines((ls) => ls.map((l, j) => (j === i ? fresh : l)))}
                />
              )
            })}
          </ul>
        </>
      ) : (
        <Models nomes={names} escolhido={chosen} escolhe={setChosen} />
      )}
    </Modal>
  )
}

function Models({
  nomes,
  escolhido,
  escolhe,
}: {
  nomes: string[]
  escolhido: Id | null
  escolhe: (id: Id) => void
}) {
  const { t } = useT()
  const group = useRef<HTMLDivElement>(null)
  const free = TEAM_MODELS.filter((m) => !timeCompleto(m, nomes))
  const inOrder = free.some((m) => m.id === escolhido) ? escolhido : free[0]?.id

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
    escolhe(next.id)
    group.current?.querySelector<HTMLElement>(`[data-modelo="${next.id}"]`)?.focus()
  }

  return (
    <div className="time-modelos" role="radiogroup" aria-label={t('team.template.pick.title')} ref={group}>
      {TEAM_MODELS.map((m) => {
        const completo = timeCompleto(m, nomes)
        const marked = escolhido === m.id && !completo
        return (
          <Button
            key={m.id}
            role="radio"
            className="time-modelo"
            data-modelo={m.id}
            aria-checked={marked}
            disabled={completo}
            tabIndex={inOrder === m.id ? 0 : -1}
            onClick={() => escolhe(m.id)}
            onKeyDown={(e) => arrows(e, m.id)}
          >
            <span className="time-modelo-topo">
              <strong>{t(TEXTS[m.id].titulo)}</strong>
              {marked && <Icon nome="ok" tamanho={16} />}
            </span>
            <span className="time-modelo-frase">{t(TEXTS[m.id].frase)}</span>
            <span className="time-modelo-gente">
              {m.membros.map((x) => {
                const role = TEXTS[m.id].papeis[x.nome]
                return (
                  <span key={x.nome}>
                    <Broto cor={x.cor} tamanho={20} />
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
  membro: x,
  papel,
  linha,
  jaTem,
  erro,
  travado,
  muda,
}: {
  membro: ModelMember
  papel: Key | undefined
  linha: ModelTeamLine
  jaTem: boolean
  erro: ReturnType<typeof nameError>
  travado: boolean
  muda: (l: ModelTeamLine) => void
}) {
  const { t } = useT()
  const id = useId()
  const enabled = linha.ligado && !jaTem
  const roleName = papel ? t(papel) : x.funcao
  const access =
    x.acessos?.comandos === 'escrever'
      ? x.acessos.arquivos === 'escrever'
        ? t('team.template.access.commandsFiles')
        : t('team.template.access.commands')
      : null
  return (
    <li className={`time-pessoa ${enabled ? '' : 'fora'}`}>
      <Broto cor={x.cor} tamanho={28} />
      <input
        value={linha.nome}
        maxLength={40}
        disabled={!enabled || travado}
        aria-label={t('team.template.nameOf', { role: roleName })}
        aria-invalid={Boolean(erro)}
        aria-describedby={erro ? id : undefined}
        onChange={(e) => muda({ ...linha, nome: e.target.value })}
      />
      <span className="time-papel">{roleName}</span>
      {access && <span className="etiqueta papel-neutro">{access}</span>}
      <Interruptor
        ligado={enabled}
        desligado={jaTem || travado}
        rotulo={t('team.template.include', { name: linha.nome || x.nome })}
        muda={(v) => muda({ ...linha, ligado: v })}
      />
      {jaTem && <p className="time-nota campo-dica">{t('team.template.alreadyHere')}</p>}
      {erro && (
        <p id={id} className="time-nota erro-texto">
          {t(`team.template.error.${erro}`)}
        </p>
      )}
    </li>
  )
}
