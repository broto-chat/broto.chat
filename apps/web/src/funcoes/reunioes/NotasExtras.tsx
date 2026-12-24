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
import { diffLinhas } from './diffLinhas'

export function AcaoNaLinha({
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
  if (parte === 'depois') return <VirarTarefa ws={ws} a={a} aoMudar={aoMudar} />
  return (
    <Checkbox
      marcada={a.feita}
      rotulo={
        a.feita
          ? t('meetings.actions.uncheck', { text: a.texto })
          : t('meetings.actions.check', { text: a.texto })
      }
      muda={(feita) =>
        api.marcaAcaoReuniao(ws, a.id, feita).then(
          () => aoMudar({ ...a, feita }),
          (x) => noticesNotify((x as Error).message, { erro: true }),
        )
      }
    />
  )
}

function VirarTarefa({
  ws,
  a,
  aoMudar,
}: {
  ws: string
  a: MeetingAction
  aoMudar: (a: MeetingAction) => void
}) {
  const { t } = useT()
  const [virando, setVirando] = useState(false)
  return a.tarefaId ? (
    <button type="button" className="link-botao virar-tarefa" onClick={() => go(`/w/${ws}/trabalho`)}>
      {t('meetings.actions.seeTask')}
    </button>
  ) : (
    <button
      type="button"
      className="link-botao virar-tarefa"
      disabled={virando}
      onClick={() => {
        setVirando(true)
        api.acaoViraTarefa(ws, a.id).then(
          (tarefa) => {
            aoMudar({ ...a, tarefaId: tarefa.id })
            noticesNotify(t('meetings.actions.madeTask', { n: tarefa.numero }))
          },
          (x) => {
            setVirando(false)
            noticesNotify((x as Error).message, { erro: true })
          },
        )
      }}
    >
      {t('meetings.actions.makeTask')}
    </button>
  )
}

function LinhaDaAcao({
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
          muda={(feita) =>
            api.marcaAcaoReuniao(ws, a.id, feita).then(
              () => aoMudar({ ...a, feita }),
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
      <VirarTarefa ws={ws} a={a} aoMudar={aoMudar} />
    </li>
  )
}

export function AcoesAbertas({ ws }: { ws: string }) {
  const { t } = useT()
  const [acoes, setAcoes] = useState<(MeetingAction & { titulo: string })[] | null>(null)
  useLoad(() => api.acoesReunioes(ws).then(setAcoes, () => setAcoes(null)), [ws])
  const abertas = (acoes ?? []).filter((a) => !a.feita)
  if (!abertas.length) return null
  return (
    <section className="acoes-reuniao acoes-abertas" aria-label={t('meetings.actions.openLabel')}>
      <h2>{t('meetings.actions.openTitle')}</h2>
      <ul>
        {abertas.slice(0, 8).map((a) => (
          <LinhaDaAcao
            key={a.id}
            ws={ws}
            a={a}
            daReuniao={a.titulo}
            aoMudar={(n) => setAcoes((l) => (l ?? []).map((x) => (x.id === n.id ? { ...x, ...n } : x)))}
          />
        ))}
      </ul>
    </section>
  )
}

const PEDIDOS = [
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

export function MudarNotas({
  ws,
  r,
  aoAplicar,
}: {
  ws: string
  r: Meeting
  aoAplicar: (texto: string) => void
}) {
  const { t } = useT()
  const [pedindo, setPedindo] = useState<string | null>(null)
  const [livre, setLivre] = useState('')
  const [proposta, setProposta] = useState<string | null>(null)
  if (!r.resumo) return null
  const pede = (p: string) => {
    if (!p.trim() || pedindo) return
    setPedindo(p)
    api
      .propostaNotas(ws, r.id, p)
      .then(
        (x) => setProposta(x.texto),
        (e) => noticesNotify((e as Error).message, { erro: true }),
      )
      .finally(() => setPedindo(null))
  }
  return (
    <div className="mudar-notas">
      {PEDIDOS.map((p) => (
        <Button key={p.rotulo} pequeno disabled={Boolean(pedindo)} onClick={() => pede(p.pedido)}>
          {t(p.rotulo)}
        </Button>
      ))}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          pede(livre)
        }}
      >
        <input
          value={livre}
          onChange={(e) => setLivre(e.target.value)}
          placeholder={t('meetings.change.placeholder')}
          aria-label={t('meetings.change.label')}
          maxLength={500}
        />
      </form>
      {pedindo && (
        <span className="discreto pequeno" role="status">
          <span className="girando pequeno" aria-hidden="true" /> {t('meetings.change.preparing')}
        </span>
      )}
      {proposta !== null && (
        <Modal
          titulo={t('meetings.change.proposed.title')}
          texto={t('meetings.change.proposed.text')}
          largura="largo"
          fecha={() => setProposta(null)}
          rodape={
            <>
              <Button tipo="fantasma" onClick={() => setProposta(null)}>
                {t('meetings.change.discard')}
              </Button>
              <Button
                tipo="principal"
                onClick={() => {
                  aoAplicar(proposta)
                  setProposta(null)
                  setLivre('')
                }}
              >
                {t('meetings.change.apply')}
              </Button>
            </>
          }
        >
          <pre className="diff-notas">
            {diffLinhas(r.resumo, proposta).map((l, i) => (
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

export function CorrigirNome({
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
  const [de, setDe] = useState('')
  const [para, setPara] = useState('')
  const [indo, setIndo] = useState(false)
  const corrige = () => {
    if (!de.trim() || !para.trim() || indo) return
    setIndo(true)
    api.corrigeNomeReuniao(ws, r.id, de, para).then(
      (d) => {
        aoCorrigir(d)
        noticesNotify(
          d.trocas
            ? t('meetings.fixName.replaced', {
                lines: plural('meetings.fixName.lines', d.trocas),
                name: para.trim(),
              })
            : t('meetings.fixName.notFound', { from: de.trim(), name: para.trim() }),
        )
        fecha()
      },
      (e) => {
        setIndo(false)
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
        <Button tipo="principal" disabled={!de.trim() || !para.trim() || indo} onClick={corrige}>
          {indo ? t('meetings.fixName.replacing') : t('meetings.fixName.replace')}
        </Button>
      }
    >
      <form
        className="corrigir-nome"
        onSubmit={(e) => {
          e.preventDefault()
          corrige()
        }}
      >
        <label>
          {t('meetings.fixName.from')}
          <input
            value={de}
            onChange={(e) => setDe(e.target.value)}
            maxLength={80}
            placeholder={t('meetings.fixName.fromExample')}
          />
        </label>
        <label>
          {t('meetings.fixName.to')}
          <input
            value={para}
            onChange={(e) => setPara(e.target.value)}
            maxLength={80}
            placeholder={t('meetings.fixName.toExample')}
          />
        </label>
      </form>
    </Modal>
  )
}

export function VersoesDasNotas({
  resumos,
  r,
  aoUsar,
}: {
  resumos: MeetingSummary[]
  r: Meeting
  aoUsar: (v: MeetingSummary) => void
}) {
  const { t } = useT()
  const outras = resumos.filter((v) => v.texto !== r.resumo)
  if (!outras.length) return null
  return (
    <p className="versoes-notas discreto pequeno">
      {t('meetings.versions.other')}{' '}
      {outras.map((v, i) => (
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

export function AntesDaReuniao({ ws, eventoId }: { ws: string; eventoId: string }) {
  const { t, plural } = useT()
  const [aberto, setAberto] = useState(false)
  const [r, setR] = useState<SummaryBefore | null | undefined>(undefined)
  const abre = () => {
    setAberto((x) => !x)
    if (r === undefined) api.resumoAntes(ws, eventoId).then(setR, () => setR(null))
  }
  return (
    <div className="antes-reuniao">
      <button type="button" className="link-botao" onClick={abre} aria-expanded={aberto}>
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
