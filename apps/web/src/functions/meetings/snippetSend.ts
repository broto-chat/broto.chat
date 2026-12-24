export type FailureDestination = 'descarta' | 'disco_cheio' | 'tenta_de_novo' | 'guarda'

export const ATTEMPTS_BY_SNIPPET = 4
export const WAIT_FULL_DISK_MS = 60_000

export const FULL_DISK_NOTICE = 'meetings.upload.diskFull'
export const NOTICE_WITHOUT_CONNECTION = 'meetings.upload.offline'
export const SAVED_NOTICE_ON_FINISH = 'meetings.upload.pending'

export function failureDestination(status: number | null, attempts: number): FailureDestination {
  if (status === 404 || status === 409 || status === 415) return 'descarta'
  if (status === 507) return 'disco_cheio'
  return attempts >= ATTEMPTS_BY_SNIPPET ? 'guarda' : 'tenta_de_novo'
}
