import {
  MEETING_MODELS,
  type Meeting,
  type MeetingAction,
  type MeetingSnippet,
  type MeetingSummary,
  type SummaryBefore,
} from '@broto/types'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { go } from '../../cliente/route'
import { useT } from '../../comum/i18n'
import { useLoad } from '../../ganchos/load'
import { Button, Checkbox } from '../../primitivas/base'
import { Icon } from '../../primitivas/Icon'
import { Modal } from '../../primitivas/Modal'
import { noticesNotify } from '../../primitivas/Notices'
import { diffLines } from './diffLines'

export function LineAction({
  ws,
  a,
  aoMudar,
  parte,
}: {
  ws: string
  a: MeetingAction
  aoMudar: (a: MeetingAction) => void
  parte: 'caixa' | 'depois'
}) {
  const { t } = useT()
  if (parte === 'depois') return <TurnTask ws={ws} a={a} aoMudar={aoMudar} />
  return (
    <Checkbox
      marcada={a.feita}
      rotulo={
        a.feita
          ? t('meetings.actions.uncheck', { text: a.texto })
          : t('meetings.actions.check', { text: a.texto })
      }
      muda={(done) =>
        api.marcaAcaoReuniao(ws, a.id, done).then(
          () => aoMudar({ ...a, feita: done }),
          (x) => noticesNotify((x as Error).message, { erro: true }),
        )
      }
    />
  )
}

function TurnTask({ ws, a, aoMudar }: { ws: string; a: MeetingAction; aoMudar: (a: MeetingAction) => void }) {
  const { t } = useT()
  const [becoming, setBecoming] = useState(false)
  return a.tarefaId ? (
    <button type="button" className="link-botao virar-tarefa" onClick={() => go(`/w/${ws}/trabalho`)}>
      {t('meetings.actions.seeTask')}
    </button>
  ) : (
    <button
      type="button"
      className="link-botao virar-tarefa"
      disabled={becoming}
      onClick={() => {
        setBecoming(true)
        api.acaoViraTarefa(ws, a.id).then(
          (task) => {
            aoMudar({ ...a, tarefaId: task.id })
            noticesNotify(t('meetings.actions.madeTask', { n: task.numero }))
          },
          (x) => {
            setBecoming(false)
            noticesNotify((x as Error).message, { erro: true })
          },
        )
      }}
    >
      {t('meetings.actions.makeTask')}
    </button>
  )
}

function ActionLine({
  ws,
  a,
  aoMudar,
  daReuniao,
}: {
  ws: string
  a: MeetingAction
  aoMudar: (a: MeetingAction) => void
  daReuniao?: string
}) {
  const { t } = useT()
  return (
    <li className={a.feita ? 'feita' : ''}>
      <div className="acao-linha">
        <Checkbox
          marcada={a.feita}
          rotulo={
            a.feita
              ? t('meetings.actions.uncheck', { text: a.texto })
              : t('meetings.actions.check', { text: a.texto })
          }
          muda={(done) =>
            api.marcaAcaoReuniao(ws, a.id, done).then(
              () => aoMudar({ ...a, feita: done }),
              (x) => noticesNotify((x as Error).message, { erro: true }),
            )
          }
        />
        <span>
          {a.dono && <strong>{a.dono}: </strong>}
          {a.texto}
          {a.prazo && <span className="discreto"> · {a.prazo}</span>}
          {daReuniao && <span className="discreto"> · {daReuniao}</span>}
        </span>
      </div>
      <TurnTask ws={ws} a={a} aoMudar={aoMudar} />
    </li>
  )
}

export function OpenActions({ ws }: { ws: string }) {
  const { t } = useT()
  const [actions, setActions] = useState<(MeetingAction & { titulo: string })[] | null>(null)
  useLoad(() => api.acoesReunioes(ws).then(setActions, () => setActions(null)), [ws])
  const openItems = (actions ?? []).filter((a) => !a.feita)
  if (!openItems.length) return null
  return (
    <section className="acoes-reuniao acoes-abertas" aria-label={t('meetings.actions.openLabel')}>
      <h2>{t('meetings.actions.openTitle')}</h2>
      <ul>
        {openItems.slice(0, 8).map((a) => (
          <ActionLine
            key={a.id}
            ws={ws}
            a={a}
            daReuniao={a.titulo}
            aoMudar={(n) => setActions((l) => (l ?? []).map((x) => (x.id === n.id ? { ...x, ...n } : x)))}
          />
        ))}
      </ul>
    </section>
  )
}

const REQUESTS = [
  {
    rotulo: 'meetings.change.shorter',
    pedido: 'Make the notes shorter, without losing any decision, owner, deadline or open question.',
  },
  {
    rotulo: 'meetings.change.longer',
    pedido:
      'Make the notes more complete, with the context the transcript gives, without making anything up.',
  },
] as const

