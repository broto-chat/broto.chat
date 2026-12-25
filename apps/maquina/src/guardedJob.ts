import { screenLanguage } from '@broto/types'
import { installedPrograms } from './environment'
import { type FileOrder, file } from './files'
import { setLanguage, t } from './i18n'
import { Portraits } from './portraits'

interface PortraitBase {
  kind: 'portraits'
  root: string
  agent: string
  folder: string
}

type PortraitJob =
  | (PortraitBase & { action: 'take' })
  | (PortraitBase & { action: 'list' })
  | (PortraitBase & { action: 'changes'; id: string })
  | (PortraitBase & { action: 'rollback'; id: string; inRun: boolean })

export type Job = { kind: 'file'; folder: string; order: FileOrder } | { kind: 'programs' } | PortraitJob

async function runJob(job: Job): Promise<unknown> {
  if (job.kind === 'programs') return installedPrograms()
  if (job.kind === 'file') return file(job.folder, job.order)
  const portraits = new Portraits(job.root)
  if (job.action === 'take') return portraits.take(job.agent, job.folder)
  if (job.action === 'list') return portraits.list(job.agent, job.folder)
  if (job.action === 'changes') return portraits.changes(job.agent, job.folder, job.id)
  return portraits.rollback(job.agent, job.folder, job.id, job.inRun)
}

export async function serveJob() {
  const { job, language } = (await Bun.stdin.json()) as { job: Job; language?: string }
  if (language) setLanguage(screenLanguage(language))
  let answer: { data?: unknown; error?: string }
  try {
    answer = { data: await runJob(job) }
  } catch (e) {
    const { code, message } = e as NodeJS.ErrnoException
    answer = { error: code === 'EPERM' ? t('guard.path') : message }
  }
  await Bun.write(Bun.stdout, JSON.stringify(answer))
}
