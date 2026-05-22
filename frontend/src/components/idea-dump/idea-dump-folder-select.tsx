import { Check, ChevronDown, Folder } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { colorOption } from '@/lib/idea-dump-constants'
import { ideaDumpPaletteForTheme, useIsDarkMode } from '@/lib/idea-dump-theme'
import type { IdeaFolder } from '@/lib/idea-dump-storage'
import { cn } from '@/lib/utils'

type IdeaDumpFolderSelectProps = {
  id?: string
  folders: IdeaFolder[]
  value: string | null
  onChange: (folderId: string | null) => void
  className?: string
}

export function IdeaDumpFolderSelect({
  id,
  folders,
  value,
  onChange,
  className,
}: IdeaDumpFolderSelectProps) {
  const isDark = useIsDarkMode()
  const selected = folders.find((f) => f.id === value)
  const label = selected?.name ?? 'Aucun dossier'

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          className={cn(
            'h-9 w-full justify-between gap-2 rounded-md border border-[#E8EAED] bg-white px-3 text-sm font-normal shadow-none',
            'text-[#1F2937] hover:bg-[#FAFBFC] dark:border-border dark:bg-card dark:text-foreground dark:hover:bg-muted/40',
            className,
          )}
        >
          <span className="flex min-w-0 items-center gap-2">
            <Folder className="size-3.5 shrink-0 opacity-50" />
            <span className="truncate">{label}</span>
          </span>
          <ChevronDown className="size-3.5 shrink-0 opacity-50" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="max-h-64 min-w-[var(--radix-dropdown-menu-trigger-width)] overflow-y-auto"
      >
        <DropdownMenuLabel className="text-[10px] font-semibold uppercase tracking-wide text-[#9CA3AF]">
          Dossier
        </DropdownMenuLabel>
        <DropdownMenuItem
          onClick={() => onChange(null)}
          className="flex items-center justify-between gap-2"
        >
          <span className="text-muted-foreground">Aucun dossier</span>
          {!value ? <Check className="size-3.5 text-[#1F2937] dark:text-foreground" /> : null}
        </DropdownMenuItem>
        {folders.length > 0 ? <DropdownMenuSeparator /> : null}
        {folders.map((folder) => {
          const palette = ideaDumpPaletteForTheme(colorOption(folder.color), isDark)
          const isSelected = value === folder.id
          return (
            <DropdownMenuItem
              key={folder.id}
              onClick={() => onChange(folder.id)}
              className="flex items-center justify-between gap-2"
            >
              <span className="flex min-w-0 items-center gap-2">
                <span
                  className="size-2.5 shrink-0 rounded-full border border-[#E8EAED]/80"
                  style={{ backgroundColor: palette.iconBg }}
                  aria-hidden
                />
                <span className="truncate">{folder.name}</span>
              </span>
              {isSelected ? (
                <Check className="size-3.5 shrink-0 text-[#1F2937] dark:text-foreground" />
              ) : null}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
