import { Loader2, RefreshCw } from "lucide-react"

import { cn } from "../cn"

/** Busy glyph for a control's own pending state (content loading uses skeletons). */
export function Spinner({ className }: { className?: string }) {
  return <Loader2 aria-hidden className={cn("size-4 shrink-0 animate-spin motion-reduce:animate-none", className)} />
}

/** Refresh glyph that turns while a background refetch runs; the data already on screen stays. */
export function RefreshIcon({ spinning = false, className }: { spinning?: boolean; className?: string }) {
  return (
    <RefreshCw
      aria-hidden
      className={cn("size-3.5 shrink-0", spinning && "animate-spin motion-reduce:animate-none", className)}
    />
  )
}
