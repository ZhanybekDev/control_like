import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useToast } from '@/shared/ui'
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
  successTitle: string,
) {
  const qc = useQueryClient()
  const { toast } = useToast()
  const { t } = useTranslation()
  return useMutation<EmploymentContract | void, Error, TVariables>({
    mutationFn,
    onSuccess: () => {
      toast({ title: successTitle })
      return qc.invalidateQueries({ queryKey: contractKeys.all })
    },
    onError: (error) => {
      toast({
        title: t('contracts.toast.error'),
        description: error.message,
        variant: 'destructive',
      })
    },
  })
}

export function useCreateContract() {
  const { t } = useTranslation()
  return useContractMutation<CreateContractPayload>(
    (payload) => contractsApi.create(payload),
    t('contracts.toast.created'),
  )
}

export function useUpdateContract() {
  const { t } = useTranslation()
  return useContractMutation<{ id: number; payload: UpdateContractPayload }>(
    ({ id, payload }) => contractsApi.update(id, payload),
    t('contracts.toast.updated'),
  )
}

export function useUpdateAndExtendContract() {
  const { t } = useTranslation()
  return useContractMutation<{
    id: number
    update: UpdateContractPayload
    extension: ExtendContractPayload
  }>(
    async ({ id, update, extension }) => {
      await contractsApi.update(id, update)
      return contractsApi.extend(id, extension)
    },
    t('contracts.toast.extended'),
  )
}

export function useTerminateContract() {
  const { t } = useTranslation()
  return useContractMutation<{ id: number; payload: TerminateContractPayload }>(
    ({ id, payload }) => contractsApi.terminate(id, payload),
    t('contracts.toast.terminated'),
  )
}

export function useDeleteContract() {
  const { t } = useTranslation()
  return useContractMutation<number>(
    (id) => contractsApi.remove(id),
    t('contracts.toast.deleted'),
  )
}
