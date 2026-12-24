import type { EventSchedule, Meeting, MeetingAction, MeetingSnippet, SituationSchedule } from '@broto/types'
import { ensure, type RequestRecord, type ResponseRecord } from '../server'
import { DAY, demoMeetings, demoSnippets, eu, notify, now, RequestError, ws } from '../state'

const demoActions: MeetingAction[] = [
  {
    id: 'acao-1',
    reuniaoId: 'reuniao-1',
    texto: 'announcement draft',
    dono: 'Seiva',
    prazo: 'Wednesday',
    feita: false,
    tarefaId: null,
    criadaEm: 0,
  },
  {
    id: 'acao-2',
    reuniaoId: 'reuniao-1',
    texto: 'final review of the release',
    dono: 'Beto',
    prazo: 'Wednesday',
    feita: false,
    tarefaId: null,
    criadaEm: 0,
  },
  {
    id: 'acao-3',
    reuniaoId: 'reuniao-1',
    texto: 'approve the text',
    dono: 'You',
    prazo: 'Thursday, 9am',
    feita: true,
    tarefaId: null,
    criadaEm: 0,
  },
]

const scheduleDemo = { conectada: true, avisou: false }

const DEMO_PHRASES = [
  'So it is settled like this for next week.',
  'I can take care of that part by Friday.',
  'We should look at the numbers before deciding.',
]

