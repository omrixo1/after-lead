"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "radix-ui"

import { cn } from "../cn"

function Dialog({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn("fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px]", className)}
      {...props}
    />
  )
}

const ENTER_SUBMIT_TYPES = new Set([
  "text",
  "number",
  "email",
  "tel",
  "password",
  "url",
  "search",
  "date",
  "time",
  "datetime-local",
])

/**
 * Enter in a text field clicks the dialog's single primary action (footer / `data-dialog-actions`).
 * Left alone: native forms, textareas, comboboxes, nested dialogs, and fields that handle Enter
 * themselves (they call preventDefault).
 */
export function submitDialogOnEnter(event: React.KeyboardEvent<HTMLElement>) {
  if (event.key !== "Enter" || event.defaultPrevented || event.nativeEvent.isComposing) return
  if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return
  const field = event.target
  if (!(field instanceof HTMLInputElement) || !ENTER_SUBMIT_TYPES.has(field.type) || field.form) return
  if (field.getAttribute("role") === "combobox" || field.hasAttribute("aria-autocomplete")) return
  const content = event.currentTarget
  if (!content.contains(field)) return
  const primaries = content.querySelectorAll<HTMLButtonElement>(
    '[data-slot="dialog-footer"] button[data-variant="primary"], [data-dialog-actions] button[data-variant="primary"]',
  )
  const primary = primaries.length === 1 ? primaries[0] : null
  if (!primary || primary.disabled) return
  event.preventDefault()
  primary.click()
}

function DialogContent({
  className,
  overlayClassName,
  animated = true,
  children,
  onKeyDown,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  overlayClassName?: string
  /** When false, skip the shared enter/exit (the caller animates it itself). */
  animated?: boolean
}) {
  return (
    <DialogPortal>
      <DialogOverlay data-al-backdrop={animated ? "" : undefined} className={overlayClassName} />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        data-al-dialog={animated ? "" : undefined}
        className={cn(
          "fixed left-1/2 top-1/2 z-50 flex max-h-[min(90vh,calc(100dvh-2rem))] w-[calc(100vw-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-xl outline-none",
          className,
        )}
        onKeyDown={(event) => {
          onKeyDown?.(event)
          submitDialogOnEnter(event)
        }}
        {...props}
      >
        {children}
      </DialogPrimitive.Content>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-1 text-left", className)}
      {...props}
    />
  )
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "flex h-16 shrink-0 flex-nowrap items-center justify-end gap-2 overflow-hidden border-t border-neutral-200 px-4 py-3 dark:border-neutral-800",
        className,
      )}
      {...props}
    />
  )
}

/** Alias demandé — même primitive que DialogFooter. */
const ModalFooter = DialogFooter

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("text-lg font-semibold tracking-tight text-foreground", className)}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogTrigger,
  DialogPortal,
  DialogClose,
  DialogOverlay,
  DialogContent,
  DialogHeader,
  DialogFooter,
  ModalFooter,
  DialogTitle,
  DialogDescription,
}
