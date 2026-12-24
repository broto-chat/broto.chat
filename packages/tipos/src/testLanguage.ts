import { afterAll, beforeAll } from 'bun:test'
import { criaTradutor, IDIOMA_PADRAO, registraTradutor } from './i18n'
import { catalogosDoTipos } from './textos'

const registra = (idioma: 'en' | 'pt-BR') => {
  const t = criaTradutor<string>(catalogosDoTipos, idioma)
  registraTradutor({ t: t.t, plural: t.plural, idioma: () => idioma })
}

export function usaIdiomaNosTestes(idioma: 'en' | 'pt-BR') {
  beforeAll(() => registra(idioma))
  afterAll(() => registra(IDIOMA_PADRAO as 'en'))
}
