import { expect, test } from 'bun:test'
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '../packages/types/src/temporary'

// A release is only published with the Mac files in it (docs/verificar-lancamento.md).
interface Job {
  if?: string
  needs?: string[]
  'continue-on-error'?: boolean
  steps: { run?: string; env?: Record<string, string>; 'working-directory'?: string }[]
}
const workflow = Bun.YAML.parse(
  readFileSync(join(import.meta.dir, '..', '.github', 'workflows', 'lancamento.yml'), 'utf8'),
) as { jobs: Record<string, Job> }
const { mac, finaliza } = workflow.jobs as { mac: Job; finaliza: Job }
const step = finaliza.steps[0] as Job['steps'][number]

function finish(macResult: string, publishMacResult: string) {
  const dir = temporaryFolder('broto-release-')
  const calls = join(dir, 'gh.log')
  const summary = join(dir, 'summary.md')
  writeFileSync(calls, '')
  writeFileSync(summary, '')
  writeFileSync(join(dir, 'gh'), `#!/bin/sh\necho "$@" >> "${calls}"\n`)
  chmodSync(join(dir, 'gh'), 0o755)
  const r = Bun.spawnSync(['bash', '-e', '-c', step.run ?? ''], {
    env: {
      PATH: `${dir}:${process.env.PATH}`,
      MAC: macResult,
      PUBLICA_MAC: publishMacResult,
      GITHUB_REF_NAME: 'v9.9.9',
      GITHUB_REPOSITORY: 'owner/repo',
      GITHUB_STEP_SUMMARY: summary,
    },
  })
  return {
    code: r.exitCode,
    out: r.stdout.toString(),
    summary: readFileSync(summary, 'utf8'),
    gh: readFileSync(calls, 'utf8').trim(),
  }
}

test('the Mac job can fail the run and finaliza waits for both Mac jobs', () => {
  expect(mac['continue-on-error']).toBeUndefined()
  expect(finaliza.needs).toEqual(['mac', 'publica', 'publica-mac'])
  expect(finaliza.if).toContain('always()')
  expect(step.env?.MAC).toMatch(/needs\.mac\.result/)
  expect(step.env?.PUBLICA_MAC).toMatch(/needs\.publica-mac\.result/)
})

test.each([
  ['failure', 'skipped'],
  ['cancelled', 'skipped'],
  ['skipped', 'skipped'],
  ['success', 'failure'],
  ['success', 'cancelled'],
])('mac %s and publica-mac %s keep the draft and explain what to do', (macResult, publishResult) => {
  const r = finish(macResult, publishResult)
  expect(r.code).toBe(1)
  expect(r.gh).toBe('')
  for (const text of [r.out, r.summary]) {
    expect(text).toContain(`mac: ${macResult}, publica-mac: ${publishResult}`)
    expect(text).toContain("'Re-run failed jobs'")
  }
})

test('with the Mac files in, the draft is published', () => {
  const r = finish('success', 'success')
  expect(r.code).toBe(0)
  expect(r.gh).toBe('release edit v9.9.9 --repo owner/repo --draft=false')
})

test('every script the release calls exists where the step runs it', () => {
  const root = join(import.meta.dir, '..')
  const calls = Object.entries(workflow.jobs).flatMap(([job, { steps }]) =>
    steps.flatMap((s) =>
      [...(s.run ?? '').matchAll(/\b(?:bun(?: run)?|sh) ([\w./-]+\.(?:ts|sh))\b/g)].map((m) => ({
        job,
        path: join(s['working-directory'] ?? '', m[1] as string),
      })),
    ),
  )
  expect(calls.map((c) => c.path)).toContain('apps/desktop/scripts/installers.ts')
  expect(calls.filter((c) => !existsSync(join(root, c.path)))).toEqual([])
})
