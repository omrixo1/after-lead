/** Dark settings chrome — same tokens as the main sidebar. Content cards stay on `sx` in settings-ui. */
export const settingsNavSx = {
  panel:
    'flex h-full min-h-0 w-[240px] shrink-0 flex-col overflow-hidden bg-[var(--sidebar)] px-0 py-[12px] text-[var(--sidebar-foreground)]',
  back: 'flex h-[28px] items-center gap-[6px] rounded-[8px] px-[4px] text-nav font-medium text-[var(--sidebar-foreground)] hover:bg-[var(--sidebar-nav-hover)]',
  search:
    'h-[28px] rounded-[8px] border border-[var(--sidebar-border)] bg-[rgba(255,255,255,0.06)] ps-[28px] text-nav text-[var(--sidebar-foreground)] shadow-none placeholder:text-[#8a8a8a] focus-visible:border-[var(--sidebar-border)] focus-visible:ring-2 focus-visible:ring-[var(--sidebar-ring)] dark:border-[var(--sidebar-border)] dark:bg-[rgba(255,255,255,0.06)] dark:text-[var(--sidebar-foreground)] dark:placeholder:text-[#8a8a8a] dark:focus-visible:border-[var(--sidebar-border)] dark:focus-visible:ring-[var(--sidebar-ring)]',
  searchIcon: 'pointer-events-none absolute start-[8px] top-1/2 size-4 -translate-y-1/2 text-[var(--sidebar-foreground)]/70',
  company:
    'flex items-center gap-[8px] rounded-[8px] px-[4px] py-[6px] hover:bg-[var(--sidebar-nav-hover)]',
  avatar:
    'flex size-8 shrink-0 items-center justify-center rounded-[8px] bg-[rgba(255,255,255,0.1)] text-body-xs font-semibold text-[#fcfcfc]',
  companyName: 'block truncate text-nav font-medium text-[#fcfcfc]',
  companyDomain: 'block truncate text-body-sm text-[#9a9a9a]',
  muted: 'text-[#9a9a9a]',
  item: 'settings-nav-stagger settings-nav-active relative flex h-[28px] items-center gap-[8px] rounded-[8px] px-[8px] text-nav text-[var(--sidebar-foreground)] hover:bg-[var(--sidebar-nav-hover)]',
  itemActive:
    'bg-[var(--sidebar-nav-active)] text-[var(--sidebar-accent-foreground)] hover:bg-[var(--sidebar-nav-active)]',
  icon: 'size-4 shrink-0 text-[var(--sidebar-foreground)]/70',
  iconActive: 'size-4 shrink-0 text-[var(--sidebar-foreground)]',
  hit: 'settings-nav-active flex min-h-[28px] w-full items-center rounded-[8px] px-[8px] text-start text-nav text-[var(--sidebar-foreground)] hover:bg-[var(--sidebar-nav-hover)]',
  hitActive: 'bg-[var(--sidebar-nav-active)] text-[var(--sidebar-accent-foreground)]',
  match: 'font-semibold text-white',
  empty: 'px-[8px] py-[6px] text-nav text-[#9a9a9a]',
  readOnly:
    'ms-auto rounded bg-[rgba(255,255,255,0.1)] px-1.5 py-0.5 text-body-xs text-[#9a9a9a]',
  divider: 'border-[var(--sidebar-border)]',
  skeletonRow: 'flex h-[28px] shrink-0 items-center gap-[8px] px-[8px]',
  skeletonBar: 'block h-[8px] w-[120px] rounded-[4px] bg-[rgba(255,255,255,0.14)]',
} as const
