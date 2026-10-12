import { Moon, Sun } from 'lucide-react'
import { useSyncExternalStore } from 'react'

import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import { getThemeMode, subscribeTheme, toggleTheme, type ThemeMode } from '@/lib/theme'
import { cn } from '@/lib/utils'

export function ThemeToggle({ className }: { className?: string }) {
  const mode = useSyncExternalStore(subscribeTheme, getThemeMode, (): ThemeMode => 'light')
  const { t } = useI18n()

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={cn(
        'size-[32px] rounded-[8px] text-[#303030] hover:bg-[#f1f1f1] dark:text-[#e3e3e3] dark:hover:bg-white/10 dark:hover:text-white',
        className,
      )}
      aria-label={mode === 'dark' ? t('theme.toLight') : t('theme.toDark')}
      aria-pressed={mode === 'dark'}
      onClick={() => toggleTheme()}
    >
      {mode === 'dark' ? (
        <Moon className="size-[18px]" aria-hidden />
      ) : (
        <Sun className="size-[18px]" aria-hidden />
      )}
    </Button>
  )
}
