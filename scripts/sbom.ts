type Input = [string, ...unknown[]]
export type Lock = { packages: Record<string, Input> }

type Componente = {
  type: 'library'
  'bom-ref': string
  name: string
  version: string
  purl: string
  hashes?: { alg: 'SHA-512'; content: string }[]
}

export function separar(id: string): [string, string] {
  const i = id.lastIndexOf('@')
  if (i <= 0) return [id, '']
  return [id.slice(0, i), id.slice(i + 1)]
}

export function purl(name: string, version: string): string {
  return `pkg:npm/${name.replaceAll('@', '%40')}@${encodeURIComponent(version)}`
}

export function componentes(lock: Lock): Componente[] {
  const seen = new Map<string, Componente>()
  for (const input of Object.values(lock.packages)) {
    const [name, version] = separar(String(input[0]))
    if (!version || /^(workspace|link|file|git|github):/.test(version)) continue
    const ref = purl(name, version)
    if (seen.has(ref)) continue
    const c: Componente = { type: 'library', 'bom-ref': ref, name: name, version: version, purl: ref }
    const integ = input.find((x) => typeof x === 'string' && x.startsWith('sha512-'))
    if (typeof integ === 'string') {
      c.hashes = [{ alg: 'SHA-512', content: Buffer.from(integ.slice(7), 'base64').toString('hex') }]
    }
    seen.set(ref, c)
  }
  return [...seen.values()].sort((a, b) => a['bom-ref'].localeCompare(b['bom-ref']))
}

export function gerarSbom(lock: Lock, version: string, now: Date) {
  return {
    bomFormat: 'CycloneDX',
    specVersion: '1.5',
    version: 1,
    metadata: {
      timestamp: now.toISOString(),
      tools: { components: [{ type: 'application', name: 'broto-chat/scripts/sbom.ts' }] },
      component: {
        type: 'application',
        'bom-ref': 'broto-chat',
        name: 'broto-chat',
        version: version,
        licenses: [{ license: { id: 'AGPL-3.0-only' } }],
      },
    },
    components: componentes(lock),
  }
}

if (import.meta.main) {
  const output = process.argv[2] ?? 'broto-chat.cdx.json'
  const root = `${import.meta.dir}/..`
  const lock = (await import(`${root}/bun.lock`)).default as Lock
  const { version } = await Bun.file(`${root}/package.json`).json()
  const sbom = gerarSbom(lock, version, new Date())
  await Bun.write(output, `${JSON.stringify(sbom, null, 2)}\n`)
  console.log(`SBOM with ${sbom.components.length} components in ${output}`)
}
