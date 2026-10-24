import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  adjustPlatformUserWallet,
  deletePlatformUser,
  getPlatformUserWallet,
  listPlatformUsers,
  revokePlatformUserSessions,
  updatePlatformUser,
} from '@/lib/admin-users-api'
import type { AdminOverview, PlatformUser, PlatformUserWalletDetail } from '@/lib/auth'
import { getAdminOverview, getPlatformAiUsage } from '@/lib/admin-api'

export const platformUsersQueryKey = ['platform-users'] as const

export const adminOverviewQueryKey = ['admin-overview'] as const

export function useAdminOverview(token: string | null) {
  return useQuery({
    queryKey: [...adminOverviewQueryKey, token],
    enabled: Boolean(token),
    queryFn: () => getAdminOverview(token!),
    staleTime: 30_000,
  })
}

export function usePlatformAiUsage(token: string | null) {
  return useQuery({
    queryKey: ['platform-ai-usage', token],
    enabled: Boolean(token),
    queryFn: () => getPlatformAiUsage(token!),
    staleTime: 30_000,
  })
}

export function usePlatformUsers(token: string | null) {
  return useQuery({
    queryKey: [...platformUsersQueryKey, token],
    enabled: Boolean(token),
    queryFn: () => listPlatformUsers(token!),
    staleTime: 30_000,
  })
}

export function usePlatformUserWallet(token: string | null, userId: string | null) {
  return useQuery({
    queryKey: ['platform-user-wallet', token, userId],
    enabled: Boolean(token && userId),
    queryFn: () => getPlatformUserWallet(token!, userId!),
    staleTime: 20_000,
  })
}

export function useUpdatePlatformUser(token: string | null) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({
      id,
      body,
    }: {
      id: string
      body: Parameters<typeof updatePlatformUser>[2]
    }) => updatePlatformUser(token!, id, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: platformUsersQueryKey })
      void qc.invalidateQueries({ queryKey: adminOverviewQueryKey })
    },
  })
}

export function useDeletePlatformUser(token: string | null) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deletePlatformUser(token!, id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: platformUsersQueryKey })
      void qc.invalidateQueries({ queryKey: adminOverviewQueryKey })
    },
  })
}

export function useRevokePlatformUserSessions(token: string | null) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => revokePlatformUserSessions(token!, id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: platformUsersQueryKey })
      void qc.invalidateQueries({ queryKey: adminOverviewQueryKey })
    },
  })
}

export function useAdjustPlatformUserWallet(token: string | null) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({
      userId,
      body,
    }: {
      userId: string
      body: Parameters<typeof adjustPlatformUserWallet>[2]
    }) => adjustPlatformUserWallet(token!, userId, body),
    onSuccess: (_data, { userId }) => {
      void qc.invalidateQueries({ queryKey: ['platform-user-wallet', token, userId] })
      void qc.invalidateQueries({ queryKey: adminOverviewQueryKey })
    },
  })
}

export type { AdminOverview, PlatformUser, PlatformUserWalletDetail }
