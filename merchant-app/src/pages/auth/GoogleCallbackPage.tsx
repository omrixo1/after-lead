import { Spinner } from '@afterlead/ui'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import type { AuthUser } from '@/auth/types'
import { homePathForUser, isNoWorkspaceUser, redirectToNoWorkspace } from '@/auth/access'
import {
  setStoredAuthUser,
  setStoredRefreshToken,
  setStoredToken,
} from '@/auth/token-storage'
import { apiFetch, ApiError } from '@/lib/api'
import { useI18n, type MessageKey } from '@/lib/i18n'

const NOTICE_MESSAGES: Record<string, MessageKey> = {
  already_account: 'auth.callback.alreadyAccount',
  invite_joined: 'auth.callback.inviteJoined',
}

export default function GoogleCallbackPage() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [notice, setNotice] = useState<MessageKey | null>(null)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const access_token = params.get('at')
    const refresh_token = params.get('rt')
    const noticeKey = params.get('notice')
    const noticeMsg =
      noticeKey && NOTICE_MESSAGES[noticeKey] ? NOTICE_MESSAGES[noticeKey] : null

    window.history.replaceState({}, '', '/auth/google/callback')

    if (!access_token || !refresh_token) {
      navigate('/login?error=google_failed', { replace: true })
      return
    }

    if (noticeMsg) setNotice(noticeMsg)

    setStoredToken(access_token, true)
    setStoredRefreshToken(refresh_token, true)

    const go = (path: string) => {
      if (noticeMsg) {
        window.setTimeout(() => {
          window.location.replace(path)
        }, 1200)
      } else {
        window.location.replace(path)
      }
    }

    apiFetch<AuthUser>('/auth/me', { token: access_token })
      .then((user) => {
        if (isNoWorkspaceUser(user)) {
          setStoredAuthUser(user, true)
          if (noticeMsg) {
            window.setTimeout(() => redirectToNoWorkspace(), 1200)
          } else {
            redirectToNoWorkspace()
          }
          return
        }
        setStoredAuthUser(user, true)
        go(homePathForUser(user))
      })
      .catch((err) => {
        if (err instanceof ApiError && err.status === 403) {
          navigate('/login?error=google_no_tenant', { replace: true })
          return
        }
        navigate('/login?error=google_failed', { replace: true })
      })
  }, [navigate])

  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-3 bg-[#080808] text-sm text-white/60">
      <Spinner className="size-6 text-white/80" />
      {notice ? (
        <p className="max-w-sm text-center text-white/85" role="status">
          {t(notice)}
        </p>
      ) : (
        <span>{t('auth.callback.signingIn')}</span>
      )}
    </div>
  )
}
