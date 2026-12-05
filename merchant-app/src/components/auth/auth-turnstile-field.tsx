import { forwardRef, useImperativeHandle, useRef } from 'react'
import { Turnstile, type TurnstileInstance } from '@marsidev/react-turnstile'

export type AuthTurnstileFieldHandle = {
 reset: () => void
}

type AuthTurnstileFieldProps = {
 onTokenChange: (token: string | null) => void
 error?: string | null
}

const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined

export const AuthTurnstileField = forwardRef<AuthTurnstileFieldHandle, AuthTurnstileFieldProps>(
 function AuthTurnstileField({ onTokenChange, error }, ref) {
 const turnstileRef = useRef<TurnstileInstance>(null)

 useImperativeHandle(ref, () => ({
 reset: () => {
 onTokenChange(null)
 turnstileRef.current?.reset()
 },
 }))

 if (!TURNSTILE_SITE_KEY) {
 return (
 <p className="text-sm text-tone-warning" role="alert">
 Vérification de sécurité non configurée (VITE_TURNSTILE_SITE_KEY).
 </p>
 )
 }

 return (
 <div className="space-y-2 w-full min-w-0">
 <div className="relative w-full min-w-0">
 <Turnstile
 ref={turnstileRef}
 siteKey={TURNSTILE_SITE_KEY}
 onSuccess={(token) => onTokenChange(token)}
 onExpire={() => onTokenChange(null)}
 onError={() => onTokenChange(null)}
 options={{ theme: 'auto', size: 'flexible' }}
 className="w-full max-w-full [&>iframe]:w-full"
 />
 </div>
 {error ? (
 <p className="text-sm text-tone-critical" role="alert">
 {error}
 </p>
 ) : null}
 </div>
 )
 },
)
