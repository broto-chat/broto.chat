export {
  explain as descreve,
  interpret as interpreta,
  next as proxima,
  validate as valida,
} from '@broto/types/cron'
export { AccountError as ErroDeConta, type AccountErrorCode as CodigoErroConta } from './accountError'
export {
  type AccountChoice as EscolhaDeConta,
  type AccountOptions as OpcoesContas,
  providerWithAccounts as provedorComContas,
} from './accounts'
export {
  Apps,
  type AppsOptions as OpcoesApps,
  connectionSecrets as segredosDaConexao,
  DISABLED_STDIO as STDIO_DESLIGADO,
  signInState,
  startedSignIn,
  type Vault as Cofre,
} from './apps'
export * from './bar'
export { brake } from './brake'
export { coreTranslator } from './catalogs/core'
export type { RunBridge as PonteDaExecucao } from './demandUnderBridge'
export { DOCUMENT_COMMAND, runDocumentReader } from './documentProcess'
export { Engine as Motor } from './engine'
export type { EngineMachines as MaquinasDoMotor, EngineOptions as OpcoesMotor } from './engine/base'
export { attachmentLine as linhaDeAnexos } from './engine/context'
export {
  DecisionError as ErroDecisao,
  type StopResult as ResultadoParada,
  type TeamSituation as SituacaoDoTime,
  type TeamState as EstadoDoTime,
} from './engine/control'
export { wholeReply } from './engine/cutReply'
export {
  applyDecision as aplicaDecisao,
  Housekeeping as Zeladoria,
  type HousekeepingSummary as ResumoZeladoria,
} from './engineHousekeeping'
export { runAgentInFolder as rodaNaPastaDoAgente } from './folderHousekeeping'
export type {
  Call as Chamada,
  Provider as Provedor,
  RequestRecord as Pedido,
  ResponseRecord as Resposta,
  Turn as Turno,
} from './history'
export {
  type Capacity as Capacidade,
  discoverRuntimes as descobreRuntimes,
  estimateRamGb as estimaRamGb,
  hardwareNotice as avisoDeHardware,
  type LocalModel as ModeloLocal,
  type RuntimeLocal,
  testCapacity as testaCapacidade,
} from './localRuntimes'
export { applyItem as aplicaItem } from './management/apply'
export {
  type Author as Autor,
  checkData as confereDados,
  checkItem as confereItem,
  type ManagementHooks as GanchosGestao,
  mayTeach,
  personPermissions as permissoesDaPessoa,
  routineLimit,
  routineLimitAfterEdit,
  teachesManager,
} from './management/check'
export {
  checkUndo as confereDesfazer,
  permissionForUndo as permissaoParaDesfazer,
  summaryChange as resumoMudanca,
  undo as desfaz,
} from './management/undo'
export {
  type Embeddings,
  FtsIndex as IndiceFts,
  ftsQuery as consultaFts,
  HybridIndex as IndiceHibrido,
  type IndexItem as ItemIndice,
  type MemoryIndex as IndiceMemoria,
  type MemoryIndexFinding as Achado,
  mergeRankings as fundeRankings,
  VectorIndex as IndiceVetores,
} from './memoryIndex'
export { demo } from './providers/demo'
export { type LoopReading as LeituraLaco, readLoop as lerLaco } from './remoteGithub'
export {
  MAX_SKILL_STEPS as MAX_PASSOS_HABILIDADE,
  type RunSkill as HabilidadeDaExecucao,
  runInstruction as instrucaoDaExecucao,
  runSkill as habilidadeDaExecucao,
  SkillError as ErroHabilidade,
  type SkillTool as FerramentaDaHabilidade,
} from './runSkill'
export {
  type NetworkOptions as OpcoesRede,
  privateAddress as enderecoPrivado,
  safeSearch as buscaSegura,
} from './safeDestination'
export {
  applyReductions as aplicaReducoes,
  engineAccess as acessoNoMotor,
  engineScope as escopoDoMotor,
} from './scope'
export {
  actionOf as acaoDe,
  available as disponiveis,
  layersOf as camadasDe,
  TOOLS as FERRAMENTAS,
  tool as ferramenta,
} from './tools'
export {
  agentFolder as pastaDoAgente,
  attachmentPath as caminhoDoAnexo,
  inside as dentro,
} from './tools/common'
export { skillName as nomeDeHabilidade } from './tools/memory'
export { freeSlug as slugLivre, slugName as nomeDeSlug } from './tools/wiki'
export { hookHash as hashDoGancho, newHook as novoGancho } from './watchers'
