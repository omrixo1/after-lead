import * as React from 'react'
import { DropdownMenu as DropdownMenuPrimitive } from 'radix-ui'
import { CheckIcon, ChevronRightIcon, MoreHorizontal, SearchIcon } from 'lucide-react'

import { cn } from '../cn'
import { Z_LAYER } from '../z-layers'
import { mergeRefs, useAlItemStagger } from '../motion/use-al-item-stagger'

/**
 * Menu déroulant canonique @afterlead/ui (⋯ et menus d'actions).
 * - Largeur min 200px, rayon 10px, surface-3 + bordure subtile + ombre pop, padding 4px.
 * - Items 32px, texte 13px, icône 16px atténuée, survol/focus = fond arrondi.
 * - Groupes séparés par des filets ; les items destructifs de premier niveau
 *   sont regroupés automatiquement en bas, derrière un séparateur.
 * - Au-delà de 8 items, une recherche filtre la liste (texte de l'item ou `textValue`).
 * - Portail + repositionnement automatique près des bords (jamais rogné par
 *   le défilement d'un tableau) ; raccourci optionnel à droite (Shortcut).
 * - Item désactivé : ajouter title="…" pour l'infobulle explicative.
 */

type MenuStrings = { search: string; noResults: string }

const MenuStringsContext = React.createContext<MenuStrings>({ search: 'Search…', noResults: 'No results' })

/** Libellés traduits de la recherche des menus (fournis par l'app). */
function MenuStringsProvider({ value, children }: { value: MenuStrings; children: React.ReactNode }) {
  return <MenuStringsContext.Provider value={value}>{children}</MenuStringsContext.Provider>
}

const MENU_SEARCH_THRESHOLD = 8

function DropdownMenu({ ...props }: React.ComponentProps<typeof DropdownMenuPrimitive.Root>) {
  return <DropdownMenuPrimitive.Root data-slot="dropdown-menu" {...props} />
}

function DropdownMenuPortal({ ...props }: React.ComponentProps<typeof DropdownMenuPrimitive.Portal>) {
  return <DropdownMenuPrimitive.Portal data-slot="dropdown-menu-portal" {...props} />
}

function DropdownMenuTrigger({ ...props }: React.ComponentProps<typeof DropdownMenuPrimitive.Trigger>) {
  return <DropdownMenuPrimitive.Trigger data-slot="dropdown-menu-trigger" {...props} />
}

type AnyElement = React.ReactElement<Record<string, unknown> & { children?: React.ReactNode }>

function flattenMenuChildren(children: React.ReactNode, prefix = ''): React.ReactNode[] {
  const out: React.ReactNode[] = []
  for (const child of React.Children.toArray(children)) {
    if (React.isValidElement(child) && child.type === React.Fragment) {
      out.push(...flattenMenuChildren((child as AnyElement).props.children, `${prefix}${String(child.key)}/`))
    } else if (prefix && React.isValidElement(child)) {
      out.push(React.cloneElement(child, { key: `${prefix}${String(child.key)}` }))
    } else {
      out.push(child)
    }
  }
  return out
}

function isElementOf(node: React.ReactNode, ...types: unknown[]): node is AnyElement {
  return React.isValidElement(node) && types.includes(node.type)
}

function isMenuItem(node: React.ReactNode): node is AnyElement {
  return isElementOf(node, DropdownMenuItem, DropdownMenuCheckboxItem, DropdownMenuRadioItem)
}

function isDestructiveItem(node: React.ReactNode): boolean {
  return isElementOf(node, DropdownMenuItem) && node.props.variant === 'destructive'
}

function countMenuItems(nodes: React.ReactNode[]): number {
  let n = 0
  for (const node of nodes) {
    if (isMenuItem(node) || isElementOf(node, DropdownMenuSub)) n += 1
    else if (isElementOf(node, DropdownMenuGroup, DropdownMenuRadioGroup)) {
      n += countMenuItems(flattenMenuChildren(node.props.children))
    }
  }
  return n
}

function nodeText(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(nodeText).join(' ')
  if (React.isValidElement(node)) {
    const props = (node as AnyElement).props
    if (typeof props.textValue === 'string') return props.textValue
    return nodeText(props.children)
  }
  return ''
}

