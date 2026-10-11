import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { INTEGRATIONS_HUB_PATH } from '@/lib/integrations-platforms'

export function IntegrationsSubpageLayout({ children }: { children: ReactNode }) {
  return (
    <div className="w-full space-y-5">
      <Link
        to={INTEGRATIONS_HUB_PATH}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#6B7280] transition-colors hover:text-[#1F2937] dark:text-muted-foreground dark:hover:text-foreground"
      >
        ← Apps
      </Link>
      {children}
    </div>
  )
}
