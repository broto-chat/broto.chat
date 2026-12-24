import {
  type SkillAttachment,
  type SkillOrigin,
  type SkillRequests,
  type SkillReview,
  type SkillSignal,
  type SkillSignalLine,
  skillOriginUrl,
} from '@broto/types'
import { useT } from '../../comum/i18n'
import { Etiqueta, type Papel } from '../../primitivas/base'

const SINAIS: Record<SkillSignal, { papel: Papel; icone: string }> = {
  download_and_run: { papel: 'risco', icone: 'aviso' },
  install: { papel: 'atencao', icone: 'download' },
  network: { papel: 'neutro', icone: 'globo' },
  secrets: { papel: 'neutro', icone: 'cadeado' },
}

export function PedidosDaHabilidade({ pede, linhas }: SkillRequests) {
  const { t } = useT()
  if (!pede.length) return null
  return (
    <div className="habilidade-pedidos">
      {pede.map((sinal) => {
        const onde = linhas.find((l) => l.sinal === sinal)
        return (
          <Etiqueta key={sinal} papel={SINAIS[sinal].papel} icone={SINAIS[sinal].icone}>
            {t(`library.asks.${sinal}`)}
            {onde && ` · ${onde.caminho}:${onde.linha}`}
          </Etiqueta>
        )
      })}
    </div>
  )
}

export function TextoDaHabilidade({ arquivos, linhas }: SkillReview) {
  return (
    <div className="habilidade-leitura">
      {arquivos.map((a) => (
        <Arquivo key={a.caminho} arquivo={a} linhas={linhas.filter((l) => l.caminho === a.caminho)} />
      ))}
    </div>
  )
}

function Arquivo({ arquivo, linhas }: { arquivo: SkillAttachment; linhas: SkillSignalLine[] }) {
  const { t } = useT()
  const pedidos = new Map<number, SkillSignal[]>()
  for (const l of linhas)
    for (let n = l.linha; n <= l.ate; n++) pedidos.set(n, [...(pedidos.get(n) ?? []), l.sinal])
  return (
    <section>
      <h4>{arquivo.caminho}</h4>
      <pre>
        {arquivo.conteudo.split('\n').map((texto, i) => {
          const sinais = pedidos.get(i + 1)
          if (!sinais) return <span key={i}>{`${texto}\n`}</span>
          return (
            <mark key={i}>
              {texto}
              <small>{sinais.map((s) => t(`library.asks.${s}`)).join(', ')}</small>
              {'\n'}
            </mark>
          )
        })}
      </pre>
    </section>
  )
}

export function OrigemDaHabilidade({ origem }: { origem: SkillOrigin }) {
  const { t } = useT()
  return (
    <a
      className="habilidade-origem"
      href={skillOriginUrl(origem)}
      target="_blank"
      rel="noreferrer"
      title={t('library.skills.originTitle')}
    >
      <Etiqueta papel="agendado" icone="link">
        {t('library.skills.outside')}
      </Etiqueta>
      <span>{origem.repositorio}</span>
      <code>{origem.commit.slice(0, 7)}</code>
    </a>
  )
}
