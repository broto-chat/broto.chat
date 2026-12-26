import { describe, expect, mock, test } from 'bun:test'
import { renderToString } from 'react-dom/server'

let escondeu = 0
mock.module('expo-splash-screen', () => ({
  hideAsync: async () => {
    escondeu++
  },
}))

const { useStartApp, useHideOpening, useNoticeTouches } = await import('./app')
const { useHatPhotos } = await import('./hat')
const { useOnOpenConversation, useTyping } = await import('./conversation')
const { useMascotConfig, useMascotGestures, useRequestedReaction, useMascotReactions } = await import(
  './mascot'
)

let calls = 0
const account = () => {
  calls++
}
const drop = () => {
  calls++
  return account
}
const key = {}

function Screen() {
  useStartApp(async () => account())
  useHideOpening(true)
  useNoticeTouches(true, drop)
  const photos = useHatPhotos('coroa', async () => ['foto'])
  useOnOpenConversation('c1', drop)
  const d = useTyping(() => ({ para: account }), ['a'])
  useMascotConfig(account, { estado: 'idle' })
  useMascotReactions(
    () => account,
    'ag',
    key,
    () => ({}),
  )
  useMascotGestures({ registra: () => account, marcaVivo: () => account }, 'ag', key, () => ({}))
  useRequestedReaction('pula', account)
  return <p>{photos === null && d ? 'ok' : 'no'}</p>
}

describe('named hooks', () => {
  test('nothing runs during render', () => {
    expect(renderToString(<Screen />)).toContain('ok')
    expect(calls).toBe(0)
    expect(escondeu).toBe(0)
  })
})
