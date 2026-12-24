import { lookup } from 'node:dns/promises'
import { checkDestination, type Resolve } from '@broto/types'

export type Allows = (url: string) => Promise<boolean>

const exceptions = new Map<string, string[]>()

const fromSystem: Resolve = async (host) =>
  (await lookup(host, { all: true, verbatim: true })).map((r) => r.address)

export function setNetwork(agent: string, list: string[]) {
  exceptions.set(agent, list)
}

export function networkFilter(agent: string, resolve: Resolve = fromSystem): Allows {
  return async (url) => {
    if (!/^(https?|wss?):/i.test(url)) return true
    const http = url.replace(/^ws/i, 'http')
    return (await checkDestination(http, resolve, exceptions.get(agent))).ok
  }
}
