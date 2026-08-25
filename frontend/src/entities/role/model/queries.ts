import { useQuery } from '@tanstack/react-query'
import { rolesApi } from '../api/roles-api'

export const roleKeys = {
  all: ['roles'] as const,
  catalog: () => ['roles', 'catalog'] as const,
}

export function useRoles() {
  return useQuery({
    queryKey: roleKeys.all,
    queryFn: ({ signal }) => rolesApi.list(signal),
  })
}

// Каталог разделов и операций. Меняется только вместе с кодом бэкенда, поэтому
// перезапрашивать его в течение сессии незачем.
export function usePermissionCatalog() {
  return useQuery({
    queryKey: roleKeys.catalog(),
    queryFn: ({ signal }) => rolesApi.catalog(signal),
    staleTime: Infinity,
  })
}
