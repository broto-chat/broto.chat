import { expect, test } from 'bun:test'
import { CATEGORIAS_APP, LIMITE_INDICE_DE_APP, LIMITE_USO_DE_APP } from './apps'
import { CATALOGO_APPS } from './catalogoApps'
import { criaTradutor, registraTradutor } from './i18n'
import { catalogosDoTipos } from './textos'

test('todo app do catálogo tem guia curto, numa linha e sem travessão', () => {
  for (const a of CATALOGO_APPS) {
    const { indice, uso } = a.guia
    expect({ app: a.id, indice: indice.trim().length > 0 }).toEqual({ app: a.id, indice: true })
    expect({ app: a.id, uso: uso.trim().length > 0 }).toEqual({ app: a.id, uso: true })
    expect({ app: a.id, tamanho: indice.length <= LIMITE_INDICE_DE_APP }).toEqual({
      app: a.id,
      tamanho: true,
    })
    expect({ app: a.id, tamanho: uso.length <= LIMITE_USO_DE_APP }).toEqual({ app: a.id, tamanho: true })
    expect({ app: a.id, linha: /[\r\n]/.test(indice) }).toEqual({ app: a.id, linha: false })
    expect({ app: a.id, travessao: /—/.test(indice + uso) }).toEqual({ app: a.id, travessao: false })
  }
})

test('nenhum endereço do catálogo liga todos os grupos de ferramentas', () => {
  for (const a of CATALOGO_APPS) {
    for (const u of [a.url, ...(a.enderecos ?? []).map((e) => e.url)]) {
      expect({ app: a.id, url: u, tudo: /toolsets=all/i.test(u) }).toEqual({ app: a.id, url: u, tudo: false })
    }
  }
})

test('todo app do catálogo aponta para uma documentação https', () => {
  for (const a of CATALOGO_APPS)
    expect({ app: a.id, docs: a.docs.startsWith('https://') }).toEqual({ app: a.id, docs: true })
})

test('o catálogo muda de idioma com a tela', () => {
  const github = CATALOGO_APPS.find((a) => a.id === 'github')
  expect(github?.descricao).toBe('Issues, pull requests, code and Actions of your repositories.')
  registraTradutor({ ...criaTradutor<string>(catalogosDoTipos, 'pt-BR'), idioma: () => 'pt-BR' })
  try {
    expect(github?.descricao).toBe('Issues, pull requests, código e Actions dos seus repositórios.')
    expect(CATEGORIAS_APP.find((c) => c.id === 'código')?.nome).toBe('Código')
    expect(CATALOGO_APPS.find((a) => a.id === 'datadog')?.modosToken?.[0]?.rotulo).toBe('Token de acesso')
  } finally {
    registraTradutor({ ...criaTradutor<string>(catalogosDoTipos, 'en'), idioma: () => 'en' })
  }
})
