import { statfsSync } from 'node:fs'
import { type Config, localAddress, VERSION } from '@broto/config'
import type { Db } from '@broto/db'
import type {
  HealthLine,
  HealthState,
  InboxHealthServer,
  Machine,
  Workspace,
  WorkspaceLanguage,
} from '@broto/types'
import { compareSemver } from '@broto/types/versions'
import { translateInLanguage } from './http/language'

const DAY = 86_400_000
const GB = 1024 ** 3

export interface VersionState {
  atual: string
  anterior: string | null
  voltou: boolean
  desde: number
}

export interface LastCopy {
  em: number
  destino: string
}

export const compareVersion = (a: string, b: string): number => Math.sign(compareSemver(a, b))

export function registerVersion(db: Db, version: string, now = Date.now()): VersionState {
  const before = db.serverState<VersionState>('versao')
  if (before && before.valor.atual === version) return before.valor
  const fresh: VersionState = {
    atual: version,
    anterior: before?.valor.atual ?? null,
    voltou: before ? compareVersion(version, before.valor.atual) < 0 : false,
    desde: now,
  }
  db.setServerState('versao', fresh, now)
  return fresh
}

export function registerCopy(db: Db, destination: string, now = Date.now()) {
  db.setServerState('copia', { em: now, destino: destination } satisfies LastCopy, now)
}

export function readDisk(folder: string): { livre: number; total: number } | null {
  try {
    const s = statfsSync(folder)
    return { livre: s.bavail * s.bsize, total: s.blocks * s.bsize }
  } catch {
    return null
  }
}

const gb = (b: number, language: WorkspaceLanguage) => {
  const n = (b / GB).toFixed(1)
  return `${language === 'pt-BR' ? n.replace('.', ',') : n} GB`
}
const worse = (l: HealthLine[]): HealthState =>
  l.some((x) => x.estado === 'problema')
    ? 'problema'
    : l.some((x) => x.estado === 'atencao')
      ? 'atencao'
      : 'ok'

export interface HealthInput {
  versao: string
  canal: string
  publicUrl: string
  versaoRegistrada: VersionState | null
  copia: LastCopy | null
  disco: { livre: number; total: number } | null
  maquinas: Pick<Machine, 'id' | 'nome' | 'estado' | 'sistema' | 'erro' | 'ultimoSinal'>[]
  agora: number
}

export function buildHealth(e: HealthInput, language: WorkspaceLanguage = 'en'): InboxHealthServer {
  const lines: HealthLine[] = []
  const t = (text: string, fields?: Record<string, string | number>) =>
    translateInLanguage(language, text, fields)

  lines.push({
    id: 'versao',
    titulo: t('Version'),
    detalhe: t('{version}, {channel} channel', {
      version: e.versao,
      channel: t(e.canal === 'beta' ? 'beta' : 'stable'),
    }),
    estado: 'ok',
    acao: null,
  })

  const v = e.versaoRegistrada
  if (!v) {
    lines.push({
      id: 'atualizacao',
      titulo: t('Last update'),
      detalhe: t('No record yet'),
      estado: 'ok',
      acao: null,
    })
  } else if (v.voltou) {
    lines.push({
      id: 'atualizacao',
      titulo: t('Last update'),
      detalhe: t('Rolled back to {current}: {previous} did not come up', {
        current: v.atual,
        previous: v.anterior ?? '',
      }),
      estado: 'problema',
      acao: { id: 'atualizar', rotulo: t('Update') },
    })
  } else {
    lines.push({
      id: 'atualizacao',
      titulo: t('Last update'),
      detalhe: v.anterior
        ? t('From {previous} to {current}', { previous: v.anterior, current: v.atual })
        : t('Installed on {current}', { current: v.atual }),
      estado: 'ok',
      acao: null,
    })
  }

  const age = e.copia ? e.agora - e.copia.em : null
  lines.push(
    !e.copia || age === null
      ? {
          id: 'copia',
          titulo: t('Last backup'),
          detalhe: t('No backup made yet'),
          estado: 'atencao',
          acao: { id: 'copiar', rotulo: t('Back up now') },
        }
      : {
          id: 'copia',
          titulo: t('Last backup'),
          detalhe: t('{destination}, {days} day(s) ago', {
            destination: e.copia.destino,
            days: Math.max(0, Math.floor(age / DAY)),
          }),
          estado: age > 7 * DAY ? 'problema' : age > 3 * DAY ? 'atencao' : 'ok',
          acao: age > 3 * DAY ? { id: 'copiar', rotulo: t('Back up now') } : null,
        },
  )

  const safe = e.publicUrl.startsWith('https://')
  const local = localAddress(e.publicUrl)
  lines.push({
    id: 'https',
    titulo: 'HTTPS',
    detalhe: safe
      ? t('On')
      : local
        ? t('Only on this computer, without HTTPS')
        : t('No HTTPS. Passwords travel in the clear'),
    estado: safe || local ? 'ok' : 'problema',
    acao: safe || local ? null : { id: 'https', rotulo: t('Turn on HTTPS') },
  })

  if (e.disco) {
    const fraction = e.disco.total > 0 ? e.disco.livre / e.disco.total : 1
    const state: HealthState =
      fraction < 0.05 || e.disco.livre < 0.5 * GB ? 'problema' : fraction < 0.15 ? 'atencao' : 'ok'
    lines.push({
      id: 'disco',
      titulo: t('Disk space'),
      detalhe: t('{free} free of {total}', {
        free: gb(e.disco.livre, language),
        total: gb(e.disco.total, language),
      }),
      estado: state,
      uso: 1 - fraction,
      acao: state === 'ok' ? null : { id: 'liberar-disco', rotulo: t('Free up space') },
    })
  } else {
    lines.push({
      id: 'disco',
      titulo: t('Disk space'),
      detalhe: t('Could not measure'),
      estado: 'atencao',
      acao: null,
    })
  }

  for (const m of e.maquinas) {
    const mv = m.sistema?.versao
    const defasada = !!mv && compareVersion(mv, e.versao) !== 0
    const state: HealthState =
      m.estado === 'error' ? 'problema' : m.estado !== 'connected' || defasada ? 'atencao' : 'ok'
    lines.push({
      id: `maquina:${m.id}`,
      titulo: m.nome,
      detalhe:
        m.estado === 'error'
          ? m.erro
            ? t('With error: {error}', { error: m.erro })
            : t('With error')
          : m.estado !== 'connected'
            ? t('Disconnected')
            : `${mv ? t('Connected, version {version}', { version: mv }) : t('Connected')}${defasada ? ` ${t('(different from the server)')}` : ''}`,
      estado: state,
      acao:
        state === 'ok'
          ? null
          : {
              id: defasada ? 'atualizar' : 'ver-maquina',
              rotulo: defasada ? t('Update') : t('View machine'),
            },
    })
  }

  return { geradoEm: e.agora, estado: worse(lines), linhas: lines }
}

export const workspaceHealth = (
  db: Db,
  cfg: Config,
  disk: typeof readDisk | undefined,
  ws: Workspace,
  language: WorkspaceLanguage = 'en',
): InboxHealthServer =>
  buildHealth(
    {
      versao: VERSION,
      canal: cfg.CANAL,
      publicUrl: cfg.PUBLIC_URL,
      versaoRegistrada: db.serverState<VersionState>('versao')?.valor ?? null,
      copia: db.serverState<LastCopy>('copia')?.valor ?? null,
      disco: disk?.(cfg.DATA_DIR) ?? null,
      maquinas: db.machines(ws.id),
      agora: Date.now(),
    },
    language,
  )
