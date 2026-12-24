import { APPS_CATALOG } from '@broto/tipos'
import { Icone } from './Icone'
import { Logo, temLogo } from './Logo'

export function IconeApp({ app, nome, tamanho = 36 }: { app: string; nome: string; tamanho?: number }) {
  const cor = APPS_CATALOG.find((x) => x.id === app)?.cor ?? '#9d80f0'
  return (
    <span
      className="icone-app"
      style={{ width: tamanho, height: tamanho, '--cor-app': cor } as never}
      aria-hidden="true"
    >
      {app === 'mcp' ? (
        <Icone nome="tomada" tamanho={tamanho * 0.5} />
      ) : temLogo(app) ? (
        <Logo id={app} tamanho={Math.round(tamanho * 0.55)} />
      ) : (
        nome.charAt(0)
      )}
    </span>
  )
}
