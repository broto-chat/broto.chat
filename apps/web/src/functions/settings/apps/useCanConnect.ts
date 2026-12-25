import { useAppState } from '../../../client/store'

export const useCanConnect = () => useAppState((e) => e.painel?.permissoes.includes('apps.conectar') ?? false)
