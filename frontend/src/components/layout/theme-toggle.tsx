import { Moon, Sun } from 'lucide-react'
import { useSyncExternalStore } from 'react'

import { Button } from '@/components/ui/button'
import { getThemeMode, subscribeTheme, toggleTheme, type ThemeMode } from '@/lib/theme'
import { academyNavIconClass } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

export function ThemeToggle({ className }: { className?: string }) {
  const mode = useSyncExternalStore(subscribeTheme, getThemeMode, (): ThemeMode => 'light')

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={cn(
        'size-9 rounded-md text-slate-600 hover:bg-slate-100 dark:text-muted-foreground dark:hover:bg-muted',
        className,
      )}
      aria-label={mode === 'dark' ? 'Passer au thème clair' : 'Passer au thème sombre'}
      aria-pressed={mode === 'dark'}
      onClick={() => toggleTheme()}
    >
      {mode === 'dark' ? (
        <Moon className={cn('size-[18px]', academyNavIconClass)} aria-hidden />
      ) : (
        <Sun className={cn('size-[18px]', academyNavIconClass)} aria-hidden />
      )}
    </Button>
  )
}
