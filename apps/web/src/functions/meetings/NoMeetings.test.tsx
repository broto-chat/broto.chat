import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { NoMeetings } from './NoMeetings'

const screen = (missingEngine: string | null, canChange: boolean) =>
  renderToStaticMarkup(
    <NoMeetings missingEngine={missingEngine} canChange={canChange} inApp={false} onOpenVoice={() => {}} />,
  )

describe('empty meetings screen', () => {
  it('says the engine is missing and opens the voice setting', () => {
    const html = screen('Pick an engine.', true)
    expect(html).toContain('Voice engine missing')
    expect(html).toContain('Pick an engine.')
    expect(html).toContain('Open voice settings')
  })

  it('tells who cannot change the setting whom to ask', () => {
    const html = screen('Pick an engine.', false)
    expect(html).toContain('Ask a workspace admin')
    expect(html).not.toContain('Open voice settings')
  })

  it('stays as before when voice works', () => {
    expect(screen(null, true)).toContain('No meetings yet')
  })
})
