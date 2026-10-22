export { cn } from './cn'
export * from './motion/index'

export { Button, IconButton, buttonVariants, type ButtonProps } from './components/button'
export { Checkbox } from './components/checkbox'
export { PageHeader } from './components/page-header'
export { EmptyState } from './components/empty-state'
export { Avatar, AvatarGroup, type AvatarPresence } from './components/avatar'
export { KpiCard } from './components/kpi-card'
export { ConfirmDialog } from './components/confirm-dialog'
export {
  StatusBadge,
  ORDER_STATUS_TONE,
  type StatusToneName,
} from './components/status-badge'
export { Switch, type SwitchProps } from './components/switch'
export {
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
} from './components/menu'
export {
  Skeleton,
  SkeletonText,
  SkeletonAvatar,
  SkeletonCard,
  SkeletonKpi,
  SkeletonForm,
  SkeletonTabs,
  SkeletonTable,
  SkeletonListRow,
  type SkeletonCellKind,
} from './components/skeleton'
export {
  AsyncBoundary,
  ASYNC_DELAY_MS,
  ASYNC_MIN_SKELETON_MS,
  ASYNC_TIMEOUT_MS,
} from './components/async-boundary'
export { Input } from './components/input'
export { Badge, badgeVariants } from './components/badge'
export {
  Dialog,
  DialogTrigger,
  DialogPortal,
  DialogClose,
  DialogOverlay,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
  /** Alias demandé — même primitive Dialog. */
  Dialog as Modal,
  DialogContent as ModalContent,
  DialogHeader as ModalHeader,
  DialogFooter as ModalFooter,
  DialogTitle as ModalTitle,
  DialogDescription as ModalDescription,
} from './components/dialog'

export {
  DataTable,
  DataTableCell,
  DataTableRow,
  type DataColumn,
} from './data-table/data-table'
export { CellAmount, CellDate, CellPrimarySecondary, CellStatus } from './data-table/cells'
export { dt, dtDensity, dtFont, statusTone, type StatusTone, type TableDensity } from './data-table/tokens'
