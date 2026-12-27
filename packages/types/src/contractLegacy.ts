export const LEGACY_RATCHET_FILE = 'broto.catraca.json'
export const LEGACY_PERFORMANCE_FILE = 'broto.desempenho.json'
export const LEGACY_BOUNDARIES_FILE = 'broto.fronteiras.json'

export const RULE_ID_ALIASES: Record<string, string> = {
  'mascara-segredo-so-por-funcao': 'secret-mask-only-by-function',
  'erro-vira-lista-vazia': 'error-becomes-empty-list',
  'env-so-no-config': 'env-only-in-config',
  'depuracao-sem-porta': 'debugging-without-port',
  'hora-no-fuso': 'time-in-timezone',
  'caminho-de-url-decodificado': 'decoded-url-path',
  'cor-so-por-token': 'color-only-by-token',
  'movimento-so-por-token': 'motion-only-by-token',
  'controle-nativo': 'native-control',
  'sem-travessao': 'no-em-dash',
  'nome-antigo-do-repositorio': 'old-repository-name',
  'teste-do-banco-com-prazo': 'database-test-with-timeout',
  'timer-zero': 'zero-timer',
  'console-solto': 'loose-console',
  'checagem-desligada': 'check-disabled',
  'sem-any': 'no-any',
  'markdown-fora-de-docs': 'markdown-outside-docs',
  'adr-citado-no-codigo': 'adr-cited-in-code',
  'seletor-instavel': 'unstable-selector',
  'sem-useeffect': 'no-use-effect',
  'rota-fora-da-pasta': 'route-outside-folder',
  'todo-sem-dono': 'todo-without-owner',
  'sem-comentario': 'no-comment',
  'remendo-de-ordem': 'order-patch',
  'alocacao-no-quadro': 'frame-allocation',
  'arquivo-grande': 'large-file',
  'temporaria-de-teste': 'test-temporary',
  'fora-da-estrutura': 'outside-structure',
  'texto-solto': 'loose-text',
}

export const BOUNDARY_RULE_ALIASES: Record<string, string> = {}

export const MEASURE_ALIASES: Record<string, string> = {
  'abertura-ms': 'opening-ms',
  'digitacao-ms': 'typing-ms',
  'memoria-js-bytes': 'js-memory-bytes',
}

type Dict = Record<string, unknown>

const isDict = (v: unknown): v is Dict => !!v && typeof v === 'object' && !Array.isArray(v)

const lookup = (table: Record<string, string>, key: string): string | undefined =>
  Object.hasOwn(table, key) ? table[key] : undefined

function rename(raw: unknown, keys: Record<string, string>): unknown {
  if (!isDict(raw)) return raw
  const out: Dict = {}
  for (const [k, v] of Object.entries(raw)) {
    const next = lookup(keys, k) ?? k
    if (next !== k && Object.hasOwn(raw, next)) continue
    out[next] = v
  }
  return out
}

const each = (raw: unknown, fn: (item: unknown) => unknown): unknown =>
  Array.isArray(raw) ? raw.map(fn) : raw

const field = (raw: unknown, key: string, fn: (value: unknown) => unknown): unknown => {
  if (!isDict(raw) || raw[key] === undefined) return raw
  return { ...raw, [key]: fn(raw[key]) }
}

const RULE_TYPES: Record<string, string> = { conteudo: 'content', arquivo: 'file', linhas: 'lines' }

export const normalizeRuleId = (id: unknown): unknown =>
  typeof id === 'string' ? (lookup(RULE_ID_ALIASES, id) ?? id) : id

export function normalizeTarget(raw: unknown): unknown {
  return rename(raw, { papel: 'role', nome: 'name', rotulo: 'label', acao: 'action', texto: 'text' })
}

function normalizeRule(raw: unknown): unknown {
  let rule = rename(raw, {
    padrao: 'pattern',
    tipo: 'type',
    limite: 'limit',
    arquivos: 'files',
    mensagem: 'message',
    exemplos: 'examples',
  })
  rule = field(rule, 'id', normalizeRuleId)
  rule = field(rule, 'type', (t) => (typeof t === 'string' ? (lookup(RULE_TYPES, t) ?? t) : t))
  return field(rule, 'examples', (e) => rename(e, { casa: 'matches', naoCasa: 'nonMatches' }))
}