export function ChangeNotes({
  ws,
  r,
  aoAplicar,
}: {
  ws: string
  r: Meeting
  aoAplicar: (text: string) => void
}) {
  const { t } = useT()
  const [asking, setAsking] = useState<string | null>(null)
  const [free, setFree] = useState('')
  const [proposal, setProposal] = useState<string | null>(null)
  if (!r.resumo) return null
  const request = (p: string) => {
    if (!p.trim() || asking) return
    setAsking(p)
    api
      .propostaNotas(ws, r.id, p)
      .then(
        (x) => setProposal(x.texto),
        (e) => noticesNotify((e as Error).message, { erro: true }),
      )
      .finally(() => setAsking(null))
  }
  return (
    <div className="mudar-notas">
      {REQUESTS.map((p) => (
        <Button key={p.rotulo} pequeno disabled={Boolean(asking)} onClick={() => request(p.pedido)}>
          {t(p.rotulo)}
        </Button>
      ))}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          request(free)
        }}
      >
        <input
          value={free}
          onChange={(e) => setFree(e.target.value)}
          placeholder={t('meetings.change.placeholder')}
          aria-label={t('meetings.change.label')}
          maxLength={500}
        />
      </form>
      {asking && (
        <span className="discreto pequeno" role="status">
          <span className="girando pequeno" aria-hidden="true" /> {t('meetings.change.preparing')}
        </span>
      )}
      {proposal !== null && (
        <Modal
          titulo={t('meetings.change.proposed.title')}
          texto={t('meetings.change.proposed.text')}
          largura="largo"
          fecha={() => setProposal(null)}
          rodape={
            <>
              <Button tipo="fantasma" onClick={() => setProposal(null)}>
                {t('meetings.change.discard')}
              </Button>
              <Button
                tipo="principal"
                onClick={() => {
                  aoAplicar(proposal)
                  setProposal(null)
                  setFree('')
                }}
              >
                {t('meetings.change.apply')}
              </Button>
            </>
          }
        >
          <pre className="diff-notas">
            {diffLines(r.resumo, proposal).map((l, i) => (
              <span key={`${i}-${l.tipo}`} className={`diff-${l.tipo}`}>
                {l.tipo === 'saiu' ? '− ' : l.tipo === 'entrou' ? '+ ' : '  '}
                {l.texto || ' '}
                {'\n'}
              </span>
            ))}
          </pre>
        </Modal>
      )}
    </div>
  )
}

export function FixName({
  ws,
  r,
  fecha,
  aoCorrigir,
}: {
  ws: string
  r: Meeting
  fecha: () => void
  aoCorrigir: (d: { reuniao: Meeting; trechos: MeetingSnippet[]; trocas: number }) => void
}) {
  const { t, plural } = useT()
  const [from, setFrom] = useState('')
  const [target, setFor] = useState('')
  const [going, setGoing] = useState(false)
  const fix = () => {
    if (!from.trim() || !target.trim() || going) return
    setGoing(true)
    api.corrigeNomeReuniao(ws, r.id, from, target).then(
      (d) => {
        aoCorrigir(d)
        noticesNotify(
          d.trocas
            ? t('meetings.fixName.replaced', {
                lines: plural('meetings.fixName.lines', d.trocas),
                name: target.trim(),
              })
            : t('meetings.fixName.notFound', { from: from.trim(), name: target.trim() }),
        )
        fecha()
      },
      (e) => {
        setGoing(false)
        noticesNotify((e as Error).message, { erro: true })
      },
    )
  }
  return (
    <Modal
      titulo={t('meetings.fixName.title')}
      texto={t('meetings.fixName.text')}
      fecha={fecha}
      rodape={
        <Button tipo="principal" disabled={!from.trim() || !target.trim() || going} onClick={fix}>
          {going ? t('meetings.fixName.replacing') : t('meetings.fixName.replace')}
        </Button>
      }
    >
      <form
        className="corrigir-nome"
        onSubmit={(e) => {
          e.preventDefault()
          fix()
        }}
      >
        <label>
          {t('meetings.fixName.from')}
          <input
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            maxLength={80}
            placeholder={t('meetings.fixName.fromExample')}
          />
        </label>
        <label>
          {t('meetings.fixName.to')}
          <input
            value={target}
            onChange={(e) => setFor(e.target.value)}
            maxLength={80}
            placeholder={t('meetings.fixName.toExample')}
          />
        </label>
      </form>
    </Modal>
  )
}

export function NoteVersions({
  resumos,
  r,
  aoUsar,
}: {
  resumos: MeetingSummary[]
  r: Meeting
  aoUsar: (v: MeetingSummary) => void
}) {
  const { t } = useT()
  const other = resumos.filter((v) => v.texto !== r.resumo)
  if (!other.length) return null
  return (
    <p className="versoes-notas discreto pequeno">
      {t('meetings.versions.other')}{' '}
      {other.map((v, i) => (
        <span key={v.id}>
          {i > 0 && ' · '}
          <button type="button" className="link-botao" onClick={() => aoUsar(v)}>
            {MEETING_MODELS.find((m) => m.id === v.modelo)?.nome ?? v.modelo}
          </button>
        </span>
      ))}
    </p>
  )
}

export function MeetingBefore({ ws, eventoId }: { ws: string; eventoId: string }) {
  const { t, plural } = useT()
  const [aberto, setOpen] = useState(false)
  const [r, setR] = useState<SummaryBefore | null | undefined>(undefined)
  const doOpen = () => {
    setOpen((x) => !x)
    if (r === undefined) api.resumoAntes(ws, eventoId).then(setR, () => setR(null))
  }
  return (
    <div className="antes-reuniao">
      <button type="button" className="link-botao" onClick={doOpen} aria-expanded={aberto}>
        <Icon nome="estrela" tamanho={13} /> {t('meetings.before.title')}
      </button>
      {aberto &&
        (r === undefined ? (
          <p className="discreto pequeno" role="status">
            <span className="girando pequeno" aria-hidden="true" /> {t('meetings.before.reading')}
          </p>
        ) : r === null ? (
          <p className="discreto pequeno">{t('meetings.before.none')}</p>
        ) : (
          <div className="antes-reuniao-texto">
            <p>{r.abertura}</p>
            {r.pontos.length > 0 && (
              <ul>
                {r.pontos.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
            <p className="discreto pequeno">
              {t('meetings.before.from', { meetings: plural('meetings.before.count', r.de.length) })}
            </p>
          </div>
        ))}
    </div>
  )
}