/** Destructive top-level items go last, behind a single separator. */
function withDestructiveLast(nodes: React.ReactNode[]): React.ReactNode[] {
  const destructive = nodes.filter(isDestructiveItem)
  if (destructive.length === 0 || destructive.length === nodes.filter(isMenuItem).length) return nodes
  const rest = nodes.filter((n) => !isDestructiveItem(n))
  const cleaned: React.ReactNode[] = []
  for (const node of rest) {
    const isSep = isElementOf(node, DropdownMenuSeparator)
    if (isSep && (cleaned.length === 0 || isElementOf(cleaned[cleaned.length - 1], DropdownMenuSeparator))) continue
    cleaned.push(node)
  }
  while (cleaned.length && isElementOf(cleaned[cleaned.length - 1], DropdownMenuSeparator)) cleaned.pop()
  return [...cleaned, <DropdownMenuSeparator key="al-destructive-sep" />, ...destructive]
}

function filterMenuNodes(nodes: React.ReactNode[], query: string): React.ReactNode[] {
  const out: React.ReactNode[] = []
  for (const node of nodes) {
    if (isElementOf(node, DropdownMenuSeparator, DropdownMenuLabel)) continue
    if (isElementOf(node, DropdownMenuGroup, DropdownMenuRadioGroup)) {
      const kept = filterMenuNodes(flattenMenuChildren(node.props.children), query)
      if (kept.length) out.push(React.cloneElement(node, undefined, ...kept))
      continue
    }
    if (isMenuItem(node) || isElementOf(node, DropdownMenuSub)) {
      const text = nodeText(node).toLowerCase()
      if (!text || text.includes(query)) out.push(node)
      continue
    }
    out.push(node)
  }
  return out
}

function MenuSearch({
  value,
  onChange,
  inputRef,
}: {
  value: string
  onChange: (v: string) => void
  inputRef: React.RefObject<HTMLInputElement | null>
}) {
  const strings = React.useContext(MenuStringsContext)
  return (
    <div className="sticky -top-1 z-10 -mx-1 -mt-1 mb-1 border-b border-surface-border bg-surface-3 px-2.5 py-2">
      <div className="flex items-center gap-2">
        <SearchIcon aria-hidden className="size-3.5 shrink-0 text-neutral-400" />
        <input
          ref={inputRef}
          type="search"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={strings.search}
          aria-label={strings.search}
          className="h-6 w-full min-w-0 bg-transparent text-label text-neutral-900 outline-none placeholder:text-neutral-400 dark:text-neutral-100"
          onKeyDown={(e) => {
            if (e.key === 'Escape' || e.key === 'Tab') return
            if (e.key === 'ArrowDown' || e.key === 'Enter') {
              e.preventDefault()
              const content = e.currentTarget.closest('[data-slot="dropdown-menu-content"]')
              const first = content?.querySelector<HTMLElement>('[data-al-item]:not([data-disabled])')
              if (e.key === 'Enter') first?.click()
              else first?.focus()
            }
            e.stopPropagation()
          }}
        />
      </div>
    </div>
  )
}

