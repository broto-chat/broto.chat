export {
  explain as descreve,
  interpret as interpreta,
  next as proxima,
  validate as valida,
} from '@broto/tipos/cron'
export { Apps, type Cofre, type OpcoesApps, STDIO_DESLIGADO, segredosDaConexao } from './apps'
export * from './barra'
export { type EscolhaDeConta, type OpcoesContas, provedorComContas } from './contas'
export { buscaSegura, enderecoPrivado, type OpcoesRede } from './destinoSeguro'
export { type CodigoErroConta, ErroDeConta } from './erroDeConta'
export { acessoNoMotor, aplicaReducoes, escopoDoMotor } from './escopo'
export { acaoDe, camadasDe, disponiveis, FERRAMENTAS, ferramenta } from './ferramentas'
export { caminhoDoAnexo, dentro, pastaDoAgente } from './ferramentas/comum'
export { nomeDeHabilidade } from './ferramentas/memoria'
export { nomeDeSlug, slugLivre } from './ferramentas/wiki'
export { aplicaItem } from './gestao/aplica'
export {
  type Autor,
  confereDados,
  confereItem,
  type GanchosGestao,
  permissoesDaPessoa,
} from './gestao/confere'
export { confereDesfazer, desfaz, permissaoParaDesfazer, resumoMudanca } from './gestao/desfaz'
export {
  ErroHabilidade,
  type FerramentaDaHabilidade,
  type HabilidadeDaExecucao,
  habilidadeDaExecucao,
  instrucaoDaExecucao,
  MAX_PASSOS_HABILIDADE,
} from './habilidadeDaExecucao'
export type { Chamada, Pedido, Provedor, Resposta, Turno } from './historico'
export {
  type Achado,
  consultaFts,
  type Embeddings,
  fundeRankings,
  IndiceFts,
  IndiceHibrido,
  type IndiceMemoria,
  IndiceVetores,
  type ItemIndice,
} from './indiceMemoria'
export { Motor } from './motor'
export type { OpcoesMotor } from './motor/base'
export { linhaDeAnexos } from './motor/contexto'
export { ErroDecisao, type EstadoDoTime, type ResultadoParada, type SituacaoDoTime } from './motor/controle'
export type { PonteDaExecucao } from './ponteSobDemanda'
export { demo } from './provedores/demo'
export { type LeituraLaco, lerLaco } from './remotoGithub'
export {
  avisoDeHardware,
  type Capacidade,
  descobreRuntimes,
  estimaRamGb,
  type ModeloLocal,
  type RuntimeLocal,
  testaCapacidade,
} from './runtimesLocais'
export { hashDoGancho, novoGancho } from './vigias'
export { aplicaDecisao, type ResumoZeladoria, Zeladoria } from './zeladoriaMotor'
export { rodaNaPastaDoAgente } from './zeladoriaPasta'
