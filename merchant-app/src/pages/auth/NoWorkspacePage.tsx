import { LogOut } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'

export default function NoWorkspacePage() {
 const { logout, user } = useAuth()
 const { t } = useI18n()

 return (
 <div className="flex min-h-svh flex-col items-center justify-center bg-surface-0 px-6 text-center">
 <div className="max-w-md space-y-4">
 <h1 className="text-xl font-medium text-ink">{t('auth.noWorkspace.title')}</h1>
 <p className="text-sm leading-relaxed text-ink/60">
 {t('auth.noWorkspace.body')}
 </p>
 {user?.email ? (
 <p className="text-xs text-ink/40">{user.email}</p>
 ) : null}
 <Button
 type="button"
 variant="outline"
 className="mt-2 border-default bg-transparent text-ink hover:bg-surface/10"
 onClick={() => logout()}
 >
 <LogOut className="mr-2 size-4" aria-hidden />
 {t('auth.signOut')}
 </Button>
 </div>
 </div>
 )
}
