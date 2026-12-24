import { useEvent } from './event'
import { useOnMount, useSync } from './internal'

export interface Address {
  busca: URLSearchParams
  hash: string
}

export function readRollback(handle: (e: Address) => boolean, address: Address) {
  return handle(address)
}

export function useAddressRollback(handle: (e: Address) => boolean) {
  useOnMount(() => {
    if (readRollback(handle, { busca: new URLSearchParams(location.search), hash: location.hash }))
      history.replaceState(null, '', location.pathname)
  })
}

export function hashPath(hash: string, ws: string) {
  const h = decodeURIComponent(hash.slice(1))
  if (!h.startsWith('/')) return null
  return `/w/${ws}${h === '/' ? '' : h}`
}

export function useRouteFromHash(ws: string, enabled: boolean, go: (path: string) => void) {
  const follow = () => {
    const c = hashPath(location.hash, ws)
    if (c) go(c)
  }
  useSync(() => {
    if (enabled) follow()
  }, [ws])
  useEvent('janela', 'hashchange', follow, { ligado: enabled })
}
