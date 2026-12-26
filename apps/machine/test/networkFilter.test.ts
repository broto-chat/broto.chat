import { expect, test } from 'bun:test'
import { networkFilter, setNetwork } from '../src/networkFilter'

const resolve = async (host: string) => [host === 'public.exemplo' ? '93.184.216.34' : '127.0.0.1']

test('blocks the internal network until the workspace opens it', async () => {
  const allows = networkFilter('ana', resolve)
  expect(await allows('https://public.exemplo/')).toBe(true)
  expect(await allows('http://dev.exemplo:5173/')).toBe(false)
  expect(await allows('ws://dev.exemplo:5173/')).toBe(false)
  expect(await allows('data:text/plain,ok')).toBe(true)
  setNetwork('ana', ['dev.exemplo:5173'])
  expect(await allows('http://dev.exemplo:5173/')).toBe(true)
  expect(await networkFilter('bia', resolve)('http://dev.exemplo:5173/')).toBe(false)
})
