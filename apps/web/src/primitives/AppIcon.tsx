import { markTone } from '@broto/tokens'
import { APPS_CATALOG } from '@broto/types'
import { Icon } from './Icon'
import { hasLogo, Logo, logoColor } from './Logo'

export function AppIcon({ app, name: nome, size = 36 }: { app: string; name: string; size?: number }) {
  const color = APPS_CATALOG.find((x) => x.id === app)?.cor ?? '#9d80f0'
  const mark = logoColor(app) ?? color
  return (
    <span
      className="icone-app"
      style={
        {
          width: size,
          height: size,
          '--cor-app': color,
          '--marca-clara': markTone(mark, color, 'claro'),
          '--marca-escura': markTone(mark, color, 'escuro'),
        } as never
      }
      aria-hidden="true"
    >
      {app === 'mcp' ? (
        <Icon name="tomada" size={size * 0.5} />
      ) : hasLogo(app) ? (
        <Logo id={app} size={Math.round(size * 0.55)} inherit />
      ) : (
        nome.charAt(0)
      )}
    </span>
  )
}
