import { useMutation, useQueryClient } from '@tanstack/react-query'
import { contractsApi } from '../api/contracts-api'
import { contractKeys } from './queries'
import type {
  CreateContractPayload,
  ExtendContractPayload,
  EmploymentContract,
  TerminateContractPayload,
  UpdateContractPayload,
} from './types'

// Любая правка реестра меняет и собственный контракт кадровика, если он завёл
// его себе, — поэтому сбрасываются обе ветки ключа разом.
function useContractMutation<TVariables>(
  mutationFn: (variables: TVariables) => Promise<EmploymentContract | void>,
) {
  const qc = useQueryClient()
  return useMutation<EmploymentContract | void, Error, TVariables>({
    mutationFn,
    onSuccess: () => qc.invalidateQueries({ queryKey: contractKeys.all }),
  })
}

export function useCreateContract() {
  return useContractMutation<CreateContractPayload>((payload) =>
    contractsApi.create(payload),
  )
}

export function useUpdateContract() {
  return useContractMutation<{ id: number; payload: UpdateContractPayload }>(
    ({ id, payload }) => contractsApi.update(id, payload),
  )
}

export function useExtendContract() {
  return useContractMutation<{ id: number; payload: ExtendContractPayload }>(
    ({ id, payload }) => contractsApi.extend(id, payload),
  )
}

export function useTerminateContract() {
  return useContractMutation<{ id: number; payload: TerminateContractPayload }>(
    ({ id, payload }) => contractsApi.terminate(id, payload),
  )
}

export function useDeleteContract() {
  return useContractMutation<number>((id) => contractsApi.remove(id))
}
