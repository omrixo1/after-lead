import { SetMetadata } from '@nestjs/common'

export const LOGS_ACTIVITY_KEY = 'logsActivity'
export const SKIP_ACTIVITY_KEY = 'skipActivityLog'

/** Marque une route mutante comme couverte par le journal d’activité. */
export const LogsActivity = () => SetMetadata(LOGS_ACTIVITY_KEY, true)

/** Route mutante exemptée (health, auth refresh, etc.). */
export const SkipActivityLog = () => SetMetadata(SKIP_ACTIVITY_KEY, true)
