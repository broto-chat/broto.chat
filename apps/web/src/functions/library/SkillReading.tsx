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
import { Icon, type IconName } from '../../primitives/Icon'

const SINAIS: Record<SkillSignal, { papel: Role; icone: IconName }> = {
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
            <Arquivo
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
      {pede.map((sinal) => {
        const onde = linhas.find((l) => l.sinal === sinal)
        const label = (
          <Label key={sinal} papel={SINAIS[sinal].papel} icone={SINAIS[sinal].icone}>
            {t(`library.asks.${sinal}`)}
            {onde && ` · ${onde.caminho}:${onde.linha}`}
          </Label>
        )
        if (!onde) return label
        return (
          <button key={sinal} type="button" onClick={() => goTo({ path: onde.caminho, line: onde.linha })}>
            {label}
          </button>
        )
      })}
    </div>
  )
}

function Arquivo({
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
  const pedidos = new Map<number, SkillSignal[]>()
  for (const l of linhas)
    for (let n = l.linha; n <= l.ate; n++) pedidos.set(n, [...(pedidos.get(n) ?? []), l.sinal])
  return (
    <section data-file={arquivo.caminho}>
      <h4>
        <button type="button" aria-expanded={open} onClick={toggle}>
          <Icon nome={open ? 'baixo' : 'direita'} tamanho={14} />
          <span>{arquivo.caminho}</span>
          {[...new Set(linhas.map((l) => l.sinal))].map((s) => (
            <Label key={s} papel={SINAIS[s].papel} icone={SINAIS[s].icone}>
              {t(`library.asks.${s}`)}
            </Label>
          ))}
        </button>
      </h4>
      {open && (
        <pre>
          {arquivo.conteudo.split('\n').map((texto, i) => {
            const sinais = pedidos.get(i + 1)
            if (!sinais) return <span key={i}>{`${texto}\n`}</span>
            return (
              <mark key={i} data-line={i + 1}>
                {texto}
                <small>{sinais.map((s) => t(`library.asks.${s}`)).join(', ')}</small>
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