export function meetingsRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3, r4, r5] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'agenda': {
      if (m === 'DELETE') {
        scheduleDemo.conectada = false
        return [204, null]
      }
      if (r3 === 'google' && r4 === 'ligar') {
        scheduleDemo.conectada = true
        return [200, { url: `${location.pathname}?agenda=ligada` }]
      }
      if (r4 === 'antes')
        return [
          200,
          {
            abertura:
              "The launch was set for Thursday at 10am: today is about checking that Wednesday's review is done.",
            pontos: [
              'Seiva is to send the announcement draft by Wednesday.',
              'Beto does the final review of the release.',
              'Ask whether the mobile app ships together or later.',
            ],
            de: [{ id: 'reuniao-1', titulo: 'Launch planning', inicio: now() - DAY }],
          },
        ]
      const inMinutes = (min: number) => Math.round((now() + min * 60_000) / 300_000) * 300_000
      const ev = (
        id: string,
        title: string,
        min: number,
        duration: number,
        link: string | null,
        n: number,
      ): EventSchedule => ({
        id,
        titulo: title,
        inicio: inMinutes(min),
        fim: inMinutes(min + duration),
        diaInteiro: false,
        link,
        participantes: Array.from({ length: n }, (_, i) => ({ nome: null, email: `p${i}@exemplo.com` })),
        recusado: false,
        reuniaoId: null,
      })
      const events = scheduleDemo.conectada
        ? [
            ev('demo-daily', 'Product daily', 3, 15, 'https://meet.google.com/abc-defg-hij', 6),
            ev('demo-1a1', '1:1 with Beto', 90, 30, 'https://acme.zoom.us/j/123456', 2),
            ev('demo-review', 'Launch review', 240, 60, null, 4),
          ]
        : []
      if (events[0] && !scheduleDemo.avisou) {
        scheduleDemo.avisou = true
        const daily = events[0]
        setTimeout(() => notify({ tipo: 'reuniao-comecando', pessoaId: eu.id, evento: daily }), 1200)
      }
      return [
        200,
        {
          disponivel: true,
          conectada: scheduleDemo.conectada,
          email: scheduleDemo.conectada ? 'voce@exemplo.com' : null,
          erro: null,
          eventos: events,
        } satisfies SituationSchedule,
      ]
    }

    case 'reunioes': {
      if (!r3) {
        if (m === 'POST') {
          const r: Meeting = {
            id: `reuniao-${demoMeetings.length + 1}`,
            workspaceId: ws.id,
            pessoaId: eu.id,
            titulo: String(b.titulo ?? 'Meeting'),
            notasInicio: '',
            serie: null,
            inicio: now(),
            fim: null,
            estado: 'recording',
            notas: '',
            resumo: null,
            modelo: 'general',
            erro: null,
            evento: null,
            criadaEm: now(),
          }
          demoMeetings.unshift(r)
          notify({ tipo: 'reuniao', reuniao: r })
          return [201, r]
        }
        return [200, demoMeetings]
      }
      const response = (question: string) =>
        /tarefa|prometi|passos|task|promise|steps/i.test(question)
          ? '- [ ] Seiva: announcement draft (Wednesday)\n- [ ] Beto: final review of the release (Wednesday)\n- [ ] You: approve the text (Thursday, 9am)'
          : /e-mail|email/i.test(question)
            ? "Hi everyone,\n\nThanks for the conversation. We set the launch for Thursday at 10am, after Wednesday's review. Seiva drafts the announcement, Beto does the final review and I approve the text early Thursday.\n\nBest"
            : 'In the **Launch planning** meeting, it was decided to launch on Thursday at 10am, without waiting for the mobile app [0:33].'
      if (r3 === 'pergunta' && m === 'POST')
        return [200, { pergunta: b.pergunta, resposta: response(String(b.pergunta)) }]
      if (r3 === 'acoes') {
        if (!r4)
          return [200, demoActions.filter((a) => !a.feita).map((a) => ({ ...a, titulo: 'Launch planning' }))]
        const a = ensure(demoActions.find((x) => x.id === r4))
        if (r5 === 'tarefa') {
          a.tarefaId = a.tarefaId ?? `tarefa-${a.id}`
          return [201, { id: a.tarefaId, numero: 42, titulo: a.texto }]
        }
        if (typeof b.feita === 'boolean') a.feita = b.feita
        return [200, a]
      }
      const r = ensure(demoMeetings.find((x) => x.id === r3))
      if (r4 === 'pergunta' && m === 'POST')
        return [200, { pergunta: b.pergunta, resposta: response(String(b.pergunta)) }]
      if (!r4) {
        if (m === 'DELETE') {
          demoMeetings.splice(demoMeetings.indexOf(r), 1)
          notify({ tipo: 'reuniao', reuniao: r, removida: true })
          return [204, null]
        }
        if (m === 'PATCH') {
          for (const k of ['titulo', 'notas', 'resumo'] as const) if (typeof b[k] === 'string') r[k] = b[k]
          notify({ tipo: 'reuniao', reuniao: r })
        }
        return [
          200,
          m === 'PATCH'
            ? r
            : {
                reuniao: r,
                trechos: demoSnippets.filter((t) => t.reuniaoId === r.id),
                acoes: r.id === 'reuniao-1' ? demoActions : [],
                resumos: [],
              },
        ]
      }
      if (r4 === 'trechos') {
        if (r.estado !== 'recording') throw new RequestError(409, 'This meeting has already ended.')
        const n = demoSnippets.filter((t) => t.reuniaoId === r.id).length
        const t: MeetingSnippet = {
          id: `t-${r.id}-${n}`,
          reuniaoId: r.id,
          quem: p.busca.get('quem') === 'outros' ? 'outros' : 'eu',
          inicioMs: Number(p.busca.get('inicio') ?? 0),
          fimMs: Number(p.busca.get('fim') ?? 0),
          texto: DEMO_PHRASES[n % DEMO_PHRASES.length] as string,
        }
        demoSnippets.push(t)
        notify({ tipo: 'reuniao-trecho', reuniaoId: r.id, pessoaId: r.pessoaId, trecho: t })
        return [201, { trecho: t }]
      }
      if (r4 === 'termina' || r4 === 'resume') {
        if (r4 === 'termina') r.fim = now()
        if (typeof b.modelo === 'string') r.modelo = b.modelo as Meeting['modelo']
        if (r.id === 'reuniao-1') {
          notify({ tipo: 'reuniao', reuniao: r })
          return [200, r]
        }
        r.estado = 'ready'
        r.resumo = `${r.notas.trim() ? `### Your notes\n${r.notas.trim()}\n\n` : ''}_Demo summary: connect a provider in Settings › AI and usage to get the decisions and next steps._`
        notify({ tipo: 'reuniao', reuniao: r })
        return [200, r]
      }
      break
    }
  }
  return undefined
}
