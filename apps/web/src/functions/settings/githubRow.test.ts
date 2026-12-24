import { describe, expect, test } from 'bun:test'
import { githubRow } from './githubRow'

describe('github app row in the apps list', () => {
  test('installed or unknown has no row', () => {
    expect(githubRow(undefined)).toBeNull()
    expect(githubRow('instalado')).toBeNull()
  })

  test('not created asks to create', () => {
    expect(githubRow('nao_criado')).toEqual({
      status: 'settings.apps.github.notCreated',
      action: 'settings.apps.github.create',
      tone: 'atencao',
    })
  })

  test('created asks to install', () => {
    expect(githubRow('criado')).toEqual({
      status: 'settings.apps.github.needsInstall',
      action: 'settings.apps.github.install',
      tone: 'atencao',
    })
  })

  test('error says there is a problem and never asks to create again', () => {
    expect(githubRow('erro')).toEqual({
      status: 'settings.github.badge.problem',
      action: 'settings.apps.github.fix',
      tone: 'erro',
    })
  })
})
