"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "radix-ui"

import { cn } from "../cn"
import { Z_LAYER } from "../z-layers"
import { deferEscapeIfFloatingOpen } from "../floating-layer"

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
      className={cn("fixed inset-0 bg-[#00000080]", Z_LAYER.modal, className)}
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

/**
 * Legacy shell — prefer ModalContent from `./modal` for new work.
 * Kept for gradual migration; gains size + mobile bottom-sheet behavior.
 */
function DialogContent({
  className,
  overlayClassName,
  animated = true,
  size = "md",
  children,
  onKeyDown,
  onEscapeKeyDown,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  overlayClassName?: string
  /** When false, skip the shared enter/exit (the caller animates it itself). */
  animated?: boolean
  size?: "sm" | "md" | "lg"
}) {
  const sizeMax =
    size === "sm" ? "sm:max-w-[400px]" : size === "lg" ? "sm:max-w-[760px]" : "sm:max-w-[600px]"
  return (
    <DialogPortal>
      <DialogOverlay data-al-backdrop={animated ? "" : undefined} className={overlayClassName} />
      <div
        data-slot="modal-center"
        className={cn("pointer-events-none fixed inset-0 flex items-end justify-center sm:items-center sm:p-4", Z_LAYER.modal)}
      >
        <DialogPrimitive.Content
          data-slot="dialog-content"
          data-al-dialog={animated ? "" : undefined}
          className={cn(
            "pointer-events-auto relative flex w-full flex-col overflow-hidden border-0 bg-card p-0 shadow-[var(--shadow-modal)] outline-none",
            "max-h-[90dvh] rounded-t-2xl",
            "sm:max-h-[85vh] sm:w-[calc(100vw-2rem)] sm:rounded-2xl",
            sizeMax,
            className,
          )}
          onKeyDown={(event) => {
            onKeyDown?.(event)
            submitDialogOnEnter(event)
          }}
          onEscapeKeyDown={(event) => {
            if (deferEscapeIfFloatingOpen(event)) return
            onEscapeKeyDown?.(event)
          }}
          {...props}
        >
          {children}
        </DialogPrimitive.Content>
      </div>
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
        "flex h-auto min-h-12 shrink-0 flex-wrap items-center justify-end gap-2 border-t border-neutral-200 bg-neutral-50/80 px-5 py-3 dark:border-[#222227] dark:bg-[#151518]",
        className,
      )}
      {...props}
    />
  )
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("text-heading-lg text-neutral-950 dark:text-[#f4f4f5]", className)}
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
      className={cn("text-body-md text-neutral-500 dark:text-[#a1a1aa]", className)}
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
  DialogTitle,
  DialogDescription,
}
