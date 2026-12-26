import { type Agent, createCycle, type WhoSpeaks } from '@broto/types'
import { useState } from 'react'
import { api } from '../client/api'
import { useAppState } from '../client/store'
import { Choice } from '../primitives/Choice'
import { Icon } from '../primitives/Icon'
import { Modal } from '../primitives/Modal'
import { noticesNotify, notifyError } from '../primitives/Notices'
import {
  AvatarPerson,
  departmentOptions,
  miniAgentOptions,
  peopleOptions,
  ROLE_NAME,
} from '../primitives/People'
import { useT } from './i18n'
import { manage, personName } from './team'

type Field = 'responsavelId' | 'setorId' | 'respondeA' | 'quemFala'

export function WithWho({ agente: a, compacto = false }: { agente: Agent; compacto?: boolean }) {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const ws = useAppState((e) => e.ws) as string
  const eu = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  const [speechWho, setSpeechWho] = useState(false)
  if (!panel) return null
  const can = manage(panel, eu, a)
  const department = panel.setores.find((s) => s.id === a.setorId)

  const change = async <K extends Field>(field: K, value: Agent[K], text: string) => {
    const before = a[field]
    try {
      await api.mudaAgente(ws, a.id, { [field]: value })
      noticesNotify(text, { desfazer: () => api.mudaAgente(ws, a.id, { [field]: before }).then(() => {}) })
    } catch (e) {
      notifyError(e)
    }
  }

  const speech = a.quemFala
  const speechText = speech.todos
    ? t('common.whoTalks.wholeTeam')
    : !speech.cargos.length && !speech.pessoas.length
      ? t('common.whoTalks.onlyOwner')
      : [
          ...speech.cargos.map((c) =>
            c in ROLE_NAME
              ? t('common.whoTalks.plural', { role: ROLE_NAME[c as keyof typeof ROLE_NAME] })
              : (panel.cargosTime.find((x) => x.id === c)?.nome ?? '?'),
          ),
          ...speech.pessoas.map((p) => personName(panel, p, eu) ?? '?'),
        ].join(', ')

  const other = panel.agentes.filter((x) => x.id !== a.id && !createCycle(a.id, x.id, panel.agentes))

  return (
    <div className={`com-quem ${compacto ? 'compacto' : ''}`}>
      <div className="com-quem-linha">
        <span className="com-quem-rotulo">
          <Icon nome="usuario" tamanho={14} /> {t('common.whoTalks.owner')}
        </span>
        {can ? (
          <Choice
            rotulo={t('common.whoTalks.owner')}
            tamanho="p"
            variante="fantasma"
            valor={a.responsavelId ?? ''}
            muda={(v) => {
              const n = panel.membros.find((m) => m.id === v)
              change(
                'responsavelId',
                v || null,
                n
                  ? t('common.whoTalks.nowOwns', {
                      who: n.id === eu ? t('common.whoTalks.you') : n.nome,
                      name: a.nome,
                    })
                  : t('common.whoTalks.adminsOwn', { name: a.nome }),
              )
            }}
            opcoes={peopleOptions(panel.membros, eu, [
              { valor: '', rotulo: t('common.whoTalks.admins'), sub: t('common.whoTalks.nobody') },
            ])}
          />
        ) : (
          <span className="com-quem-valor">
            {a.responsavelId ? (
              <AvatarPerson nome={personName(panel, a.responsavelId) ?? '?'} tamanho={18} />
            ) : null}
            {personName(panel, a.responsavelId, eu) ?? t('common.whoTalks.admins')}
          </span>
        )}
      </div>
      <p className="com-quem-dica discreto pequeno">{t('common.whoTalks.ownerHint')}</p>

      <div className="com-quem-linha">
        <span className="com-quem-rotulo">
          <Icon nome="pilha" tamanho={14} /> {t('common.whoTalks.sector')}
        </span>
        {can ? (
          <Choice
            rotulo={t('common.whoTalks.sector')}
            tamanho="p"
            variante="fantasma"
            valor={a.setorId ?? ''}
            muda={(v) => {
              const s = panel.setores.find((x) => x.id === v)
              change(
                'setorId',
                v || null,
                s
                  ? t('common.whoTalks.movedTo', { name: a.nome, sector: s.nome })
                  : t('common.whoTalks.noSectorNow', { name: a.nome }),
              )
            }}
            opcoes={departmentOptions(panel.setores, [{ valor: '', rotulo: t('common.whoTalks.noSector') }])}
          />
        ) : (
          <span className="com-quem-valor">{department?.nome ?? t('common.whoTalks.noSector')}</span>
        )}
      </div>

      <div className="com-quem-linha">
        <span className="com-quem-rotulo">
          <Icon nome="grade" tamanho={14} /> {t('common.whoTalks.reportsTo')}
        </span>
        {can ? (
          <Choice
            rotulo={t('common.whoTalks.reportsTo')}
            tamanho="p"
            variante="fantasma"
            valor={a.respondeA ?? ''}
            muda={(v) => {
              const x = panel.agentes.find((y) => y.id === v)
              change(
                'respondeA',
                v || null,
                x
                  ? t('common.whoTalks.nowReports', { name: a.nome, to: x.nome })
                  : t('common.whoTalks.reportsToNone', { name: a.nome }),
              )
            }}
            opcoes={miniAgentOptions(other, [{ valor: '', rotulo: t('common.whoTalks.noOne') }])}
          />
        ) : (
          <span className="com-quem-valor">
            {panel.agentes.find((x) => x.id === a.respondeA)?.nome ?? t('common.whoTalks.noOne')}
          </span>
        )}
      </div>
      <p className="com-quem-dica discreto pequeno">{t('common.whoTalks.reportsHint', { name: a.nome })}</p>

      <div className="com-quem-linha">
        <span className="com-quem-rotulo">
          <Icon nome="conversa" tamanho={14} /> {t('common.whoTalks.title')}
        </span>
        {can ? (
          <button type="button" className="link-botao com-quem-botao" onClick={() => setSpeechWho(true)}>
            {speechText} <Icon nome="direita" tamanho={13} />
          </button>
        ) : (
          <span className="com-quem-valor">{speechText}</span>
        )}
      </div>
      {speechWho && (
        <WhoCanSpeak
          agente={a}
          fecha={() => setSpeechWho(false)}
          salva={(q) => change('quemFala', q, t('common.whoTalks.changed', { name: a.nome }))}
        />
      )}
    </div>
  )
}

