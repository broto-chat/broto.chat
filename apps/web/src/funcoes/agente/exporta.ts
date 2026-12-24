import type { Agent as Ag } from '@broto/types'
import { download } from '../../primitivas/download'

export function exportaAgente(a: Ag) {
  const dados = {
    formato: 'broto.chat/agente/1',
    nome: a.nome,
    funcao: a.funcao,
    cor: a.cor,
    expressao: a.expressao,
    instrucoes: a.instrucoes,
    provedor: a.provedor,
    modelo: a.modelo,
    esforco: a.esforco,
    reserva: a.reserva,
    acessos: Object.fromEntries(Object.entries(a.acessos).filter(([k]) => !k.startsWith('app:'))),
    sitesLiberados: a.sitesLiberados,
    limiteMensal: a.limiteMensal,
  }
  download(`${a.nome.toLowerCase().replace(/[^\p{L}\d]+/gu, '-')}.broto.json`, JSON.stringify(dados, null, 2))
}
