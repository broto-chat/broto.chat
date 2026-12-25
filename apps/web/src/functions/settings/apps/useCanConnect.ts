import { useEstado } from '../../../client/store'

export const useCanConnect = () => useEstado((e) => e.painel?.permissoes.includes('apps.conectar') ?? false)
