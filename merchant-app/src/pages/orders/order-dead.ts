/** Statuses that no longer collect money: cancelled before shipping (customer refused, etc.). */
export function isDeadOrderStatus(status: string | null | undefined): boolean {
  return status === 'cancelled' || status === 'CANCELLED'
}
