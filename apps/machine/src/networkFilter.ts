import { lookup } from 'node:dns/promises'
import { checkDestination, type Resolve } from '@broto/types'

export type Allows = (url: string) => Promise<boolean>

const exceptions = new Map<string, string[]>()

const fromSystem: Resolve = async (host) =>
  (await lookup(host, { all: true, verbatim: true })).map((r) => r.address)

export function setNetwork(agent: string, list: string[]) {
  exceptions.set(agent, list)
}

export type Destinations = (url: string) => Promise<string[] | null>

export function destinationsFor(agent: string, resolve: Resolve = fromSystem): Destinations {
  return async (url) => {
    const d = await checkDestination(url, resolve, exceptions.get(agent))
    return d.ok ? d.enderecos : null
  }
}

export function networkFilter(agent: string, resolve: Resolve = fromSystem): Allows {
  const destinations = destinationsFor(agent, resolve)
  return async (url) => {
    if (!/^(https?|wss?):/i.test(url)) return true
    return (await destinations(url.replace(/^ws/i, 'http'))) !== null
  }
}
