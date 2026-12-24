import type { Approval, InboxItem } from '@broto/types'
import { useRef } from 'react'
import { api } from '../../cliente/api'
import { go } from '../../cliente/route'
import { change, useEstado } from '../../cliente/store'
import type { Key } from '../../comum/i18n'
import { t } from '../../comum/i18n'
import { useAfter } from '../../ganchos/time'
import { noticesNotify, notifyError } from '../../primitivas/Notices'
import type { ItemAgrupado } from './caixaAgrupa'

export const FRASE: Record<InboxItem['tipo'], Key> = {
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

export const aprovacaoDe = (i: InboxItem, aprovacoes: Approval[]) => {
  const a = i.alvo
  return a.tela === 'aprovar' ? aprovacoes.find((x) => x.id === a.aprovacaoId) : undefined
}

export const frase = (i: InboxItem, ap?: Approval) =>
  t(ap?.ferramenta === 'perguntar' ? 'inbox.kind.question' : FRASE[i.tipo])

export const entraEmLote = (i: InboxItem, ap?: Approval) =>
  i.pendente
    ? Boolean(
        ap &&
          !ap.irreversivel &&
          !['cofre_pedir', 'perguntar', 'pedir_ajuda_na_tela'].includes(ap.ferramenta),
      )
    : true

export function useCaixa() {
  const ws = useEstado((e) => e.ws) as string
  const caixa = useEstado((e) => e.caixa)
  const aprovacoes = useEstado((e) => e.painel?.aprovacoes) ?? []
  const vistaAoAbrir = useRef<number | null>(null)
  if (caixa && vistaAoAbrir.current === null) vistaAoAbrir.current = caixa.vistaEm

  useAfter(
    () =>
      api
        .caixaVista(ws)
        .then((c) => change(() => ({ caixa: c })))
        .catch(() => {}),
    caixa ? 1500 : null,
    [ws],
  )

  const desarquiva = async (chaves: string[]) => {
    const c = await api.caixaDesarquiva(ws, chaves).catch(notifyError)
    if (c) change(() => ({ caixa: c }))
  }
  const arquiva = async (chaves: string[]) => {
    if (!chaves.length) return
    change((e) =>
      e.caixa ? { caixa: { ...e.caixa, itens: e.caixa.itens.filter((i) => !chaves.includes(i.chave)) } } : {},
    )
    const c = await api.caixaArquiva(ws, chaves).catch(() => null)
    if (!c) return
    change(() => ({ caixa: c }))
    noticesNotify(t('inbox.archived'), { desfazer: () => desarquiva(chaves) })
  }
  const abre = (i: InboxItem | ItemAgrupado) => {
    if ('semConta' in i && i.semConta) return go(`/w/${ws}/ajustes/ia`)
    const a = i.alvo
    if (a.tela === 'conversa') go(`/w/${ws}/c/${a.conversaId}${a.threadId ? `/t/${a.threadId}` : ''}`)
    else if (a.tela === 'aprovar') {
      const ap = aprovacaoDe(i, aprovacoes)
      go(`/w/${ws}${ap?.conversaId ? `/c/${ap.conversaId}` : ''}`)
    } else if (a.tela === 'tarefa') go(`/w/${ws}/trabalho`)
    else if (a.tela === 'entrega') go(`/w/${ws}/biblioteca/arquivos`)
    else if (a.tela === 'servidor') go(`/w/${ws}/ajustes/servidor`)
    else if (a.tela === 'operacao') go(`/w/${ws}/trabalho/operacao`)
    else go(`/w/${ws}/biblioteca/wiki/${a.paginaId}`)
  }

  return { ws, caixa, aprovacoes, vista: vistaAoAbrir.current ?? 0, arquiva, abre }
}

export const digitando = (e: KeyboardEvent) => {
  const alvo = e.target as HTMLElement | null
  return Boolean(
    e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      (alvo && (/^(INPUT|TEXTAREA|SELECT)$/.test(alvo.tagName) || alvo.isContentEditable)) ||
      document.querySelector('.fundo-modal, .balao'),
  )
}
