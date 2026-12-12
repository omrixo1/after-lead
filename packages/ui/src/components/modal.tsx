"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "radix-ui"
import { AlertTriangle, XIcon } from "lucide-react"
import { motion } from "motion/react"

import { cn } from "../cn"
import { deferEscapeIfFloatingOpen } from "../floating-layer"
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

/** Radix Content + Motion layout; omit React drag handlers that clash with Motion's. */
type ModalContentProps = Omit<
  React.ComponentProps<typeof DialogPrimitive.Content>,
  "onDrag" | "onDragStart" | "onDragEnd" | "onAnimationStart"
> & {
  size?: ModalSize
  /** @deprecated Always centred; kept for call-site compat. */
  anchor?: "center" | "top"
  overlayClassName?: string
  animated?: boolean
}

const MotionDialogContent = motion.create(DialogPrimitive.Content)

/**
 * Centered modal shell (Radix Dialog).
 * Desktop: horizontally + vertically centred, max 85 vh; height changes animate 200 ms (layout).
 * Mobile &lt; 640px: bottom sheet, full width, max 90 vh. Header/footer stay put; body scrolls.
 */
function ModalContent({
  className,
  overlayClassName,
  size = "md",
  anchor: _anchor = "center",
  animated = true,
  children,
  onKeyDown,
  onOpenAutoFocus,
  onEscapeKeyDown,
  ...props
}: ModalContentProps) {
  void _anchor
  return (
    <DialogPortal>
      <DialogOverlay data-al-backdrop={animated ? "" : undefined} className={overlayClassName} />
      {/* Flex shell keeps the card centred when its height grows (no translate-Y jump). */}
      <div
        data-slot="modal-center"
        className="pointer-events-none fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      >
        <MotionDialogContent
          layout={animated}
          transition={
            animated
              ? { layout: { duration: 0.2, ease: [0.2, 0, 0, 1] } }
              : undefined
          }
          data-slot="dialog-content"
          data-al-dialog={animated ? "" : undefined}
          data-modal-size={size}
          className={cn(
            "pointer-events-auto relative flex w-full flex-col overflow-hidden border-0 bg-card shadow-[var(--shadow-modal)] outline-none",
            // Mobile: bottom sheet, max 90 vh
            "max-h-[90dvh] rounded-t-2xl",
            // Desktop: centred card, max 85 vh — radius 16, shadow-modal (§5)
            "sm:max-h-[85vh] sm:w-[calc(100vw-2rem)] sm:rounded-2xl",
            SIZE_MAX[size],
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
          onOpenAutoFocus={(event) => {
            if (onOpenAutoFocus) {
              onOpenAutoFocus(event)
              return
            }
            // Never let Radix land on header help/? — that opens tooltips. Body field or nothing.
            event.preventDefault()
            const root = event.currentTarget as HTMLElement | null
            const field = root?.querySelector<HTMLElement>(
              '[data-slot="modal-body"] input:not([type="hidden"]):not([disabled]), [data-slot="modal-body"] textarea:not([disabled]), [data-slot="modal-body"] [role="combobox"]:not([disabled])',
            )
            if (field && field.getAttribute('data-slot') !== 'tooltip-trigger') {
              field.focus()
            }
          }}
          {...props}
        >
          {children}
        </MotionDialogContent>
      </div>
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
              : "bg-fill text-content",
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
            "text-content",
          )}
        >
          {title}
        </DialogPrimitive.Title>
        {description != null && description !== "" ? (
          <DialogPrimitive.Description
            data-slot="dialog-description"
            className={cn(
              "text-body-md mt-[3px] text-content-secondary",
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
          className="ms-auto grid size-7 shrink-0 place-items-center rounded-lg text-content-secondary transition-colors hover:bg-fill-hover hover:text-content"
          aria-label="Close"
        >
          <XIcon className="size-4" strokeWidth={2} />
        </button>
      ) : (
        <DialogClose asChild>
          <button
            type="button"
            data-slot="modal-close"
            className="ms-auto grid size-7 shrink-0 place-items-center rounded-lg text-content-secondary transition-colors hover:bg-fill-hover hover:text-content"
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
        "grid min-h-0 flex-1 gap-3.5 overflow-y-auto px-5 py-4 text-body-md text-content",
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
  secondaryLabel,
  onSecondary,
  secondaryDisabled,
  secondaryLoading,
  secondaryDisabledReason,
  confirmLabel,
  onConfirm,
  confirmDisabled,
  confirmLoading,
  confirmDisabledReason,
  confirmTone = "default",
  confirmType = "button",
  children,
  ...props
}: React.ComponentProps<"div"> & {
  hint?: React.ReactNode
  cancelLabel?: string
  onCancel?: () => void
  /** Optional middle action (e.g. Enregistrer next to Clôturer). */
  secondaryLabel?: React.ReactNode
  onSecondary?: () => void
  secondaryDisabled?: boolean
  secondaryLoading?: boolean
  secondaryDisabledReason?: string
  confirmLabel?: React.ReactNode
  onConfirm?: () => void
  confirmDisabled?: boolean
  confirmLoading?: boolean
  /** Tooltip when the confirm button is disabled (incomplete form, over stock…). */
  confirmDisabledReason?: string
  confirmTone?: "default" | "danger"
  confirmType?: "button" | "submit"
}) {
  const hasSlots = cancelLabel != null || confirmLabel != null || secondaryLabel != null
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        'flex h-auto min-h-12 shrink-0 flex-wrap items-center gap-2 border-t border-surface-border bg-surface-secondary/80 px-5 py-3',
        className,
      )}
      {...props}
    >
      {hint != null ? (
        <span className="text-body-sm me-auto max-w-[50%] text-content-secondary">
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
          {secondaryLabel != null ? (
            <Button
              type="button"
              variant="secondary"
              size="md"
              disabled={secondaryDisabled}
              loading={secondaryLoading}
              disabledReason={secondaryDisabled ? secondaryDisabledReason : undefined}
              onClick={onSecondary}
            >
              {secondaryLabel}
            </Button>
          ) : null}
          {confirmLabel != null ? (
            <Button
              type={confirmType}
              variant={confirmTone === "danger" ? "destructive" : "primary"}
              size="md"
              disabled={confirmDisabled}
              loading={confirmLoading}
              disabledReason={confirmDisabled ? confirmDisabledReason : undefined}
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
        'text-label mb-1.5 block text-content',
        className,
      )}
    >
      <span className="inline">{children}</span>
      {optional ? (
        <span className="ms-1 inline whitespace-nowrap font-normal text-content-secondary">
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
        error ? "text-critical-strong" : "text-content-secondary",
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
