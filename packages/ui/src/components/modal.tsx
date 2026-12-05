"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "radix-ui"
import { AlertTriangle, XIcon } from "lucide-react"

import { cn } from "../cn"
import { Button } from "./button"
import {
  Dialog,
  DialogClose,
  DialogOverlay,
  DialogPortal,
  submitDialogOnEnter,
} from "./dialog"

export type ModalSize = "sm" | "md" | "lg"

const SIZE_MAX: Record<ModalSize, string> = {
  sm: "sm:max-w-[400px]",
  md: "sm:max-w-[600px]",
  lg: "sm:max-w-[760px]",
}

/**
 * Centered modal shell (Radix Dialog).
 * Desktop: sm 400 / md 600 / lg 760. Mobile &lt; 640px: full-screen bottom sheet.
 */
function ModalContent({
  className,
  overlayClassName,
  size = "md",
  animated = true,
  children,
  onKeyDown,
  onOpenAutoFocus,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  size?: ModalSize
  overlayClassName?: string
  animated?: boolean
}) {
  return (
    <DialogPortal>
      <DialogOverlay data-al-backdrop={animated ? "" : undefined} className={overlayClassName} />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        data-al-dialog={animated ? "" : undefined}
        data-modal-size={size}
        className={cn(
          // Mobile: bottom sheet full-bleed
          "fixed inset-x-0 bottom-0 z-50 flex max-h-[min(96dvh,100%)] w-full flex-col overflow-hidden rounded-t-2xl border-0 bg-card shadow-[var(--shadow-modal)] outline-none",
          // Desktop: centered card — radius 16, shadow-modal (§5)
          "sm:inset-auto sm:left-1/2 sm:top-1/2 sm:max-h-[min(90vh,calc(100dvh-2rem))] sm:w-[calc(100vw-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl",
          SIZE_MAX[size],
          className,
        )}
        onKeyDown={(event) => {
          onKeyDown?.(event)
          submitDialogOnEnter(event)
        }}
        onOpenAutoFocus={(event) => {
          if (onOpenAutoFocus) {
            onOpenAutoFocus(event)
            return
          }
          // Focus the first text-like field inside the body.
          const root = event.currentTarget as HTMLElement | null
          const field = root?.querySelector<HTMLElement>(
            '[data-slot="modal-body"] input:not([type="hidden"]):not([disabled]), [data-slot="modal-body"] textarea:not([disabled]), [data-slot="modal-body"] [role="combobox"]:not([disabled])',
          )
          if (field) {
            event.preventDefault()
            field.focus()
          }
        }}
        {...props}
      >
        {children}
      </DialogPrimitive.Content>
    </DialogPortal>
  )
}

/** Alias: `<Modal>` is the Radix root; content uses ModalContent. */
const Modal = Dialog

function ModalHeader({
  icon,
  title,
  description,
  onClose,
  tone = "default",
  className,
  children,
  truncateDescription = false,
  titleSize = "default",
}: {
  icon?: React.ReactNode
  title: React.ReactNode
  description?: React.ReactNode
  onClose?: () => void
  tone?: "default" | "danger"
  className?: string
  children?: React.ReactNode
  /** When true, clamp the subtitle to one truncated line (default: wrap, never clip amounts). */
  truncateDescription?: boolean
  /** `display` — larger title for lg modal shells (§10). */
  titleSize?: "default" | "display"
}) {
  return (
    <div
      data-slot="modal-header"
      className={cn(
        "flex shrink-0 items-start gap-3 border-b border-neutral-200 px-5 pb-3.5 pt-[18px] dark:border-[#222227]",
        className,
      )}
    >
      {icon != null ? (
        <div
          data-slot="modal-icon"
          className={cn(
            "grid size-9 shrink-0 place-items-center rounded-[10px] text-heading-lg",
            tone === "danger"
              ? "bg-red-500/10 text-red-500"
              : "bg-neutral-100 text-neutral-700 dark:bg-[#26262b] dark:text-neutral-200",
          )}
        >
          {icon}
        </div>
      ) : null}
      <div className="min-w-0 flex-1">
        <DialogPrimitive.Title
          data-slot="dialog-title"
          className={cn(
            titleSize === "display" ? "text-display-sm" : "text-heading-lg",
            "text-neutral-950 dark:text-[#f4f4f5]",
          )}
        >
          {title}
        </DialogPrimitive.Title>
        {description != null && description !== "" ? (
          <DialogPrimitive.Description
            data-slot="dialog-description"
            className={cn(
              "text-body-md mt-[3px] text-neutral-500 dark:text-[#a1a1aa]",
              truncateDescription ? "truncate" : "break-words",
            )}
          >
            {description}
          </DialogPrimitive.Description>
        ) : (
          <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
        )}
        {children}
      </div>
      {onClose ? (
        <button
          type="button"
          data-slot="modal-close"
          onClick={onClose}
          className="ms-auto grid size-7 shrink-0 place-items-center rounded-lg text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700 dark:text-[#71717a] dark:hover:bg-white/5 dark:hover:text-neutral-200"
          aria-label="Close"
        >
          <XIcon className="size-4" strokeWidth={2} />
        </button>
      ) : (
        <DialogClose asChild>
          <button
            type="button"
            data-slot="modal-close"
            className="ms-auto grid size-7 shrink-0 place-items-center rounded-lg text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700 dark:text-[#71717a] dark:hover:bg-white/5 dark:hover:text-neutral-200"
            aria-label="Close"
          >
            <XIcon className="size-4" strokeWidth={2} />
          </button>
        </DialogClose>
      )}
    </div>
  )
}

