import { type Agent, createCycle, type WhoSpeaks } from '@broto/types'
import { useState } from 'react'
import { api } from '../cliente/api'
import { useEstado } from '../cliente/store'
import { avisa, avisaErro } from '../primitivas/Avisos'
import { Escolha } from '../primitivas/Escolha'
import {
  AvatarPessoa,
  NOME_CARGO,
  opcoesAgentesMini,
  opcoesPessoas,
  opcoesSetores,
} from '../primitivas/Gente'
import { Icone } from '../primitivas/Icone'
import { Modal } from '../primitivas/Modal'
import { useT } from './i18n'
import { gerencio, nomePessoa } from './time'

type Campo = 'responsavelId' | 'setorId' | 'respondeA' | 'quemFala'

export function ComQuem({ agente: a, compacto = false }: { agente: Agent; compacto?: boolean }) {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const [quemFala, setQuemFala] = useState(false)
  if (!painel) return null
  const posso = gerencio(painel, eu, a)
  const setor = painel.setores.find((s) => s.id === a.setorId)

  const muda = async <K extends Campo>(campo: K, valor: Agent[K], texto: string) => {
    const antes = a[campo]
    try {
      await api.mudaAgente(ws, a.id, { [campo]: valor })
      avisa(texto, { desfazer: () => api.mudaAgente(ws, a.id, { [campo]: antes }).then(() => {}) })
    } catch (e) {
      avisaErro(e)
    }
  }

  const fala = a.quemFala
  const textoFala = fala.todos
    ? t('common.whoTalks.wholeTeam')
    : !fala.cargos.length && !fala.pessoas.length
      ? t('common.whoTalks.onlyOwner')
      : [
          ...fala.cargos.map((c) =>
            c in NOME_CARGO
              ? t('common.whoTalks.plural', { role: NOME_CARGO[c as keyof typeof NOME_CARGO] })
              : (painel.cargosTime.find((x) => x.id === c)?.nome ?? '?'),
          ),
          ...fala.pessoas.map((p) => nomePessoa(painel, p, eu) ?? '?'),
        ].join(', ')

  const outros = painel.agentes.filter((x) => x.id !== a.id && !createCycle(a.id, x.id, painel.agentes))

  return (
    <div className={`com-quem ${compacto ? 'compacto' : ''}`}>
      <div className="com-quem-linha">
        <span className="com-quem-rotulo">
          <Icone nome="usuario" tamanho={14} /> {t('common.whoTalks.owner')}
        </span>
        {posso ? (
          <Escolha
            rotulo={t('common.whoTalks.owner')}
            tamanho="p"
            variante="fantasma"
            valor={a.responsavelId ?? ''}
            muda={(v) => {
              const n = painel.membros.find((m) => m.id === v)
              muda(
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
            opcoes={opcoesPessoas(painel.membros, eu, [
              { valor: '', rotulo: t('common.whoTalks.admins'), sub: t('common.whoTalks.nobody') },
            ])}
          />
        ) : (
          <span className="com-quem-valor">
            {a.responsavelId ? (
              <AvatarPessoa nome={nomePessoa(painel, a.responsavelId) ?? '?'} tamanho={18} />
            ) : null}
            {nomePessoa(painel, a.responsavelId, eu) ?? t('common.whoTalks.admins')}
          </span>
        )}
      </div>
      <p className="com-quem-dica discreto pequeno">{t('common.whoTalks.ownerHint')}</p>

      <div className="com-quem-linha">
        <span className="com-quem-rotulo">
          <Icone nome="pilha" tamanho={14} /> {t('common.whoTalks.sector')}
        </span>
        {posso ? (
          <Escolha
            rotulo={t('common.whoTalks.sector')}
            tamanho="p"
            variante="fantasma"
            valor={a.setorId ?? ''}
            muda={(v) => {
              const s = painel.setores.find((x) => x.id === v)
              muda(
                'setorId',
                v || null,
                s
                  ? t('common.whoTalks.movedTo', { name: a.nome, sector: s.nome })
                  : t('common.whoTalks.noSectorNow', { name: a.nome }),
              )
            }}
            opcoes={opcoesSetores(painel.setores, [{ valor: '', rotulo: t('common.whoTalks.noSector') }])}
          />
        ) : (
          <span className="com-quem-valor">{setor?.nome ?? t('common.whoTalks.noSector')}</span>
        )}
      </div>

      <div className="com-quem-linha">
        <span className="com-quem-rotulo">
          <Icone nome="grade" tamanho={14} /> {t('common.whoTalks.reportsTo')}
        </span>
        {posso ? (
          <Escolha
            rotulo={t('common.whoTalks.reportsTo')}
            tamanho="p"
            variante="fantasma"
            valor={a.respondeA ?? ''}
            muda={(v) => {
              const x = painel.agentes.find((y) => y.id === v)
              muda(
                'respondeA',
                v || null,
                x
                  ? t('common.whoTalks.nowReports', { name: a.nome, to: x.nome })
                  : t('common.whoTalks.reportsToNone', { name: a.nome }),
              )
            }}
            opcoes={opcoesAgentesMini(outros, [{ valor: '', rotulo: t('common.whoTalks.noOne') }])}
          />
        ) : (
          <span className="com-quem-valor">
            {painel.agentes.find((x) => x.id === a.respondeA)?.nome ?? t('common.whoTalks.noOne')}
          </span>
        )}
      </div>
      <p className="com-quem-dica discreto pequeno">{t('common.whoTalks.reportsHint', { name: a.nome })}</p>

      <div className="com-quem-linha">
        <span className="com-quem-rotulo">
          <Icone nome="conversa" tamanho={14} /> {t('common.whoTalks.title')}
        </span>
        {posso ? (
          <button type="button" className="link-botao com-quem-botao" onClick={() => setQuemFala(true)}>
            {textoFala} <Icone nome="direita" tamanho={13} />
          </button>
        ) : (
          <span className="com-quem-valor">{textoFala}</span>
        )}
      </div>
      {quemFala && (
        <QuemPodeFalar
          agente={a}
          fecha={() => setQuemFala(false)}
          salva={(q) => muda('quemFala', q, t('common.whoTalks.changed', { name: a.nome }))}
        />
      )}
    </div>
  )
}

function QuemPodeFalar({
  agente: a,
  fecha,
  salva,
}: {
  agente: Agent
  fecha: () => void
  salva: (q: WhoSpeaks) => void
}) {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const [modo, setModo] = useState<'todos' | 'dono' | 'escolher'>(
    a.quemFala.todos ? 'todos' : a.quemFala.cargos.length || a.quemFala.pessoas.length ? 'escolher' : 'dono',
  )
  const [cargos, setCargos] = useState(new Set(a.quemFala.cargos))
  const [pessoas, setPessoas] = useState(new Set(a.quemFala.pessoas))
  if (!painel) return null
  const alterna = (s: Set<string>, set: (s: Set<string>) => void, id: string) => {
    const n = new Set(s)
    if (n.has(id)) n.delete(id)
    else n.add(id)
    set(n)
  }
  const cargosOpcoes = [
    { id: 'member', nome: t('common.whoTalks.members'), sub: t('common.whoTalks.allMembers') },
    ...painel.cargosTime.map((c) => ({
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
                modo === 'todos'
                  ? { todos: true, cargos: [], pessoas: [] }
                  : modo === 'dono'
                    ? { todos: false, cargos: [], pessoas: [] }
                    : { todos: false, cargos: [...cargos], pessoas: [...pessoas] },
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
                who: nomePessoa(painel, a.responsavelId, eu) ?? t('common.whoTalks.admins'),
              }),
            ],
            ['escolher', t('common.whoTalks.pick'), t('common.whoTalks.besidesOwner')],
          ] as const
        ).map(([v, titulo, s]) => (
          <label key={v} className={`opcao-radio ${modo === v ? 'sel' : ''}`}>
            <input type="radio" name="quem-fala" checked={modo === v} onChange={() => setModo(v)} />
            <span>
              <strong>{titulo}</strong>
              <span className="discreto pequeno">{s}</span>
            </span>
          </label>
        ))}
      </div>
      {modo === 'escolher' && (
        <div className="quem-fala-escolhe">
          <p className="campo-rotulo">{t('common.whoTalks.roles')}</p>
          <div className="lista-marcavel">
            {cargosOpcoes.map((c) => (
              <label key={c.id} className="linha-marcavel">
                <input
                  type="checkbox"
                  className="caixinha"
                  checked={cargos.has(c.id)}
                  onChange={() => alterna(cargos, setCargos, c.id)}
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
            {painel.membros
              .filter((m) => m.cargo === 'member' && m.id !== a.responsavelId)
              .map((m) => (
                <label key={m.id} className="linha-marcavel">
                  <input
                    type="checkbox"
                    className="caixinha"
                    checked={pessoas.has(m.id)}
                    onChange={() => alterna(pessoas, setPessoas, m.id)}
                  />
                  <AvatarPessoa nome={m.nome} tamanho={22} />
                  <span className="linha-marcavel-textos">
                    <strong>{m.nome}</strong>
                    <span className="discreto pequeno">{m.email}</span>
                  </span>
                </label>
              ))}
            {!painel.membros.some((m) => m.cargo === 'member' && m.id !== a.responsavelId) && (
              <p className="discreto pequeno">{t('common.whoTalks.noOthers')}</p>
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}
