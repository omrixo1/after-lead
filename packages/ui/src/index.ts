export { cn } from './cn'
export * from './motion/index'

export { Button, buttonVariants } from './components/button'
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
