import { describe, expect, test } from 'bun:test'
import { mayGiveBaseRole } from './team'

describe('who gives a base role', () => {
  test('anyone who invites can give member', () => {
    expect(mayGiveBaseRole('member', 'member')).toBe(true)
  })

  test('admin comes only from an owner or an admin', () => {
    expect(mayGiveBaseRole('owner', 'admin')).toBe(true)
    expect(mayGiveBaseRole('admin', 'admin')).toBe(true)
    expect(mayGiveBaseRole('member', 'admin')).toBe(false)
    expect(mayGiveBaseRole(null, 'admin')).toBe(false)
  })

  test('owner comes only from an owner', () => {
    expect(mayGiveBaseRole('admin', 'owner')).toBe(false)
    expect(mayGiveBaseRole('owner', 'owner')).toBe(true)
  })
})
