import { describe, expect, test } from 'bun:test'
import { useRef } from 'react'
import { renderToString } from 'react-dom/server'
import { useCancelInputOnExit } from './accounts'
import { useRememberPending } from './approvals'
import { useConversationScroll, useOnOpenConversation } from './conversation'
import { useDraftSwitch, useSaveDraftOnExit } from './draft'
import {
  useElementDelivery,
  useElementPointer,
  useMascotGestures,
  useMascotReactions,
  useMascotSlot,
  useRequestedReaction,
} from './mascot'
import { useDropMicrophoneOnExit } from './microphone'
import { useScreenThumbnail, useVncScreen } from './remoteScreen'
import { useTyping, useTypingNotice } from './typing'
import { useWait } from './wait'
import { useWindowFocus } from './window'

let calls = 0
const account = () => {
  calls++
}
const empty = () => () => {}

function Screen() {
  const ref = useRef<HTMLDivElement>(null)
  useRememberPending([{ id: 'a' }], account)
  useCancelInputOnExit('w1', account)
  useOnOpenConversation('w1', 'c1', empty)
  useConversationScroll(account, [1])
  useTypingNotice('oi', account)
  const d = useTyping(() => ({ para: account }), ['a'])
  useWindowFocus(ref)
  useMascotSlot({ entra: () => ({ muda: account, sai: account }) }, { vivo: true }, account)
  useElementDelivery(ref, account)
  useMascotReactions({ registra: empty }, 'ag', () => ({}))
  useMascotGestures({ registra: empty }, new Set(), () => ({ vivo: 1, alvo: 2 }), [])
  useElementPointer(ref, () => null, [])
  useRequestedReaction('feliz', () => true, account)
  useDropMicrophoneOnExit(account)
  const q = useWait(false)
  useDraftSwitch('k', account)
  useSaveDraftOnExit(account)
  const state = useVncScreen(ref, { url: 'ws://x', assumir: false })
  const photo = useScreenThumbnail({ url: null, aCada: 1000, temConteudo: async () => true })
  return (
    <div ref={ref}>
      {state} {String(photo)} {String(q.andando())} {typeof d.para}
    </div>
  )
}

describe('named hooks', () => {
  test('render without touching anything outside React', () => {
    const h = renderToString(<Screen />)
    expect(h).toContain('ligando')
    expect(h).toContain('null')
    expect(h).toContain('false')
    expect(calls).toBe(0)
  })
})