function WhoCanSpeak({
  agente: a,
  fecha,
  salva,
}: {
  agente: Agent
  fecha: () => void
  salva: (q: WhoSpeaks) => void
}) {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const eu = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  const [mode, setMode] = useState<'todos' | 'dono' | 'escolher'>(
    a.quemFala.todos ? 'todos' : a.quemFala.cargos.length || a.quemFala.pessoas.length ? 'escolher' : 'dono',
  )
  const [roles, setRoles] = useState(new Set(a.quemFala.cargos))
  const [people, setPeople] = useState(new Set(a.quemFala.pessoas))
  if (!panel) return null
  const toggle = (s: Set<string>, set: (s: Set<string>) => void, id: string) => {
    const n = new Set(s)
    if (n.has(id)) n.delete(id)
    else n.add(id)
    set(n)
  }
  const optionRoles = [
    { id: 'member', nome: t('common.whoTalks.members'), sub: t('common.whoTalks.allMembers') },
    ...panel.cargosTime.map((c) => ({
      id: c.id,
      nome: c.nome,
      sub: c.descricao || t('common.whoTalks.teamRole'),
    })),
  ]
  return (
    <Modal
      titulo={t('common.whoTalks.modalTitle', { name: a.nome })}
      texto={t('common.whoTalks.modalText')}
      fecha={fecha}
      rodape={
        <>
          <span className="espaco" />
          <button type="button" className="botao botao-fantasma" onClick={fecha}>
            {t('shell.pair.cancel')}
          </button>
          <button
            type="button"
            className="botao botao-principal"
            onClick={() => {
              salva(
                mode === 'todos'
                  ? { todos: true, cargos: [], pessoas: [] }
                  : mode === 'dono'
                    ? { todos: false, cargos: [], pessoas: [] }
                    : { todos: false, cargos: [...roles], pessoas: [...people] },
              )
              fecha()
            }}
          >
            {t('meetings.page.save')}
          </button>
        </>
      }
    >
      <div className="opcoes-radio" role="radiogroup" aria-label={t('common.whoTalks.title')}>
        {(
          [
            ['todos', t('common.whoTalks.wholeTeam'), t('common.whoTalks.anyone')],
            [
              'dono',
              t('common.whoTalks.onlyOwner'),
              t('common.whoTalks.ownerAndAdmins', {
                who: personName(panel, a.responsavelId, eu) ?? t('common.whoTalks.admins'),
              }),
            ],
            ['escolher', t('common.whoTalks.pick'), t('common.whoTalks.besidesOwner')],
          ] as const
        ).map(([v, title, s]) => (
          <label key={v} className={`opcao-radio ${mode === v ? 'sel' : ''}`}>
            <input type="radio" name="quem-fala" checked={mode === v} onChange={() => setMode(v)} />
            <span>
              <strong>{title}</strong>
              <span className="discreto pequeno">{s}</span>
            </span>
          </label>
        ))}
      </div>
      {mode === 'escolher' && (
        <div className="quem-fala-escolhe">
          <p className="campo-rotulo">{t('common.whoTalks.roles')}</p>
          <div className="lista-marcavel">
            {optionRoles.map((c) => (
              <label key={c.id} className="linha-marcavel">
                <input
                  type="checkbox"
                  className="caixinha"
                  checked={roles.has(c.id)}
                  onChange={() => toggle(roles, setRoles, c.id)}
                />
                <span className="linha-marcavel-textos">
                  <strong>{c.nome}</strong>
                  <span className="discreto pequeno">{c.sub}</span>
                </span>
              </label>
            ))}
          </div>
          <p className="campo-rotulo">{t('common.whoTalks.people')}</p>
          <div className="lista-marcavel">
            {panel.membros
              .filter((m) => m.cargo === 'member' && m.id !== a.responsavelId)
              .map((m) => (
                <label key={m.id} className="linha-marcavel">
                  <input
                    type="checkbox"
                    className="caixinha"
                    checked={people.has(m.id)}
                    onChange={() => toggle(people, setPeople, m.id)}
                  />
                  <AvatarPerson nome={m.nome} tamanho={22} />
                  <span className="linha-marcavel-textos">
                    <strong>{m.nome}</strong>
                    <span className="discreto pequeno">{m.email}</span>
                  </span>
                </label>
              ))}
            {!panel.membros.some((m) => m.cargo === 'member' && m.id !== a.responsavelId) && (
              <p className="discreto pequeno">{t('common.whoTalks.noOthers')}</p>
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}
