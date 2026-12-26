import { expect, test } from 'bun:test'
import { noticeRoute } from './noticeRoute'

test('tapping the notice opens the right screen', () => {
  expect(noticeRoute('/w/ws1/c/conv9')).toBe('/conversation/conv9')
  expect(noticeRoute('/w/ws1/inbox')).toBe('/inbox')
  expect(noticeRoute('/w/ws1/caixa')).toBe('/inbox')
  expect(noticeRoute('/w/ws1/library')).toBe('/')
  expect(noticeRoute('/w/ws1/biblioteca')).toBe('/')
  expect(noticeRoute('https://outro.site/w/x/c/y')).toBe('/')
  expect(noticeRoute(undefined)).toBe('/')
})