const normalizeProofs = (raw: unknown): unknown => {
  const proofs = rename(raw, {
    construir: 'build',
    iniciar: 'start',
    endereco: 'address',
    funcoes: 'functions',
    antesDeAbrir: 'beforeOpening',
  })
  return field(proofs, 'address', (a) => (typeof a === 'string' ? a.replace('{rota}', '{route}') : a))
}

const normalizeEnvironment = (raw: unknown): unknown =>
  field(rename(raw, { preparar: 'prepare' }), 'prepare', (steps) =>
    each(steps, (s) => rename(s, { nome: 'name', confere: 'check', instala: 'install' })),
  )

export function normalizeContract(raw: unknown): unknown {
  let c = rename(raw, {
    versao: 'version',
    portoes: 'gates',
    regras: 'rules',
    catraca: 'ratchet',
    mapa: 'map',
    desempenho: 'performance',
    provas: 'proofs',
    confianca: 'confidence',
    ambiente: 'environment',
  })
  c = field(c, 'gates', (g) =>
    each(g, (x) => rename(x, { nome: 'name', comando: 'command', segundos: 'seconds' })),
  )
  c = field(c, 'rules', (r) => each(r, normalizeRule))
  c = field(c, 'proofs', normalizeProofs)
  c = field(c, 'confidence', (x) => rename(x, { nivel: 'level' }))
  return field(c, 'environment', normalizeEnvironment)
}

export function normalizeRatchet(raw: unknown, aliases: Record<string, string> = RULE_ID_ALIASES): unknown {
  if (!isDict(raw)) return raw
  const out: Dict = {}
  for (const [id, files] of Object.entries(raw)) {
    const next = lookup(aliases, id) ?? id
    out[next] = isDict(out[next]) && isDict(files) ? { ...files, ...out[next] } : files
  }
  return out
}

const normalizeMeasures = (raw: unknown): unknown => {
  if (!isDict(raw)) return raw
  const out: Dict = {}
  for (const [id, m] of Object.entries(raw)) {
    const next = lookup(MEASURE_ALIASES, id) ?? id
    if (next !== id && Object.hasOwn(raw, next)) continue
    out[next] = rename(m, { referencia: 'reference', folga: 'slack' })
  }
  return out
}

export function normalizePerformance(raw: unknown): unknown {
  let p = rename(raw, {
    versao: 'version',
    rodadas: 'rounds',
    abertura: 'opening',
    conversaLonga: 'longConversation',
    medidas: 'measures',
    ambientes: 'environments',
  })
  p = field(p, 'opening', (o) =>
    field(rename(o, { rota: 'route', pronta: 'ready' }), 'ready', normalizeTarget),
  )
  p = field(p, 'longConversation', (o) =>
    field(rename(o, { rota: 'route', campo: 'field', teclas: 'keys' }), 'field', normalizeTarget),
  )
  p = field(p, 'bundle', (b) => rename(b, { construir: 'build', pasta: 'folder' }))
  p = field(p, 'measures', normalizeMeasures)
  return field(p, 'environments', (envs) => {
    if (!isDict(envs)) return envs
    return Object.fromEntries(
      Object.entries(envs).map(([name, e]) => [
        name,
        field(rename(e, { aviso: 'warning', medidas: 'measures' }), 'measures', normalizeMeasures),
      ]),
    )
  })
}

const normalizeStep = (raw: unknown): unknown => {
  if (!isDict(raw)) return raw
  const step = { ...raw }
  for (const k of ['clicar', 'esperar', 'em']) if (step[k] !== undefined) step[k] = normalizeTarget(step[k])
  return step
}

export function normalizeMap(raw: unknown): unknown {
  return field(raw, 'funcoes', (fns) =>
    each(fns, (f) =>
      field(f, 'pilotagem', (p) => {
        let piloting = field(p, 'passos', (steps) => each(steps, normalizeStep))
        piloting = field(piloting, 'efeito', (e) => field(e, 'ver', (v) => each(v, normalizeTarget)))
        return piloting
      }),
    ),
  )
}