function DropdownMenuContent({
  className,
  align = 'start',
  sideOffset = 4,
  searchable,
  children,
  onKeyDownCapture,
  avoidCollisions = true,
  collisionPadding = 8,
  onEscapeKeyDown,
  ref: contentRef,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Content> & {
  /** Force la recherche (true) ou la désactive (false) ; défaut : au-delà de 8 items. */
  searchable?: boolean
}) {
  const strings = React.useContext(MenuStringsContext)
  const [query, setQuery] = React.useState('')
  const inputRef = React.useRef<HTMLInputElement | null>(null)
  const staggerRef = useAlItemStagger<HTMLDivElement>()
  const nodes = React.useMemo(() => withDestructiveLast(flattenMenuChildren(children)), [children])
  const showSearch = searchable ?? countMenuItems(nodes) > MENU_SEARCH_THRESHOLD
  const q = query.trim().toLowerCase()
  const visible = showSearch && q ? filterMenuNodes(nodes, q) : nodes

  React.useEffect(() => {
    if (!showSearch) return
    const id = requestAnimationFrame(() => inputRef.current?.focus())
    return () => cancelAnimationFrame(id)
  }, [showSearch])

  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content
        ref={mergeRefs(staggerRef, contentRef)}
        data-slot="dropdown-menu-content"
        sideOffset={sideOffset}
        align={align}
        avoidCollisions={avoidCollisions}
        collisionPadding={collisionPadding}
        className={cn(
          Z_LAYER.floating,
          'max-h-(--radix-dropdown-menu-content-available-height) min-w-[200px] origin-(--radix-dropdown-menu-content-transform-origin) overflow-x-hidden overflow-y-auto rounded-2xl border-0 bg-popover p-1 text-body-md text-popover-foreground shadow-pop',
          className,
        )}
        data-al-pop=""
        onEscapeKeyDown={(e) => {
          onEscapeKeyDown?.(e)
          e.stopPropagation()
        }}
        onKeyDownCapture={(e) => {
          onKeyDownCapture?.(e)
          const input = inputRef.current
          if (!showSearch || !input || e.target === input) return
          if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== ' ') {
            e.stopPropagation()
            input.focus()
          }
        }}
        {...props}
      >
        {showSearch ? <MenuSearch value={query} onChange={setQuery} inputRef={inputRef} /> : null}
        {visible.length || !q ? (
          visible
        ) : (
          <div className="px-2 py-3 text-center text-body-sm text-neutral-500 dark:text-neutral-400">{strings.noResults}</div>
        )}
      </DropdownMenuPrimitive.Content>
    </DropdownMenuPrimitive.Portal>
  )
}

function DropdownMenuGroup({ ...props }: React.ComponentProps<typeof DropdownMenuPrimitive.Group>) {
  return <DropdownMenuPrimitive.Group data-slot="dropdown-menu-group" {...props} />
}

const ITEM_CLASS =
  'group/dropdown-menu-item relative flex h-8 cursor-default items-center gap-2 rounded-[7px] px-2 text-body-md outline-hidden select-none transition-colors duration-100 focus:bg-black/[0.05] focus:text-neutral-900 data-inset:pl-8 data-disabled:pointer-events-none data-disabled:opacity-50 dark:focus:bg-white/[0.08] dark:focus:text-neutral-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-neutral-400 focus:[&_svg]:text-neutral-600 dark:[&_svg]:text-neutral-500 dark:focus:[&_svg]:text-neutral-300'

