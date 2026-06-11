import type { CodColumnId } from '@/lib/cod-table-column-layout'

export function codTableRowCellClass(colId: CodColumnId): string {
  switch (colId) {
    case 'order':
      return 'font-mono text-[11px] font-medium tabular-nums leading-tight'
    case 'orderTotal':
      return 'whitespace-nowrap text-right text-[11px] tabular-nums font-medium leading-tight text-foreground'
    case 'qty':
      return 'whitespace-nowrap text-right text-[11px] tabular-nums text-muted-foreground leading-tight'
    case 'client':
      return 'truncate text-xs leading-tight'
    case 'source':
      return 'truncate text-[11px] text-muted-foreground leading-tight'
    case 'call':
      return 'whitespace-normal align-top'
    case 'confirm':
      return 'whitespace-normal align-middle px-0.5'
    case 'attempts':
      return 'whitespace-nowrap text-right text-[11px] tabular-nums text-muted-foreground leading-tight'
    case 'phone':
      return 'whitespace-nowrap text-right text-[11px] tabular-nums leading-tight'
    case 'product':
      return 'truncate text-[11px] text-muted-foreground leading-tight'
    case 'delivery':
      return 'min-w-0 align-middle whitespace-normal'
    case 'created':
      return 'whitespace-nowrap text-right text-[10px] tabular-nums text-muted-foreground leading-tight'
    case 'status':
      return 'text-right'
    case 'details':
      return 'text-center align-middle'
    default:
      return ''
  }
}
