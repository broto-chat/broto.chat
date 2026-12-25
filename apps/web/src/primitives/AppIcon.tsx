import { markTone } from '@broto/tokens'
import { APPS_CATALOG } from '@broto/types'
import { Icon } from './Icon'
import { hasLogo, Logo, logoColor } from './Logo'

export function AppIcon({ app, nome, tamanho = 36 }: { app: string; nome: string; tamanho?: number }) {
  const color = APPS_CATALOG.find((x) => x.id === app)?.cor ?? '#9d80f0'
  const mark = logoColor(app) ?? color
  return (
    <span
      className="icone-app"
      style={
        {
          width: tamanho,
          height: tamanho,
          '--cor-app': color,
          '--marca-clara': markTone(mark, color, 'claro'),
          '--marca-escura': markTone(mark, color, 'escuro'),
        } as never
      }
      aria-hidden="true"
    >
      {app === 'mcp' ? (
        <Icon nome="tomada" tamanho={tamanho * 0.5} />
      ) : hasLogo(app) ? (
        <Logo id={app} tamanho={Math.round(tamanho * 0.55)} inherit />
      ) : (
        nome.charAt(0)
      )}
    </span>
  )
}
