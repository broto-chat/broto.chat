import { expect, test } from 'bun:test'
import { contrast, dark, lightMode } from '@broto/tokens'
import { APPS_CATALOG } from '@broto/types'
import { renderToStaticMarkup } from 'react-dom/server'
import { AppIcon } from './AppIcon'

const over = (tint: string, base: string) => {
  const channel = (hex: string, i: number) => Number.parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)
  return `#${[0, 1, 2]
    .map((i) => Math.round(channel(tint, i) * 0.16 + channel(base, i) * 0.84))
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`
}

const themes = [
  { name: 'light', variable: '--marca-clara', card: lightMode.superficie },
  { name: 'dark', variable: '--marca-escura', card: dark.superficie },
]

test('every catalog icon reads against its tile and card in both themes', () => {
  const faint: string[] = []
  for (const app of APPS_CATALOG) {
    const html = renderToStaticMarkup(<AppIcon app={app.id} nome={app.nome} />)
    for (const theme of themes) {
      const mark = html.match(new RegExp(`${theme.variable}:(#[0-9a-f]{6})`, 'i'))?.[1]
      const worst = mark ? Math.min(contrast(mark, theme.card), contrast(mark, over(app.cor, theme.card))) : 0
      if (worst < 3) faint.push(`${app.id} ${theme.name} ${worst.toFixed(2)}`)
    }
    expect(html).not.toMatch(/fill="#/)
  }
  expect(faint).toEqual([])
})

test('a brand color that already reads is kept', () => {
  const html = renderToStaticMarkup(<AppIcon app="stripe" nome="Stripe" />)
  expect(html).toContain('--marca-clara:#635bff')
})
