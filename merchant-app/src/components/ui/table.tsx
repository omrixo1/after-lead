import * as React from "react"

import { cn } from "@/lib/utils"

/**
 * Table primitives — Polaris-feel §3:
 * header 30px #f7f7f7, body rows 33px, divider #ebebeb, hover #f7f7f7, NO zebra.
 */
function Table({ className, ...props }: React.ComponentProps<"table">) {
  return (
    <div
      data-slot="table-container"
      className="relative w-full overflow-x-auto"
    >
      <table
        data-slot="table"
        className={cn("w-full caption-bottom text-[13px] leading-5", className)}
        {...props}
      />
    </div>
  )
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      className={cn(
        "[&_tr]:border-b [&_tr]:border-[#ebebeb] dark:[&_tr]:border-white/[0.08]",
        "[&_tr]:bg-[#f7f7f7] dark:[&_tr]:bg-[#212121]",
        className,
      )}
      {...props}
    />
  )
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn("[&_tr:last-child]:border-0", className)}
      {...props}
    />
  )
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        "border-t border-[#ebebeb] bg-[#f7f7f7] font-medium dark:border-white/[0.08] dark:bg-[#212121] [&>tr]:last:border-b-0",
        className
      )}
      {...props}
    />
  )
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "h-[33px] border-b border-[#ebebeb] transition-colors hover:bg-[#f7f7f7] has-aria-expanded:bg-[#f7f7f7] data-[state=selected]:bg-[#f2f2f2] dark:border-white/[0.08] dark:hover:bg-[#212121] dark:data-[state=selected]:bg-white/[0.06]",
        className
      )}
      {...props}
    />
  )
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "h-[30px] px-2 py-0 text-left align-middle text-[12px] font-medium whitespace-nowrap text-[#4a4a4a] dark:text-[#a8a8a8] [&:has([role=checkbox])]:pr-0",
        className
      )}
      {...props}
    />
  )
}

function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        "h-[33px] px-2 py-0 align-middle whitespace-nowrap text-[13px] text-[#101010] tabular-nums dark:text-[#f1f1f1] [&:has([role=checkbox])]:pr-0",
        className
      )}
      {...props}
    />
  )
}

function TableCaption({
  className,
  ...props
}: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("mt-4 text-[13px] text-[#8a8a8a]", className)}
      {...props}
    />
  )
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
}
