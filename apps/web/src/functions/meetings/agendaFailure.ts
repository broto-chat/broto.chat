import { serverReason } from '../../common/serverReason'

export const agendaFailure = (query: URLSearchParams, cookies: string) =>
  query.get('agenda') === 'erro' ? serverReason(cookies) : null
