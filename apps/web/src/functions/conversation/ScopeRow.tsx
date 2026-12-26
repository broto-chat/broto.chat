import { type Access, type ScopeItem, TOOL_GROUPS } from '@broto/types'
import { type KeyboardEvent, useCallback, useRef, useState } from 'react'
import { api } from '../../client/api'
import { go } from '../../client/route'
import { useT } from '../../common/i18n'
import { useFocus, useMedia } from '../../hooks/dom'
import { useLoad } from '../../hooks/load'
import { useAfter } from '../../hooks/teamPackage'
import { Label, Segmented } from '../../primitives/base'
import { Bubble, useBubble } from '../../primitives/Choice'
import { Icon } from '../../primitives/Icon'
import {
  changesOnAgent,
  chipsOf,
  lowerLevels,
  reasonText,
  removedHere,
  rowState,
  SHOWN_CAN,
} from './scopeChips'

const ICONS: Record<string, string> = {
  files: 'pasta',
  commands: 'terminal',
  web: 'globo',
  tasks: 'tarefas',
  memory: 'memoria',
  computer: 'computador',
  vault: 'chave',
  wiki: 'wiki',
  conversations: 'conversa',
  management: 'ajustes',
}

const groupName = (item: ScopeItem) => TOOL_GROUPS.find((g) => g.id === item.grupo)?.nome ?? item.nome

type Scope = Awaited<ReturnType<typeof api.escopo>>[number]['escopo']
type State = { of: string; scope: Scope | null; failed: boolean }

