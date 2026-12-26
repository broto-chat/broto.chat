import { afterAll, expect, test } from 'bun:test'
import { config, VERSION } from '@broto/config'
import { Db } from '@broto/db'
import { createApp } from './app'
import { hashPassword } from './auth'
import { createCipher } from './cipher'
import { notesSince, versionNotes } from './versionNotes'

const db = new Db()
const { app, encerra } = createApp({
  config: config({ DATA_DIR: '/tmp/broto-notas', OLLAMA_URL: 'http://127.0.0.1:1', CADASTRO_ABERTO: 'true' }),
  db,
  cifra: await createCipher('n'.repeat(32)),
})
afterAll(() => encerra())

const request = (path: string, cookie = '', method = 'GET', body?: unknown) =>
  app.request(path, {
    method: method,
    headers: { 'content-type': 'application/json', cookie },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
const cadastra = async (email: string) =>
  (
    (
      await request('/api/account/signup', '', 'POST', { nome: 'Pessoa', email, senha: 'senha-bem-longa-1' })
    ).headers.get('set-cookie') ?? ''
  ).split(';')[0] as string
const login = async (email: string) =>
  (
    (await request('/api/account/sign-in', '', 'POST', { email, senha: 'senha-bem-longa-1' })).headers.get(
      'set-cookie',
    ) ?? ''
  ).split(';')[0] as string
const older = async (email: string) => {
  db.createPerson(email, 'Pessoa', await hashPassword('senha-bem-longa-1'))
  return login(email)
}

test('the version in use has notes', () => {
  expect(versionNotes(VERSION).length).toBeGreaterThan(0)
  expect(versionNotes('9.9.9')).toEqual([])
})

test('notes of the current version: no login 401; after seeing, only who saw is marked as seen', async () => {
  expect((await request('/api/account/release-notes')).status).toBe(401)
  const ana = await older('ana@x.com')
  const bia = await older('bia@x.com')
  const before = (await (await request('/api/account/release-notes', ana)).json()) as {
    versao: string
    notas: string[]
    visto: boolean
  }
  expect(before).toMatchObject({ versao: VERSION, visto: false })
  expect(before.notas.length).toBeGreaterThan(0)
  expect((await request('/api/account/release-notes/viewed', ana, 'POST')).status).toBe(200)
  expect((await request('/api/account/release-notes/viewed', ana, 'POST')).status).toBe(200) // repetir não quebra
  expect(
    ((await (await request('/api/account/release-notes', ana)).json()) as { visto: boolean }).visto,
  ).toBe(true)
  expect(
    ((await (await request('/api/account/release-notes', bia)).json()) as { visto: boolean }).visto,
  ).toBe(false)
}, 30_000)

const NOTES = { '0.1.0': ['a'], '0.2.0': ['b'], '0.2.1': ['c'], '0.3.0': ['d'] }
const STEPS = {
  '0.2.0': [{ tipo: 'servidor', texto: 'Atualize o servidor para a 0.2.0.' }],
  '0.2.1': [{ tipo: 'chave', texto: 'Cole de novo a chave SSH.', ir: 'ajustes/cofre' }],
  '0.3.0': [{ tipo: 'servidor', texto: 'Atualize o servidor para a 0.3.0.' }],
}

test('whoever skipped versions sees the notes of all, newest to oldest', () => {
  expect(notesSince('0.1.0', '0.3.0', NOTES, STEPS).versoes).toEqual([
    { versao: '0.3.0', notas: ['d'] },
    { versao: '0.2.1', notas: ['c'] },
    { versao: '0.2.0', notas: ['b'] },
  ])
})

test('new person sees only the current version', () => {
  expect(notesSince(null, '0.2.1', NOTES, STEPS).versoes).toEqual([{ versao: '0.2.1', notas: ['c'] }])
})

test('steps of the same type keep only the newest version one', () => {
  expect(notesSince('0.1.0', '0.3.0', NOTES, STEPS).passos).toEqual([
    { tipo: 'servidor', texto: 'Atualize o servidor para a 0.3.0.' },
    { tipo: 'chave', texto: 'Cole de novo a chave SSH.', ir: 'ajustes/cofre' },
  ])
})

test('version later than the current does not enter', () => {
  expect(notesSince('0.2.0', '0.2.1', NOTES, STEPS).versoes.map((v) => v.versao)).toEqual(['0.2.1'])
})

test('the route gathers the versions the person has not seen', async () => {
  const cris = await older('cris@x.com')
  const r = (await (await request('/api/account/release-notes', cris)).json()) as {
    desde: string | null
    versoes: { versao: string }[]
    passos: unknown[]
  }
  expect(r.desde).toBeNull()
  expect(r.versoes.map((v) => v.versao)).toEqual([VERSION])
  expect(Array.isArray(r.passos)).toBe(true)
}, 30_000)

test('a new account has nothing to catch up on, also after signing in again', async () => {
  const seen = async (cookie: string) =>
    ((await (await request('/api/account/release-notes', cookie)).json()) as { visto: boolean }).visto
  expect(await seen(await cadastra('dora@x.com'))).toBe(true)
  expect(await seen(await login('dora@x.com'))).toBe(true)
}, 30_000)
