/** Clés de requête centralisées pour invalidation et dédup réseau cohérentes. */

export type AuditLogsQueryParams = {
  limit: number
  offset: number
  userId: string
  q: string
  method: string
  entityType: string
  dateFrom: string
  dateTo: string
}

export const queryKeys = {
  auditLogs: (params: AuditLogsQueryParams) => ['audit', 'logs', params] as const,

  hrAdmins: () => ['hr', 'admins'] as const,
  hrTasks: () => ['hr', 'tasks'] as const,
  hrRoles: () => ['hr', 'roles'] as const,
  hrUserAudit: (userId: string) => ['hr', 'user-audit', userId] as const,
  /** Filtre employé : chaîne vide = tous. */
  hrTaskEarnings: (userFilter: string) => ['hr', 'task-earnings', userFilter] as const,
}
