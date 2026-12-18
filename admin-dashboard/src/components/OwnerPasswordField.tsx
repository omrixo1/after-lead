import { useState } from 'react'
import { Copy, Eye, EyeOff, Wand2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { ModalFieldLabel } from '@/components/ui/dialog'
import { useI18n } from '@/lib/i18n'
import {
  generateOwnerPassword,
  ownerPasswordOk,
  ownerPasswordStrength,
} from '@/lib/owner-password'
import { cn } from '@/lib/utils'

export function OwnerPasswordField({
  value,
  onChange,
  id = 'owner-password',
}: {
  value: string
  onChange: (next: string) => void
  id?: string
}) {
  const { t } = useI18n()
  const [revealed, setRevealed] = useState(false)
  const [copied, setCopied] = useState(false)
  const strength = ownerPasswordStrength(value)
  const ok = ownerPasswordOk(value)

  return (
    <div className="space-y-2">
      <ModalFieldLabel htmlFor={id}>{t('merchants.ownerPassword.label')}</ModalFieldLabel>
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <input
            id={id}
            className="h-9 w-full rounded-md border border-neutral-200 bg-white pe-10 ps-3 font-mono text-[13px] dark:border-neutral-700 dark:bg-neutral-950"
            type={revealed ? 'text' : 'password'}
            value={value}
            autoComplete="new-password"
            spellCheck={false}
            onChange={(e) => {
              setCopied(false)
              onChange(e.target.value)
            }}
          />
          <button
            type="button"
            className="absolute end-2 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-100"
            aria-label={
              revealed ? t('merchants.ownerPassword.hide') : t('merchants.ownerPassword.show')
            }
            aria-pressed={revealed}
            onClick={() => setRevealed((v) => !v)}
          >
            {revealed ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
          </button>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="shrink-0"
          onClick={() => {
            setCopied(false)
            onChange(generateOwnerPassword())
            setRevealed(true)
          }}
        >
          <Wand2 className="size-3.5" />
          {t('merchants.ownerPassword.generate')}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="shrink-0"
          disabled={!value}
          onClick={() => {
            void navigator.clipboard.writeText(value).then(() => {
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1500)
            })
          }}
        >
          <Copy className="size-3.5" />
          {copied ? t('merchants.ownerPassword.copied') : t('merchants.ownerPassword.copy')}
        </Button>
      </div>
      <div className="flex gap-1" aria-hidden>
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className={cn(
              'h-1.5 flex-1 rounded-full',
              strength > i
                ? strength >= 3
                  ? 'bg-emerald-500'
                  : strength === 2
                    ? 'bg-amber-500'
                    : 'bg-orange-400'
                : 'bg-neutral-200 dark:bg-neutral-700',
            )}
          />
        ))}
      </div>
      <p className={cn('text-[12px]', ok ? 'text-neutral-500' : 'text-amber-700 dark:text-amber-300')}>
        {ok ? t('merchants.ownerPassword.ok') : t('merchants.ownerPassword.need')}
      </p>
    </div>
  )
}
