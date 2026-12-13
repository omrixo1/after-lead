import * as React from "react"

import { cn } from "../cn"

function Input({ className, type = "text", ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "text-field h-[36px] w-full min-w-0 rounded-[10px] border border-neutral-200 bg-white px-[12px] py-0 text-neutral-900 shadow-none outline-none",
        "transition-[border-color,box-shadow] duration-[120ms] ease-out",
        "placeholder:text-neutral-400",
        "focus-visible:border-neutral-400 focus-visible:ring-2 focus-visible:ring-neutral-900/10",
        "disabled:cursor-not-allowed disabled:bg-neutral-50 disabled:text-neutral-400 disabled:opacity-70",
        "file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-neutral-800",
        "aria-invalid:border-red-500 aria-invalid:ring-2 aria-invalid:ring-red-500/20",
        "dark:border-neutral-600 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-500",
        "dark:focus-visible:border-neutral-500 dark:focus-visible:ring-white/15",
        "dark:disabled:bg-neutral-900 dark:disabled:text-neutral-500",
        type === "password" &&
          "font-sans tracking-normal [-webkit-text-security:disc] [text-security:disc]",
        className
      )}
      {...props}
    />
  )
}

export { Input }
