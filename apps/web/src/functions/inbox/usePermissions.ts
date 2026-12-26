import { useAppState } from '../../client/store'

export function useProblemPermissions() {
  const accounts = useAppState((e) => !!e.painel?.permissoes.includes('chaves.ia'))
  const apps = useAppState((e) => !!e.painel?.permissoes.includes('apps.conectar'))
  return { accounts, apps }
}
