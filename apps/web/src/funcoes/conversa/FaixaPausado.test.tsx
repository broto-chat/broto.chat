import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { PausedBannerView, type ResumeStatus, resumeAgent } from './FaixaPausado'

const html = (status: ResumeStatus) =>
  renderToStaticMarkup(<PausedBannerView name="Ana" status={status} onResume={() => {}} />)

async function statuses(request: () => Promise<unknown>) {
  const seen: ResumeStatus[] = []
  await resumeAgent(request, (status) => seen.push(status))
  return seen
}

describe('turning a paused agent back on', () => {
  test('a refused request ends as failed', async () => {
    expect(await statuses(() => Promise.reject(new Error('offline')))).toEqual(['sending', 'failed'])
  })
  test('an accepted request ends without error', async () => {
    expect(await statuses(async () => {})).toEqual(['sending', 'idle'])
  })
  test('the failure shows the error and keeps the button to try again', () => {
    const failed = html('failed')
    expect(failed).toContain('role="alert"')
    expect(failed).toContain('Could not turn it back on. Try again.')
    expect(failed).toContain('Turn back on')
    expect(failed).not.toContain('disabled')
    expect(html('idle')).not.toContain('role="alert"')
  })
})
