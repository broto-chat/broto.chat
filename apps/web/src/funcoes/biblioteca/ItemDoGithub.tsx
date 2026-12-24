import { asksToRun, type PreviewedSkill } from '@broto/types'
import { useState } from 'react'
import { useT } from '../../comum/i18n'
import { Button } from '../../primitivas/base'
import { Icon } from '../../primitivas/Icon'
import { PedidosDaHabilidade, TextoDaHabilidade } from './LeituraHabilidade'

export function ItemDoGithub({
  skill,
  marcado,
  alterna,
}: {
  skill: PreviewedSkill
  marcado: boolean
  alterna: () => void
}) {
  const { t } = useT()
  const [aberto, setAberto] = useState(false)
  const anexos = skill.arquivos.length - 1
  return (
    <li className="habilidade-previa">
      <div className="loja-linha">
        <span className="habilidade-icone">
          <Icon nome="raio" tamanho={16} />
        </span>
        <span className="loja-linha-textos">
          <span>
            <strong>{skill.titulo}</strong> <code className="discreto">/{skill.nome}</code>
            {anexos > 0 && (
              <span className="discreto"> {t('library.github.attachments', { n: anexos })}</span>
            )}
          </span>
          <span className="discreto">
            {skill.existe ? t('library.github.exists') : skill.descricao || skill.caminho}
          </span>
        </span>
        <Button
          tipo="fantasma"
          pequeno
          aria-expanded={aberto}
          aria-label={t(aberto ? 'library.skills.closeOne' : 'library.skills.readOne', { name: skill.nome })}
          onClick={() => setAberto(!aberto)}
        >
          {aberto ? t('library.skills.closeText') : t('library.skills.read')}
        </Button>
        <Button
          pequeno
          icone={marcado ? 'ok' : 'mais'}
          aria-pressed={marcado}
          disabled={skill.existe}
          onClick={alterna}
        >
          {marcado ? t('library.github.chosen') : t('library.github.choose')}
        </Button>
      </div>
      <PedidosDaHabilidade pede={skill.pede} linhas={skill.linhas} />
      {!skill.existe && asksToRun(skill.pede) && (
        <p className="discreto">{t('library.github.needsReview')}</p>
      )}
      {aberto && <TextoDaHabilidade {...skill} />}
    </li>
  )
}
