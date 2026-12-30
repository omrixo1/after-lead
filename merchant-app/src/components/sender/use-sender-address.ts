import { useQuery } from '@tanstack/react-query'

import { hasUiPermission } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { fetchWarehouses } from '@/lib/inventory-api'
import {
  defaultSenderWarehouse,
  isSenderAddressComplete,
  senderAddressQueryKey,
} from '@/lib/sender-address'
import { useQueryScope } from '@/lib/use-query-scope'

export function isSenderAddressManager(_role?: string | null): boolean {
  return hasUiPermission('settings.shipping') || hasUiPermission('settings.company')
}

export function useSenderAddressStatus() {
  const { token, user } = useAuth()
  const scope = useQueryScope()
  const manager = isSenderAddressManager()
  const enabled = Boolean(token && scope && !user?.mustChangePassword)
  const q = useQuery({
    queryKey: senderAddressQueryKey(scope),
    queryFn: async () => {
      const warehouses = await fetchWarehouses(token!)
      const warehouse = defaultSenderWarehouse(warehouses) ?? null
      return { warehouse, complete: isSenderAddressComplete(warehouse) }
    },
    enabled,
    staleTime: 30_000,
  })
  return {
    ...q,
    manager,
    complete: q.data?.complete === true,
    missing: enabled && q.data?.complete === false,
  }
}
