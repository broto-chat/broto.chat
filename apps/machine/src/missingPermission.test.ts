import { describe, expect, test } from 'bun:test'
import { isAccessibilityRefusal, MissingPermission, permissionOf } from './missingPermission'

describe('MissingPermission', () => {
  test('the reply carries which macOS permission is missing', () => {
    expect(permissionOf(new MissingPermission('acessibilidade'))).toBe('acessibilidade')
    expect(permissionOf(new MissingPermission('tela'))).toBe('tela')
    expect(permissionOf(new Error('any other failure'))).toBeUndefined()
  })

  test('osascript refusals are read as missing Accessibility', () => {
    expect(isAccessibilityRefusal('osascript is not allowed assistive access. (-25211)')).toBe(true)
    expect(isAccessibilityRefusal('execution error: (-1719)')).toBe(true)
    expect(isAccessibilityRefusal('syntax error')).toBe(false)
  })

  test('the message still explains what to do', () => {
    expect(new MissingPermission('tela').message.length).toBeGreaterThan(10)
    expect(new MissingPermission('acessibilidade').message).not.toBe(new MissingPermission('tela').message)
  })
})
