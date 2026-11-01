/** Contrat sync offline staff app. */

export type OfflineConflictReason =
  | 'ORDER_ALREADY_SHIPPED'
  | 'ORDER_CANCELLED'
  | 'LOCATION_EMPTY'
  | 'STOCK_INSUFFICIENT'
  | 'TASK_ALREADY_DONE'
  | 'TASK_ASSIGNED_ELSEWHERE'
  | 'STALE_STATE'
  | 'PERMISSION_DENIED'
  | 'UNKNOWN'

export type OfflineMutationResult =
  | { status: 'applied'; serverId?: string; serverTimestamp: string }
  | {
      status: 'conflict'
      reason: OfflineConflictReason
      message: string
      current?: Record<string, unknown>
    }
  | { status: 'rejected'; reason: string; message: string }

export type StaffTaskKind = 'pick' | 'putaway' | 'pack' | 'count' | 'confirmation' | 'reception'

export type StaffTaskDto = {
  id: string
  kind: StaffTaskKind
  title: string
  status: string
  updatedAt: string
  payload?: Record<string, unknown>
}

export type StaffTasksDeltaDto = {
  cursor: string
  tasks: StaffTaskDto[]
  deletedIds: string[]
}
