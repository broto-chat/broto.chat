import { asksToRun, type PreviewedSkill } from '@broto/types'
import { useState } from 'react'
import { useT } from '../../common/i18n'
import { Button } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'
import { SkillRequestList, SkillText } from './SkillReading'

export function GithubItem({
  skill,
  marked,
  toggle,
}: {
  skill: PreviewedSkill
  marked: boolean
  toggle: () => void
}) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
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
          aria-expanded={open}
          aria-label={t(open ? 'library.skills.closeOne' : 'library.skills.readOne', { name: skill.nome })}
          onClick={() => setOpen(!open)}
        >
          {open ? t('library.skills.closeText') : t('library.skills.read')}
        </Button>
        <Button
          pequeno
          icone={marked ? 'ok' : 'mais'}
          aria-pressed={marked}
          disabled={skill.existe}
          onClick={toggle}
        >
          {marked ? t('library.github.chosen') : t('library.github.choose')}
        </Button>
      </div>
      <SkillRequestList pede={skill.pede} linhas={skill.linhas} />
      {!skill.existe && asksToRun(skill.pede) && (
        <p className="discreto">{t('library.github.needsReview')}</p>
      )}
      {open && <SkillText {...skill} />}
    </li>
  )
}
