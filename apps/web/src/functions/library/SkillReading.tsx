import {
  SKILL_FILE,
  type SkillAttachment,
  type SkillOrigin,
  type SkillRequests,
  type SkillReview,
  type SkillSignal,
  type SkillSignalLine,
  skillOriginUrl,
} from '@broto/types'
import { useRef, useState } from 'react'
import { useT } from '../../common/i18n'
import { useScrollUntil } from '../../hooks/dom'
import { Label, type Role } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'

const SIGNALS: Record<SkillSignal, { papel: Role; icone: string }> = {
  download_and_run: { papel: 'risco', icone: 'aviso' },
  install: { papel: 'atencao', icone: 'download' },
  network: { papel: 'neutro', icone: 'globo' },
  secrets: { papel: 'neutro', icone: 'cadeado' },
}

interface Jump {
  path: string
  line: number
}

export function SkillReading({
  pede,
  linhas,
  arquivos,
  open,
  show,
}: SkillReview & { open: boolean; show?: () => void }) {
  const root = useRef<HTMLDivElement>(null)
  const [toggled, setToggled] = useState<Record<string, boolean>>({})
  const [jump, setJump] = useState<Jump | null>(null)
  const isOpen = (path: string) => toggled[path] ?? path === SKILL_FILE
  const goTo = (to: Jump) => {
    show?.()
    setToggled((x) => ({ ...x, [to.path]: true }))
    setJump(to)
  }
  useScrollUntil(
    () =>
      jump &&
      root.current?.querySelector(`[data-file="${CSS.escape(jump.path)}"] [data-line="${jump.line}"]`),
    [jump],
    { block: 'center' },
  )
  return (
    <>
      <SkillRequestList pede={pede} linhas={linhas} goTo={goTo} />
      {open && (
        <div className="habilidade-leitura" ref={root}>
          {arquivos.map((a) => (
            <FileEntry
              key={a.caminho}
              arquivo={a}
              linhas={linhas.filter((l) => l.caminho === a.caminho)}
              open={isOpen(a.caminho)}
              toggle={() => setToggled((x) => ({ ...x, [a.caminho]: !isOpen(a.caminho) }))}
            />
          ))}
        </div>
      )}
    </>
  )
}

function SkillRequestList({ pede, linhas, goTo }: SkillRequests & { goTo: (to: Jump) => void }) {
  const { t } = useT()
  if (!pede.length) return null
  return (
    <div className="habilidade-pedidos">
      {pede.map((signal) => {
        const where = linhas.find((l) => l.sinal === signal)
        const label = (
          <Label key={signal} papel={SIGNALS[signal].papel} icone={SIGNALS[signal].icone}>
            {t(`library.asks.${signal}`)}
            {where && ` · ${where.caminho}:${where.linha}`}
          </Label>
        )
        if (!where) return label
        return (
          <button key={signal} type="button" onClick={() => goTo({ path: where.caminho, line: where.linha })}>
            {label}
          </button>
        )
      })}
    </div>
  )
}

function FileEntry({
  arquivo,
  linhas,
  open,
  toggle,
}: {
  arquivo: SkillAttachment
  linhas: SkillSignalLine[]
  open: boolean
  toggle: () => void
}) {
  const { t } = useT()
  const requests = new Map<number, SkillSignal[]>()
  for (const l of linhas)
    for (let n = l.linha; n <= l.ate; n++) requests.set(n, [...(requests.get(n) ?? []), l.sinal])
  return (
    <section data-file={arquivo.caminho}>
      <h4>
        <button type="button" aria-expanded={open} onClick={toggle}>
          <Icon nome={open ? 'baixo' : 'direita'} tamanho={14} />
          <span>{arquivo.caminho}</span>
          {[...new Set(linhas.map((l) => l.sinal))].map((s) => (
            <Label key={s} papel={SIGNALS[s].papel} icone={SIGNALS[s].icone}>
              {t(`library.asks.${s}`)}
            </Label>
          ))}
        </button>
      </h4>
      {open && (
        <pre>
          {arquivo.conteudo.split('\n').map((text, i) => {
            const signals = requests.get(i + 1)
            if (!signals) return <span key={i}>{`${text}\n`}</span>
            return (
              <mark key={i} data-line={i + 1}>
                {text}
                <small>{signals.map((s) => t(`library.asks.${s}`)).join(', ')}</small>
                {'\n'}
              </mark>
            )
          })}
        </pre>
      )}
    </section>
  )
}

export function SkillOriginLink({ origem }: { origem: SkillOrigin }) {
  const { t } = useT()
  return (
    <a
      className="habilidade-origem"
      href={skillOriginUrl(origem)}
      target="_blank"
      rel="noreferrer"
      title={t('library.skills.originTitle')}
    >
      <Label papel="agendado" icone="link">
        {t('library.skills.outside')}
      </Label>
      <span>{origem.repositorio}</span>
      <code>{origem.commit.slice(0, 7)}</code>
    </a>
  )
}
