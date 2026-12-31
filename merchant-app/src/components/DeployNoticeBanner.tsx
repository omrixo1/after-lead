import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'

import { Banner } from '@/components/ui/banner'
import {
  isDeployNoticeVisible,
  startDeployNoticeWatch,
  subscribeDeployNotice,
} from '@/lib/deploy-notice'
import { useI18n } from '@/lib/i18n'

/** Thin in-app notice while a production deploy is restarting the API. */
export function DeployNoticeBanner() {
  const { t } = useI18n()
  const [open, setOpen] = useState(() => isDeployNoticeVisible())

  useEffect(() => {
    startDeployNoticeWatch()
    return subscribeDeployNotice(() => setOpen(isDeployNoticeVisible()))
  }, [])

  return (
    <Banner
      open={open}
      tone="info"
      icon={RefreshCw}
      title={t('errors.deployBanner')}
      role="status"
      className="rounded-none px-3 py-2"
    />
  )
}
