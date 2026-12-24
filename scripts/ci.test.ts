import { describe, expect, test } from 'bun:test'
import { join } from 'node:path'

const workflow = await Bun.file(join(import.meta.dir, '../.github/workflows/ci.yml')).text()

describe('ci workflow', () => {
  test('cancels a run in progress only on pull requests', () => {
    expect(workflow).toContain('group: ci-${{ github.ref }}\n')
    expect(workflow).toContain("cancel-in-progress: ${{ github.event_name == 'pull_request' }}\n")
  })
})
