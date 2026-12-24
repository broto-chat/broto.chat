export interface Passo {
  texto: string
  estado: 'feito' | 'rodando' | 'falhou' | 'esperando'
  em: number
  busca?: { consulta: string; liberadas: { nome: string; app: string }[] }
  kit?: { carregadas: number; sobDemanda: number }
  ferramenta?: string
}
