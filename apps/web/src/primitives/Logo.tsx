import { type Mark, SVG_MARKS } from './marks'

const si = SVG_MARKS

const MARKS: Record<string, Mark> = {
  github: si.github,
  notion: si.notion,
  linear: si.linear,
  atlassian: si.atlassian,
  asana: si.asana,
  sentry: si.sentry,
  stripe: si.stripe,
  paypal: si.paypal,
  square: si.square,
  clickup: si.clickup,
  miro: si.miro,
  coda: si.coda,
  typeform: si.typeform,
  zapier: si.zapier,
  hubspot: si.hubspot,
  intercom: si.intercom,
  vercel: si.vercel,
  netlify: si.netlify,
  supabase: si.supabase,
  neon: si.neon,
  prisma: si.prisma,
  render: si.render,
  buildkite: si.buildkite,
  pagerduty: si.pagerduty,
  postman: si.postman,
  posthog: si.posthog,
  excalidraw: si.excalidraw,
  drawio: si.diagramsdotnet,
  huggingface: si.huggingface,
  'claude-code': si.claude,
  claude: si.claude,
  anthropic: si.anthropic,
  ollama: si.ollama,
  lmstudio: si.lmstudio,
  openrouter: si.openrouter,
}

export const hasLogo = (id: string) => id in MARKS

function dark(hex: string) {
  const n = Number.parseInt(hex, 16)
  const r = (n >> 16) & 255
  const g = (n >> 8) & 255
  const b = n & 255
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 60
}

export const logoColor = (id: string) => {
  const m = MARKS[id]
  return m && !dark(m.hex) ? `#${m.hex}` : null
}

export function Logo({ id, tamanho = 18, inherit }: { id: string; tamanho?: number; inherit?: boolean }) {
  const m = MARKS[id]
  if (!m) return null
  return (
    <svg
      role="img"
      aria-hidden="true"
      viewBox="0 0 24 24"
      width={tamanho}
      height={tamanho}
      fill={inherit ? 'currentColor' : (logoColor(id) ?? 'currentColor')}
    >
      <path d={m.path} />
    </svg>
  )
}
