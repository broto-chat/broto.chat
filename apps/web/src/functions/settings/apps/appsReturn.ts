import { serverReason } from '../../../common/serverReason'

export function appsReturn(search: string, cookies: string) {
  const query = new URLSearchParams(search)
  const code = query.get('erro')
  return {
    conectado: query.get('conectado'),
    failed: code !== null,
    reason: code === 'failed' ? serverReason(cookies) : '',
  }
}
