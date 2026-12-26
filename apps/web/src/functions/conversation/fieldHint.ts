import type { useT } from '../../common/i18n'

export function fieldHint(
  t: ReturnType<typeof useT>['t'],
  name: string,
  {
    channel,
    canCall,
    paused,
    asks,
  }: { channel: boolean; canCall: boolean; paused: boolean | undefined; asks: number },
) {
  if (channel)
    return t(canCall ? 'chat.compose.channelPlaceholder' : 'chat.compose.channelNoCall', { nome: name })
  if (paused) return t('chat.compose.paused', { nome: name })
  if (asks) return t('chat.compose.replyTo', { para: name })
  return undefined
}