export function ScopeRow({
  ws,
  conversationId,
  agentId,
  canChangeAgent,
  apps,
}: {
  ws: string
  conversationId: string
  agentId: string
  canChangeAgent: boolean
  apps: boolean
}) {
  const { t } = useT()
  const narrow = useMedia('(max-width: 63.99rem)')
  const of = `${ws}/${conversationId}/${agentId}`
  const [state, setState] = useState<State | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [open, setOpen] = useState(false)
  const [undo, setUndo] = useState<{ of: string; item: ScopeItem; access: Access; until: number } | null>(
    null,
  )
  const [error, setError] = useState<string | null>(null)
  const anchor = useRef<HTMLButtonElement | null>(null)
  const row = useRef<HTMLFieldSetElement>(null)
  const close = useCallback(() => setOpen(false), [])
  const { balao, pos } = useBubble(open, close, anchor)

  useLoad(
    async (alive) => {
      try {
        const [first] = await api.escopo(ws, conversationId, agentId)
        if (alive()) setState({ of, scope: first?.escopo ?? null, failed: false })
      } catch {
        if (alive()) setState({ of, scope: null, failed: true })
      }
    },
    [ws, conversationId, agentId, attempt],
    {
      aviso: (a) =>
        (a.tipo === 'escopo' && a.conversaId === conversationId) ||
        (a.tipo === 'agente' && a.agente.id === agentId) ||
        a.tipo === 'workspace',
    },
  )
  const pending = undo?.of === of ? undo : null
  useAfter(() => setUndo(null), pending ? Math.max(0, pending.until - Date.now()) : null, [pending])
  useFocus(
    () => (open && pos ? balao.current?.querySelector<HTMLButtonElement>('button') : null),
    [open, pos === null],
  )

  const current = state?.of === of ? state : null
  const scope = current?.scope ?? null

  const status = rowState(current, apps)

  if (status === 'readFailed' || status === 'restricted')
    return (
      <div className="escopo-fileira">
        <Label papel="atencao">
          {t(status === 'readFailed' ? 'chat.scope.readFailed' : 'chat.scope.unavailable')}
        </Label>
        <button type="button" className="link-botao" onClick={() => setAttempt((n) => n + 1)}>
          {t('chat.scope.retry')}
        </button>
      </div>
    )
  if (!scope)
    return (
      <div className="escopo-fileira" aria-busy="true">
        <span className="escopo-fantasma" />
        <span className="escopo-fantasma" />
      </div>
    )
  if (status !== 'chips')
    return (
      <div className="escopo-fileira">
        <span className="escopo-rotulo">
          {t(status === 'appsOnly' ? 'chat.scope.appsOutside' : 'chat.scope.onlyTalks')}
        </span>
      </div>
    )

  const show = (chip: HTMLButtonElement) => {
    anchor.current = chip
    setError(null)
    setOpen(true)
  }
  const arrows = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    const chips = [...(row.current?.querySelectorAll<HTMLButtonElement>('button.escopo-chip') ?? [])]
    const i = chips.indexOf(document.activeElement as HTMLButtonElement)
    if (i < 0) return
    e.preventDefault()
    chips[(i + (e.key === 'ArrowRight' ? 1 : chips.length - 1)) % chips.length]?.focus()
  }
  const reduce = async (item: ScopeItem, access: Access) => {
    setError(null)
    try {
      const r = await api.reduzEscopo(ws, conversationId, agentId, item.grupo, access)
      setState({ of, scope: r.escopo, failed: false })
      setUndo({ of, item, access, until: r.desfazerAte })
    } catch (e) {
      setError(e instanceof Error ? e.message : t('chat.scope.reduceFailed'))
    }
  }
  const revert = async () => {
    if (!pending) return
    try {
      const r = await api.desfazEscopo(ws, conversationId, agentId, pending.item.grupo)
      setState({ of, scope: r.escopo, failed: false })
      setUndo(null)
    } catch {
      setUndo(null)
      setError(t('chat.scope.undoFailed'))
    }
  }

  const can = chipsOf(scope.pode, narrow ? 1 : SHOWN_CAN)
  const cannot = chipsOf(scope.naoPode, Math.min(1, removedHere(scope.naoPode)))
  const first = can.shown[0]?.grupo ?? cannot.shown[0]?.grupo
  const level = (access: Access) => t(`chat.scope.level.${access}`)
  const chip = (item: ScopeItem, allowed: boolean) => (
    <button
      key={item.grupo}
      type="button"
      className={`escopo-chip ${allowed ? '' : 'negado'}`}
      tabIndex={item.grupo === first ? 0 : -1}
      aria-haspopup="dialog"
      aria-label={
        allowed
          ? t('chat.scope.chipCan', { nome: groupName(item), nivel: level(item.acesso) })
          : t('chat.scope.chipCannot', { nome: groupName(item) })
      }
      onClick={(e) => show(e.currentTarget)}
    >
      <Icon nome={allowed ? (ICONS[item.grupo] ?? 'pontos') : 'proibido'} tamanho={13} />
      {groupName(item)}
      {allowed && <span className="escopo-nivel">· {level(item.acesso).toLowerCase()}</span>}
    </button>
  )
  const more = (n: number, text: string) =>
    n > 0 && (
      <button
        type="button"
        className="escopo-chip"
        tabIndex={-1}
        aria-haspopup="dialog"
        onClick={(e) => show(e.currentTarget)}
      >
        {text}
      </button>
    )

  return (
    <>
      <fieldset ref={row} className="escopo-fileira" aria-label={t('chat.scope.title')} onKeyDown={arrows}>
        {can.shown.length > 0 && (
          <span className="escopo-grupo">
            <span className="escopo-rotulo">{t('chat.scope.can')}</span>
            {can.shown.map((x) => chip(x, true))}
            {more(can.hidden, `+${can.hidden}`)}
          </span>
        )}
        {scope.naoPode.length > 0 && (
          <span className="escopo-grupo">
            <span className="escopo-rotulo">{t('chat.scope.cannot')}</span>
            {cannot.shown.map((x) => chip(x, false))}
            {more(cannot.hidden, cannot.shown.length ? `+${cannot.hidden}` : `${cannot.hidden}`)}
          </span>
        )}
        <button
          type="button"
          className="link-botao escopo-abrir"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={(e) => (open ? close() : show(e.currentTarget))}
        >
          {t('chat.scope.open')}
          <Icon nome="baixo" tamanho={13} />
        </button>
      </fieldset>
      <output className="rascunho-linha escopo-desfazer">
        {pending && (
          <>
            {t(pending.access === 'read' ? 'chat.scope.nowReads' : 'chat.scope.nowNothing', {
              nome: groupName(pending.item),
            })}
            <button type="button" className="link-botao" onClick={revert}>
              {t('chat.scope.undo')}
            </button>
          </>
        )}
        {error && !open && <span className="erro-texto">{error}</span>}
      </output>
      <Bubble aberto={open} pos={pos} balao={balao} rotulo={t('chat.scope.title')} className="balao-escopo">
        <header className="escopo-topo">
          <strong>{t('chat.scope.title')}</strong>
          <button
            type="button"
            className="botao-icone"
            aria-label={t('chat.scope.close')}
            onClick={() => {
              close()
              anchor.current?.focus()
            }}
          >
            <Icon nome="x" tamanho={14} />
          </button>
        </header>
        {scope.pode.length > 0 && <p className="balao-grupo">{t('chat.scope.can')}</p>}
        {scope.pode.map((x) => (
          <div key={x.grupo} className="escopo-linha">
            <span>
              <Icon nome={ICONS[x.grupo] ?? 'pontos'} tamanho={14} />
              {groupName(x)}
            </span>
            <Segmented
              rotulo={groupName(x)}
              valor={x.acesso}
              opcoes={lowerLevels(x.acesso).map((v) => ({ valor: v, texto: level(v) }))}
              muda={(v) => void reduce(x, v)}
            />
          </div>
        ))}
        {scope.naoPode.length > 0 && <p className="balao-grupo">{t('chat.scope.cannot')}</p>}
        {scope.naoPode.map((x) => (
          <div key={x.grupo} className="escopo-linha negado">
            <span>
              <Icon nome="proibido" tamanho={14} />
              {groupName(x)}
            </span>
            <small>{reasonText(x)}</small>
          </div>
        ))}
        {error && <p className="escopo-rodape erro-texto">{error}</p>}
        <p className="escopo-rodape">{t('chat.scope.footer')}</p>
        {apps && <p className="escopo-rodape">{t('chat.scope.appsOutside')}</p>}
        {canChangeAgent && scope.naoPode.some(changesOnAgent) && (
          <button
            type="button"
            className="link-botao escopo-rodape"
            onClick={() => go(`/w/${ws}/a/${agentId}/acesso`)}
          >
            {t('chat.scope.agentAccess')}
          </button>
        )}
      </Bubble>
    </>
  )
}