function ModalBody({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="modal-body"
      className={cn(
        "grid min-h-0 flex-1 gap-3.5 overflow-y-auto px-5 py-4 text-body-md text-neutral-800 dark:text-neutral-100",
        className,
      )}
      {...props}
    />
  )
}

/**
 * Sticky footer: optional left hint, Annuler (ghost) + primary on the right.
 */
function ModalFooter({
  className,
  hint,
  cancelLabel,
  onCancel,
  confirmLabel,
  onConfirm,
  confirmDisabled,
  confirmLoading,
  confirmTone = "default",
  confirmType = "button",
  children,
  ...props
}: React.ComponentProps<"div"> & {
  hint?: React.ReactNode
  cancelLabel?: string
  onCancel?: () => void
  confirmLabel?: string
  onConfirm?: () => void
  confirmDisabled?: boolean
  confirmLoading?: boolean
  confirmTone?: "default" | "danger"
  confirmType?: "button" | "submit"
}) {
  const hasSlots = cancelLabel != null || confirmLabel != null
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "flex h-auto min-h-12 shrink-0 flex-wrap items-center gap-2 border-t border-neutral-200 bg-neutral-50/80 px-5 py-3 dark:border-[#222227] dark:bg-[#151518]",
        className,
      )}
      {...props}
    >
      {hint != null ? (
        <span className="text-body-sm me-auto max-w-[50%] text-neutral-500 dark:text-[#71717a]">
          {hint}
        </span>
      ) : (
        <span className="me-auto" />
      )}
      {hasSlots ? (
        <>
          {cancelLabel != null ? (
            onCancel ? (
              <Button type="button" variant="ghost" size="md" onClick={onCancel}>
                {cancelLabel}
              </Button>
            ) : (
              <DialogClose asChild>
                <Button type="button" variant="ghost" size="md">
                  {cancelLabel}
                </Button>
              </DialogClose>
            )
          ) : null}
          {confirmLabel != null ? (
            <Button
              type={confirmType}
              variant={confirmTone === "danger" ? "destructive" : "primary"}
              size="md"
              disabled={confirmDisabled}
              loading={confirmLoading}
              onClick={onConfirm}
            >
              {confirmLabel}
            </Button>
          ) : null}
        </>
      ) : (
        children
      )}
    </div>
  )
}

/** Label above a field; optional marker in muted text. */
function ModalFieldLabel({
  children,
  optional,
  optionalLabel = "(optionnel)",
  htmlFor,
  className,
}: {
  children: React.ReactNode
  optional?: boolean
  optionalLabel?: string
  htmlFor?: string
  className?: string
}) {
  return (
    <label
      htmlFor={htmlFor}
      className={cn(
        // Stay in-column (min-w-0 parent): never truncate, never spill into the next field.
        "text-label mb-1.5 block text-neutral-900 dark:text-neutral-100",
        className,
      )}
    >
      <span className="inline">{children}</span>
      {optional ? (
        <span className="ms-1 inline whitespace-nowrap font-normal text-neutral-400 dark:text-[#71717a]">
          {optionalLabel}
        </span>
      ) : null}
    </label>
  )
}

function ModalFieldHelp({
  children,
  error,
  className,
}: {
  children?: React.ReactNode
  error?: boolean
  className?: string
}) {
  if (children == null || children === "") return null
  return (
    <p
      className={cn(
        "text-body-sm mt-1.5",
        error ? "text-red-500" : "text-neutral-500 dark:text-[#71717a]",
        className,
      )}
    >
      {children}
    </p>
  )
}

/**
 * Irreversible action confirm: red icon, numeric summary in description, red verb+count button.
 */
function ConfirmModal({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  tone = "danger",
  loading = false,
  onConfirm,
  icon,
  body,
  size = "sm",
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: React.ReactNode
  confirmLabel: string
  cancelLabel: string
  tone?: "danger" | "default"
  loading?: boolean
  onConfirm: () => void
  icon?: React.ReactNode
  body?: React.ReactNode
  size?: ModalSize
}) {
  const danger = tone === "danger"
  return (
    <Modal open={open} onOpenChange={onOpenChange}>
      <ModalContent size={size}>
        <ModalHeader
          tone={danger ? "danger" : "default"}
          icon={icon ?? (danger ? <AlertTriangle className="size-4" strokeWidth={2.25} /> : undefined)}
          title={title}
          description={description}
          onClose={() => onOpenChange(false)}
        />
        {body != null ? <ModalBody>{body}</ModalBody> : null}
        <ModalFooter
          cancelLabel={cancelLabel}
          onCancel={() => onOpenChange(false)}
          confirmLabel={confirmLabel}
          confirmTone={danger ? "danger" : "default"}
          confirmLoading={loading}
          onConfirm={onConfirm}
        />
      </ModalContent>
    </Modal>
  )
}

export {
  Modal,
  ModalContent,
  ModalHeader,
  ModalBody,
  ModalFooter,
  ModalFieldLabel,
  ModalFieldHelp,
  ConfirmModal,
}
