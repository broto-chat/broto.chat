import type { Approval, InboxItem } from '@broto/types'
import { useRef } from 'react'
import { api } from '../../client/api'
import { go } from '../../client/route'
import { change, useAppState } from '../../client/store'
import type { Key } from '../../common/i18n'
import { t } from '../../common/i18n'
import { useAfter } from '../../hooks/teamPackage'
import { noticesNotify, notifyError } from '../../primitives/Notices'
import type { GroupedItem } from './inboxGroup'

export const PHRASE: Record<InboxItem['tipo'], Key> = {
  aprovacao: 'inbox.kind.approval',
  proposta: 'inbox.kind.proposal',
  pergunta: 'inbox.kind.question',
  enquete: 'inbox.kind.poll',
  direta: 'inbox.kind.direct',
  thread: 'inbox.kind.thread',
  revisao: 'inbox.kind.review',
  mencao: 'inbox.kind.mention',
  falha: 'inbox.kind.failure',
  entrega: 'inbox.kind.delivery',
  wiki: 'inbox.kind.wiki',
  servidor: 'inbox.kind.server',
  verificacao: 'inbox.kind.verification',
}

export const approvalOf = (i: InboxItem, approvals: Approval[]) => {
  const a = i.alvo
  return a.tela === 'aprovar' ? approvals.find((x) => x.id === a.aprovacaoId) : undefined
}

export const phrase = (i: InboxItem, approval?: Approval) =>
  t(approval?.ferramenta === 'perguntar' ? 'inbox.kind.question' : PHRASE[i.tipo])

export const enterInBatch = (i: InboxItem, approval?: Approval) =>
  i.pendente
    ? Boolean(
        approval &&
          !approval.irreversivel &&
          !['cofre_pedir', 'perguntar', 'pedir_ajuda_na_tela'].includes(approval.ferramenta),
      )
    : true

export function useInbox() {
  const ws = useAppState((e) => e.ws) as string
  const inbox = useAppState((e) => e.caixa)
  const approvals = useAppState((e) => e.painel?.aprovacoes) ?? []
  const seenOnOpen = useRef<number | null>(null)
  if (inbox && seenOnOpen.current === null) seenOnOpen.current = inbox.vistaEm

  useAfter(
    () =>
      api
        .caixaVista(ws)
        .then((c) => change(() => ({ caixa: c })))
        .catch(() => {}),
    inbox ? 1500 : null,
    [ws],
  )

  const desarquiva = async (keys: string[]) => {
    const c = await api.caixaDesarquiva(ws, keys).catch(notifyError)
    if (c) change(() => ({ caixa: c }))
  }
  const archive = async (keys: string[]) => {
    if (!keys.length) return
    change((e) =>
      e.caixa ? { caixa: { ...e.caixa, itens: e.caixa.itens.filter((i) => !keys.includes(i.chave)) } } : {},
    )
    const c = await api.caixaArquiva(ws, keys).catch(() => null)
    if (!c) return
    change(() => ({ caixa: c }))
    noticesNotify(t('inbox.archived'), { desfazer: () => desarquiva(keys) })
  }
  const doOpen = (i: InboxItem | GroupedItem) => {
    if ('semConta' in i && i.semConta) return go(`/w/${ws}/ajustes/ia`)
    const a = i.alvo
    if (a.tela === 'conversa') go(`/w/${ws}/c/${a.conversaId}${a.threadId ? `/t/${a.threadId}` : ''}`)
    else if (a.tela === 'aprovar') {
      const approval = approvalOf(i, approvals)
      go(`/w/${ws}${approval?.conversaId ? `/c/${approval.conversaId}` : ''}`)
    } else if (a.tela === 'tarefa') go(`/w/${ws}/trabalho`)
    else if (a.tela === 'entrega') go(`/w/${ws}/biblioteca/arquivos`)
    else if (a.tela === 'servidor') go(`/w/${ws}/ajustes/servidor`)
    else if (a.tela === 'operacao') go(`/w/${ws}/trabalho/operacao`)
    else go(`/w/${ws}/biblioteca/wiki/${a.paginaId}`)
  }

  return {
    ws,
    caixa: inbox,
    aprovacoes: approvals,
    vista: seenOnOpen.current ?? 0,
    arquiva: archive,
    abre: doOpen,
  }
}

export const typing = (e: KeyboardEvent) => {
  const target = e.target as HTMLElement | null
  return Boolean(
    e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)) ||
      document.querySelector('.fundo-modal, .balao'),
  )
}