function DropdownMenuItem({
  className,
  inset,
  variant = 'default',
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Item> & {
  inset?: boolean
  variant?: 'default' | 'destructive'
}) {
  return (
    <DropdownMenuPrimitive.Item
      data-slot="dropdown-menu-item"
      data-al-item=""
      data-inset={inset}
      data-variant={variant}
      className={cn(
        ITEM_CLASS,
        variant === 'destructive' &&
          'text-red-600 focus:bg-red-500/10 focus:text-red-700 dark:text-red-400 dark:focus:bg-red-500/15 dark:focus:text-red-300 [&_svg]:text-red-500 focus:[&_svg]:text-red-600 dark:[&_svg]:text-red-400 dark:focus:[&_svg]:text-red-300',
        className,
      )}
      {...props}
    />
  )
}

function DropdownMenuCheckboxItem({
  className,
  children,
  checked,
  inset,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.CheckboxItem> & { inset?: boolean }) {
  return (
    <DropdownMenuPrimitive.CheckboxItem
      data-slot="dropdown-menu-checkbox-item"
      data-al-item=""
      data-inset={inset}
      className={cn(ITEM_CLASS, 'pr-8', className)}
      checked={checked}
      {...props}
    >
      <span className="pointer-events-none absolute right-2 flex items-center justify-center" data-slot="dropdown-menu-checkbox-item-indicator">
        <DropdownMenuPrimitive.ItemIndicator>
          <CheckIcon />
        </DropdownMenuPrimitive.ItemIndicator>
      </span>
      {children}
    </DropdownMenuPrimitive.CheckboxItem>
  )
}

function DropdownMenuRadioGroup({ ...props }: React.ComponentProps<typeof DropdownMenuPrimitive.RadioGroup>) {
  return <DropdownMenuPrimitive.RadioGroup data-slot="dropdown-menu-radio-group" {...props} />
}

function DropdownMenuRadioItem({
  className,
  children,
  inset,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.RadioItem> & { inset?: boolean }) {
  return (
    <DropdownMenuPrimitive.RadioItem
      data-slot="dropdown-menu-radio-item"
      data-al-item=""
      data-inset={inset}
      className={cn(ITEM_CLASS, className)}
      {...props}
    >
      {children}
    </DropdownMenuPrimitive.RadioItem>
  )
}

function DropdownMenuLabel({
  className,
  inset,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Label> & { inset?: boolean }) {
  return (
    <DropdownMenuPrimitive.Label
      data-slot="dropdown-menu-label"
      data-inset={inset}
      className={cn('px-2 pt-1.5 pb-1 text-body-xs tracking-[0.04em] text-neutral-500 uppercase dark:text-neutral-400 data-inset:pl-8', className)}
      {...props}
    />
  )
}

function DropdownMenuSeparator({ className, ...props }: React.ComponentProps<typeof DropdownMenuPrimitive.Separator>) {
  return (
    <DropdownMenuPrimitive.Separator
      data-slot="dropdown-menu-separator"
      className={cn('-mx-1 my-1 h-px bg-surface-border', className)}
      {...props}
    />
  )
}

function DropdownMenuShortcut({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span
      data-slot="dropdown-menu-shortcut"
      className={cn('ms-auto inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] border border-surface-border bg-black/[0.03] px-1 font-sans text-[10.5px] font-medium tracking-wide text-neutral-500 dark:bg-white/[0.04] dark:text-neutral-400', className)}
      {...props}
    />
  )
}

function DropdownMenuSub({ ...props }: React.ComponentProps<typeof DropdownMenuPrimitive.Sub>) {
  return <DropdownMenuPrimitive.Sub data-slot="dropdown-menu-sub" {...props} />
}

function DropdownMenuSubTrigger({
  className,
  inset,
  children,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.SubTrigger> & { inset?: boolean }) {
  return (
    <DropdownMenuPrimitive.SubTrigger
      data-slot="dropdown-menu-sub-trigger"
      data-al-item=""
      data-inset={inset}
      className={cn(ITEM_CLASS, 'data-open:bg-black/[0.05] dark:data-open:bg-white/[0.08]', className)}
      {...props}
    >
      {children}
      <ChevronRightIcon className="ms-auto rtl:rotate-180" />
    </DropdownMenuPrimitive.SubTrigger>
  )
}

function DropdownMenuSubContent({
  className,
  ref,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.SubContent>) {
  const staggerRef = useAlItemStagger<HTMLDivElement>()
  return (
    <DropdownMenuPrimitive.SubContent
      ref={mergeRefs(staggerRef, ref)}
      data-slot="dropdown-menu-sub-content"
      className={cn(
        Z_LAYER.floating,
        'min-w-[200px] origin-(--radix-dropdown-menu-content-transform-origin) overflow-hidden rounded-2xl border-0 bg-popover p-1 text-body-md text-popover-foreground shadow-pop',
        className,
      )}
      data-al-pop=""
      {...props}
    />
  )
}

/** Classe de la colonne d'actions de ligne : 48px fixes, alignée à droite. */
const ROW_ACTIONS_COLUMN_CLASS = 'w-12 px-2 text-right'

/**
 * Bouton « ⋯ » canonique des lignes de tableau : 32×32, fond au survol,
 * centré verticalement par la cellule (alignée à droite via la colonne).
 */
function RowActions({
  label = 'Actions',
  disabled,
  disabledReason,
  children,
}: {
  label?: string
  disabled?: boolean
  disabledReason?: string
  children: React.ReactNode
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={label}
          disabled={disabled}
          title={disabled && disabledReason ? disabledReason : undefined}
          className="inline-flex size-8 items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:cursor-not-allowed disabled:opacity-50 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
        >
          <MoreHorizontal className="size-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">{children}</DropdownMenuContent>
    </DropdownMenu>
  )
}

export {
  MenuStringsProvider,
  DropdownMenu,
  DropdownMenuPortal,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
  RowActions,
  ROW_ACTIONS_COLUMN_CLASS,
}
