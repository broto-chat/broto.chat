import type { Agent } from '@broto/types'
import { type DragEvent, useCallback, useRef, useState } from 'react'
import { api, type RoutineDetail, type TeamMap } from '../../client/api'
import { go } from '../../client/route'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { isWorking, manage } from '../../common/team'
import { useOnResize } from '../../hooks/dom'
import { useLoad } from '../../hooks/load'
import { Broto } from '../../primitives/Broto'
import { Icon } from '../../primitives/Icon'
import { noticesNotify, notifyError } from '../../primitives/Notices'
import { AvatarPerson } from '../../primitives/People'

const TYPE = 'application/x-broto-mapa'

export function TeamMapView() {
  const { t, plural } = useT()
  const panel = useAppState((e) => e.painel)
  const ws = useAppState((e) => e.ws) as string
  const eu = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  const [map, setMap] = useState<TeamMap | null>(null)
  const [routines, setRoutines] = useState<RoutineDetail[]>([])
  const [highlight, setHighlight] = useState<string | null>(null)
  const [other, setOther] = useState(false)
  const area = useRef<HTMLDivElement>(null)
  const [lines, setLines] = useState<{ d: string; titulo: string; chave: string }[]>([])

  const load = useCallback(
    () =>
      api
        .mapa(ws)
        .then(setMap)
        .catch(() => {}),
    [ws],
  )
  useLoad(load, [load, ws], { aviso: (a) => a.tipo === 'conversa' })
  useLoad(
    () =>
      api
        .rotinas(ws)
        .then(setRoutines)
        .catch(() => {}),
    [load, ws],
  )

  const draw = useCallback(() => {
    const el = area.current
    if (!el || !map) return
    const base = el.getBoundingClientRect()
    const center = (id: string) => {
      const c = el.querySelector<HTMLElement>(`[data-agente="${id}"]`)
      if (!c) return null
      const r = c.getBoundingClientRect()
      return {
        x: r.left - base.left + el.scrollLeft,
        y: r.top - base.top + el.scrollTop,
        w: r.width,
        h: r.height,
      }
    }
    const fresh: typeof lines = []
    for (const a of map.ajudas) {
      const from = center(a.de)
      const target = center(a.para)
      if (!from || !target) continue
      const left = from.x < target.x
      const x1 = left ? from.x + from.w : from.x
      const x2 = left ? target.x : target.x + target.w
      const y1 = from.y + from.h / 2
      const y2 = target.y + target.h / 2
      const same = Math.abs(from.x - target.x) < 20
      const d = same
        ? `M ${from.x + from.w} ${y1} C ${from.x + from.w + 40} ${y1}, ${target.x + target.w + 40} ${y2}, ${target.x + target.w} ${y2}`
        : `M ${x1} ${y1} C ${(x1 + x2) / 2} ${y1}, ${(x1 + x2) / 2} ${y2}, ${x2} ${y2}`
      const nome = (id: string) => panel?.agentes.find((x) => x.id === id)?.nome ?? '?'
      fresh.push({
        d,
        chave: `${a.de}>${a.para}`,
        titulo: plural('team.map.helpLine', a.vezes, { from: nome(a.de), to: nome(a.para) }),
      })
    }
    setLines(fresh)
  }, [map, panel?.agentes, plural])

  useOnResize(area, draw, [draw])

  if (!panel) return null
  if (!map) return <p className="discreto carregando-equipe">{t('team.map.drawing')}</p>

  const withAgents = map.canais.filter((c) => c.agentes.some((id) => panel.agentes.some((a) => a.id === id)))
  const withoutAgents = map.canais.filter((c) => !withAgents.includes(c))
  const responsible = panel.membros.filter((m) => panel.agentes.some((a) => a.responsavelId === m.id))
  const withoutChannel = panel.agentes.filter((a) => !map.canais.some((c) => c.agentes.includes(a.id)))

  const move = async (agentId: string, from: string | null, target: string | null) => {
    const a = panel.agentes.find((x) => x.id === agentId)
    if (!a || from === target) return
    const channel = (id: string | null) => map.canais.find((c) => c.id === id)?.nome
    if (target && map.canais.find((c) => c.id === target)?.agentes.includes(a.id)) {
      noticesNotify(t('team.map.alreadyIn', { name: a.nome, channel: channel(target) ?? '' }))
      return
    }
    if (!manage(panel, eu, a) && !panel.permissoes.includes('canais.gerenciar'))
      return noticesNotify(t('team.map.onlyOwner', { name: a.nome }), { erro: true })
    try {
      await api.moveNoMapa(ws, { agenteId: a.id, de: from, para: target })
      await load()
      noticesNotify(
        target
          ? from
            ? t('team.map.moved', { name: a.nome, from: channel(from) ?? '', to: channel(target) ?? '' })
            : t('team.map.joined', { name: a.nome, to: channel(target) ?? '' })
          : t('team.map.left', { name: a.nome, from: channel(from) ?? '' }),
        {
          desfazer: async () => {
            await api.moveNoMapa(ws, { agenteId: a.id, de: target, para: from })
            await load()
          },
        },
      )
    } catch (e) {
      notifyError(e)
    }
  }

  return (
    <section className="mapa-equipe">
      <p className="discreto mapa-lead">
        {t('team.map.lead.before')} <kbd>⌥</kbd> {t('team.map.lead.after')}
      </p>
      {responsible.length > 0 && (
        <fieldset className="mapa-faixa" aria-label={t('team.map.ownersLabel')}>
          <span className="mapa-faixa-titulo">{t('team.map.owners')}</span>
          {responsible.map((m) => {
            const n = panel.agentes.filter((a) => a.responsavelId === m.id).length
            return (
              <button
                key={m.id}
                type="button"
                className={`mapa-pessoa ${highlight === m.id ? 'sel' : ''}`}
                onMouseEnter={() => setHighlight(m.id)}
                onMouseLeave={() => setHighlight(null)}
                onFocus={() => setHighlight(m.id)}
                onBlur={() => setHighlight(null)}
                onClick={() => setHighlight((d) => (d === m.id ? null : m.id))}
              >
                <AvatarPerson nome={m.nome} tamanho={22} voce={m.id === eu} />
                <span>
                  <strong>{m.id === eu ? t('team.map.you') : m.nome.split(' ')[0]}</strong>
                  <span className="discreto pequeno"> · {plural('team.map.agents', n)}</span>
                </span>
              </button>
            )
          })}
          {map.ajudas.length > 0 && (
            <span className="mapa-legenda discreto pequeno">
              <svg width="26" height="8" aria-hidden="true">
                <path d="M1 4 H25" className="mapa-linha" />
              </svg>
              {t('team.map.legend')}
            </span>
          )}
        </fieldset>
      )}
      <div ref={area} className={`mapa-area ${highlight ? 'com-destaque' : ''}`} onScroll={draw}>
        <svg className="mapa-linhas" aria-hidden="true">
          <defs>
            <marker
              id="seta-ajuda"
              viewBox="0 0 8 8"
              refX="7"
              refY="4"
              markerWidth="7"
              markerHeight="7"
              orient="auto"
            >
              <path d="M0 0 L8 4 L0 8 z" className="mapa-seta" />
            </marker>
          </defs>
          {lines.map((l) => (
            <path key={l.chave} d={l.d} className="mapa-linha" markerEnd="url(#seta-ajuda)">
              <title>{l.titulo}</title>
            </path>
          ))}
        </svg>
        {withAgents.map((c) => (
          <ChannelColumn
            key={c.id}
            id={c.id}
            nome={c.nome}
            agentes={c.agentes
              .map((id) => panel.agentes.find((a) => a.id === id))
              .filter((a): a is Agent => !!a)}
            destaque={highlight}
            move={move}
            rotinas={routines}
            abre={() => go(`/w/${ws}/c/${c.id}`)}
          />
        ))}
        {withoutChannel.length > 0 && (
          <ChannelColumn
            id={null}
            nome={t('team.map.noChannel')}
            agentes={withoutChannel}
            destaque={highlight}
            move={move}
            rotinas={routines}
          />
        )}
        {withAgents.length === 0 && withoutChannel.length === 0 && (
          <p className="discreto">{t('team.map.empty')}</p>
        )}
      </div>
      {withoutAgents.length > 0 && (
        <div className="mapa-outros">
          <button type="button" className="link-botao pequeno" onClick={() => setOther((v) => !v)}>
            <Icon nome={other ? 'baixo' : 'direita'} tamanho={12} />{' '}
            {t('team.map.otherChannels', { n: withoutAgents.length })}
          </button>
          {other && (
            <div className="mapa-outros-lista">
              {withoutAgents.map((c) => (
                <ChannelTarget key={c.id} id={c.id} nome={c.nome} move={move} />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  )
}

const dragData = (e: DragEvent): { agenteId: string; de: string | null } | null => {
  try {
    return JSON.parse(e.dataTransfer.getData(TYPE))
  } catch {
    return null
  }
}

function useDrop(id: string | null, move: (a: string, from: string | null, target: string | null) => void) {
  const [about, setAbout] = useState(false)
  return {
    sobre: about,
    props: {
      onDragOver: (e: DragEvent) => {
        if (!e.dataTransfer.types.includes(TYPE)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = e.altKey ? 'copy' : 'move'
        setAbout(true)
      },
      onDragLeave: () => setAbout(false),
      onDrop: (e: DragEvent) => {
        setAbout(false)
        const d = dragData(e)
        if (!d) return
        e.preventDefault()
        move(d.agenteId, e.altKey ? null : d.de, id)
      },
    },
  }
}

function ChannelTarget({
  id,
  nome,
  move,
}: {
  id: string
  nome: string
  move: (a: string, from: string | null, target: string | null) => void
}) {
  const drop = useDrop(id, move)
  return (
    <span className={`chip-canal alvo ${drop.sobre ? 'alvo-drop' : ''}`} {...drop.props}>
      # {nome}
    </span>
  )
}

function ChannelColumn({
  id,
  nome,
  agentes,
  destaque,
  move,
  abre,
  rotinas,
}: {
  id: string | null
  nome: string
  agentes: Agent[]
  rotinas: RoutineDetail[]
  destaque: string | null
  move: (a: string, from: string | null, target: string | null) => void
  abre?: () => void
}) {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const ws = useAppState((e) => e.ws) as string
  const runs = useAppState((e) => e.execucoes)
  const drop = useDrop(id, move)
  if (!panel) return null
  return (
    <div className={`mapa-coluna ${drop.sobre ? 'alvo-drop' : ''} ${id ? '' : 'sem-canal'}`} {...drop.props}>
      <header className="mapa-coluna-topo">
        {abre ? (
          <button type="button" className="mapa-canal" onClick={abre}>
            <Icon nome="hash" tamanho={14} /> {nome}
          </button>
        ) : (
          <span className="mapa-canal discreto">{nome}</span>
        )}
        <span className="discreto pequeno">{agentes.length}</span>
      </header>
      <div className="mapa-cartoes">
        {agentes.map((a) => {
          const ex = Object.values(runs).find((e) => e.agenteId === a.id && e.estado === 'running')
          const waiting = panel.aprovacoes.some((x) => x.agenteId === a.id)
          const deleted = destaque && a.responsavelId !== destaque
          return (
            // biome-ignore lint/a11y/noStaticElementInteractions: drag between channels; by keyboard, the profile changes the channels
            <div
              key={a.id}
              data-agente={a.id}
              className={`mapa-cartao ${deleted ? 'apagado' : ''} ${destaque && !deleted ? 'realcado' : ''}`}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(TYPE, JSON.stringify({ agenteId: a.id, de: id }))
                e.dataTransfer.effectAllowed = 'copyMove'
              }}
            >
              <button type="button" className="mapa-cartao-abre" onClick={() => go(`/w/${ws}/a/${a.id}`)}>
                <Broto
                  cor={a.cor}
                  agenteId={a.id}
                  expressao={a.expressao}
                  estado={a.pausado ? 'sleeping' : a.estado}
                  tamanho={30}
                />
                <span className="mapa-cartao-textos">
                  <strong>{a.nome}</strong>
                  <span className="discreto pequeno">{a.funcao || t('team.common.defaultRole')}</span>
                </span>
                <span
                  className={`ponto-estado ${a.pausado ? 'ponto-neutro' : waiting ? 'ponto-atencao' : isWorking(a) ? 'ponto-ao-vivo' : 'ponto-pronto'}`}
                />
              </button>
              {(() => {
                const r = rotinas.filter((x) => x.agenteId === a.id && x.ativa)
                return r[0] ? (
                  <p
                    className="mapa-cartao-rotina pequeno discreto"
                    data-dica={r.map((x) => `${x.nome}: ${x.descricao}`).join('\n')}
                  >
                    <Icon nome="relogio" tamanho={11} /> {r[0].descricao} · {r[0].nome}
                    {r.length > 1 ? ` · +${r.length - 1}` : ''}
                  </p>
                ) : null
              })()}
              {(ex || waiting || a.pausado) && (
                <p
                  className={`mapa-cartao-agora pequeno ${waiting ? 'papel-texto-atencao' : ex ? 'papel-texto-ao-vivo' : 'discreto'}`}
                >
                  {a.pausado
                    ? t('team.map.paused')
                    : waiting
                      ? t('team.map.waiting')
                      : t('team.map.working', { title: ex?.titulo ?? '' })}
                </p>
              )}
            </div>
          )
        })}
        {agentes.length === 0 && <p className="discreto pequeno">{t('team.map.dropHere')}</p>}
      </div>
    </div>
  )
}
