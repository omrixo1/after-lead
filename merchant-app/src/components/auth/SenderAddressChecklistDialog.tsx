import { useQuery } from '@tanstack/react-query'

import { useAuth } from '@/auth/auth-context'
import { SenderAddressDialog } from '@/components/sender/SenderAddressDialog'
import { fetchWarehouses } from '@/lib/inventory-api'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'

/** First login: owners must fill the warehouse sender address before using the app. */
export function SenderAddressChecklistDialog() {
  const { token, user } = useAuth()
  const scope = useQueryScope()
  const manager = user?.membershipRole === 'OWNER' || user?.membershipRole === 'TENANT_ADMIN'
  const enabled = Boolean(token && manager && !user?.mustChangePassword)
  const q = useQuery({
    queryKey: scope ? [...queryKeys.orders.all(scope), 'sender-address'] : ['sender-address', 'off'],
    queryFn: async () => {
      const warehouses = await fetchWarehouses(token!)
      const wh = warehouses.find((w) => w.isDefault && !w.archivedAt) ?? warehouses[0]
      return Boolean(wh?.governorate?.trim() && wh?.city?.trim() && wh?.address?.trim())
    },
    enabled,
    staleTime: 30_000,
  })
  if (!token || !enabled || q.data !== false) return null
  return (
    <SenderAddressDialog
      token={token}
      open
      blocking
      onOpenChange={() => undefined}
      onSaved={() => void q.refetch()}
    />
  )
}
