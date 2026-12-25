import { type Agent, type Conversation, canInChannel, canSpeak, type Message } from '@broto/types'

type Context = Parameters<typeof canSpeak>[2]

export function redoableReply(
  me: string,
  conversation: Pick<Conversation, 'tipo' | 'arquivada' | 'agenteId' | 'permissoes'>,
  messages: Pick<Message, 'id' | 'autorTipo' | 'autorId'>[],
  agents: Pick<Agent, 'id' | 'arquivado' | 'responsavelId' | 'quemFala'>[],
  ctx: Context,
): string | null {
  if (conversation.arquivada) return null
  if ([...messages].reverse().find((m) => m.autorTipo === 'person')?.autorId !== me) return null
  if (
    conversation.tipo === 'channel' &&
    (['enviar', 'chamar'] as const).some(
      (action) => !canInChannel(action, me, ctx, conversation.permissoes ?? []).pode,
    )
  )
    return null
  const reply = [...messages].reverse().find((m) => m.autorTipo === 'agent')
  const agent = agents.find((a) => a.id === (conversation.agenteId ?? reply?.autorId))
  if (!reply || !agent || agent.arquivado || !canSpeak(me, agent, ctx)) return null
  return reply.id
}
