import { describe, expect, test } from 'bun:test'
import { sendReply } from './sendReply'

describe('reply from the inbox preview', () => {
  test('is sent only when the server accepts it', async () => {
    const texts: string[] = []
    const result = await sendReply({ current: false }, '  on it  ', async (t) => texts.push(t))
    expect(result).toBe('sent')
    expect(texts).toEqual(['on it'])
  })

  test('a refused or offline send is a failure and can be tried again', async () => {
    const sending = { current: false }
    const refuse = () => Promise.reject(new Error('offline'))
    expect(await sendReply(sending, 'on it', refuse)).toBe('failed')
    expect(await sendReply(sending, 'on it', async () => {})).toBe('sent')
  })

  test('Enter again while it is being sent does not send twice', async () => {
    const sending = { current: false }
    let times = 0
    let accept = () => {}
    const slow = () => {
      times++
      return new Promise<void>((ok) => {
        accept = ok
      })
    }
    const first = sendReply(sending, 'on it', slow)
    expect(await sendReply(sending, 'on it', slow)).toBe('ignored')
    accept()
    expect(await first).toBe('sent')
    expect(times).toBe(1)
  })

  test('blank text is not sent', async () => {
    let times = 0
    expect(await sendReply({ current: false }, '   ', async () => times++)).toBe('ignored')
    expect(times).toBe(0)
  })
})
